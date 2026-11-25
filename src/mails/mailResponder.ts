import fs from "fs";
import path from "path";
import "../config/env";
import { umgebung } from "../config/env";
import {
  gmailKonfiguriert,
  MailNachricht,
  listeUngeleseneNachrichten,
  liesNachricht,
  markiereAlsVerarbeitet,
  sendeAntwort,
} from "./gmail";
import { frageGoModel, openCodeKonfiguriert } from "./opencode";

export const KEINE_ANTWORT = "NO_REPLY";

export interface ResponderDienste {
  liste: () => Promise<Array<{ id: string; threadId: string }>>;
  lies: (id: string) => Promise<MailNachricht>;
  sende: (nachricht: MailNachricht, text: string) => Promise<void>;
  markiere: (id: string) => Promise<void>;
  frageModel: (prompt: string) => Promise<string>;
}

export interface ResponderErgebnis {
  geprueft: number;
  gesendet: number;
  fehler: number;
}

function standardDienste(): ResponderDienste {
  return {
    liste: listeUngeleseneNachrichten,
    lies: liesNachricht,
    sende: sendeAntwort,
    markiere: markiereAlsVerarbeitet,
    frageModel: (prompt) => frageGoModel(prompt),
  };
}

export function anweisungenPfad(): string {
  return path.resolve(
    umgebung(
      "MAIL_RESPONDER_INSTRUCTIONS_PATH",
      "InstructionsToRespondToMail.txt",
    ),
  );
}

export function ladeAnweisungen(pfad: string = anweisungenPfad()): string {
  return fs.readFileSync(pfad, "utf8").trim();
}

export function bauePrompt(anweisungen: string, nachricht: MailNachricht): string {
  return [
    "You answer emails on behalf of Florian.",
    `Follow these instructions exactly:\n${anweisungen}`,
    `From: ${nachricht.from || "unknown"}`,
    `Subject: ${nachricht.subject || "(no subject)"}`,
    `Message:\n${nachricht.body.slice(0, 12000)}`,
    `If the instructions say not to answer, output exactly ${KEINE_ANTWORT}.`,
    "Otherwise output only the plain-text email reply, with no explanation.",
  ].join("\n\n");
}

export function istAntwortText(text: string): boolean {
  const bereinigt = text.trim();
  return bereinigt.length > 0 && bereinigt.toUpperCase() !== KEINE_ANTWORT;
}

function istAutomatischerAbsender(from: string): boolean {
  return /mailer-daemon|postmaster|no-?reply|noreply/i.test(from);
}

export async function antworteAufMails(
  dienste: ResponderDienste = standardDienste(),
): Promise<ResponderErgebnis> {
  if (!gmailKonfiguriert()) {
    throw new Error("Gmail is not configured.");
  }
  if (!openCodeKonfiguriert()) {
    throw new Error("OPENCODE_API_KEY is not configured.");
  }

  const anweisungen = ladeAnweisungen();
  const ergebnis: ResponderErgebnis = {
    geprueft: 0,
    gesendet: 0,
    fehler: 0,
  };

  for (const kopf of await dienste.liste()) {
    try {
      const nachricht = await dienste.lies(kopf.id);
      if (!istAutomatischerAbsender(nachricht.from)) {
        const prompt = bauePrompt(anweisungen, nachricht);
        const antwort = await dienste.frageModel(prompt);
        if (istAntwortText(antwort)) {
          await dienste.sende(nachricht, antwort);
          ergebnis.gesendet += 1;
        }
      }
      await dienste.markiere(nachricht.id || kopf.id);
      ergebnis.geprueft += 1;
    } catch (fehler) {
      ergebnis.fehler += 1;
      console.error(
        `Mail responder failed for message ${kopf.id}:`,
        (fehler as Error).message,
      );
    }
  }

  return ergebnis;
}

let responderTimer: NodeJS.Timeout | undefined;
let responderLaeuft = false;

export function starteMailResponder(
  intervallMs: number = Number(umgebung("MAIL_RESPONDER_INTERVAL_MS", "300000")) ||
    300000,
  dienste: ResponderDienste = standardDienste(),
): NodeJS.Timeout | undefined {
  if (
    responderTimer ||
    intervallMs <= 0 ||
    !gmailKonfiguriert() ||
    !openCodeKonfiguriert()
  ) {
    return responderTimer;
  }

  responderTimer = setInterval(() => {
    if (responderLaeuft) return;
    responderLaeuft = true;
    void antworteAufMails(dienste)
      .catch((fehler) =>
        console.error(
          "Mail responder run failed:",
          (fehler as Error).message,
        ),
      )
      .finally(() => {
        responderLaeuft = false;
      });
  }, intervallMs);
  responderTimer.unref();
  return responderTimer;
}

export function stoppeMailResponder(): void {
  if (responderTimer) {
    clearInterval(responderTimer);
    responderTimer = undefined;
  }
}
