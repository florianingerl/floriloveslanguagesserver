import assert from "assert";
import fs from "fs";
import os from "os";
import path from "path";
import {
  antworteAufMails,
  bauePrompt,
  istAntwortText,
  ResponderDienste,
} from "./mailResponder";
import { MailNachricht } from "./gmail";

const TEST_ENV = [
  "GMAIL_USER",
  "GMAIL_CLIENT_ID",
  "GMAIL_CLIENT_SECRET",
  "GMAIL_REFRESH_TOKEN",
  "OPENCODE_API_KEY",
  "MAIL_RESPONDER_INSTRUCTIONS_PATH",
];

function nachricht(id: string, from: string, body: string): MailNachricht {
  return {
    id,
    threadId: `thread-${id}`,
    from,
    subject: "Question",
    body,
    messageId: `<${id}@example.com>`,
    references: "",
  };
}

async function runTests(): Promise<void> {
  const original = Object.fromEntries(
    TEST_ENV.map((name) => [name, process.env[name]]),
  );
  const verzeichnis = fs.mkdtempSync(path.join(os.tmpdir(), "mail-responder-"));
  const anweisungenPfad = path.join(verzeichnis, "instructions.txt");
  fs.writeFileSync(
    anweisungenPfad,
    "Acknowledge tutoring requests. Do not answer other mail.",
  );

  try {
    process.env.GMAIL_USER = "florian@example.com";
    process.env.GMAIL_CLIENT_ID = "client";
    process.env.GMAIL_CLIENT_SECRET = "secret";
    process.env.GMAIL_REFRESH_TOKEN = "refresh";
    process.env.OPENCODE_API_KEY = "test-key";
    process.env.MAIL_RESPONDER_INSTRUCTIONS_PATH = anweisungenPfad;

    assert.strictEqual(istAntwortText("Hallo"), true);
    assert.strictEqual(istAntwortText("NO_REPLY"), false);
    assert.strictEqual(istAntwortText("  no_reply  "), false);
    assert.strictEqual(istAntwortText(""), false);

    const erste = nachricht("1", "pupil@example.com", "I want private tutoring");
    const zweite = nachricht("2", "other@example.com", "Newsletter");
    const dritte = nachricht(
      "3",
      "mailer-daemon@example.com",
      "Delivery failure",
    );
    const nachrichten = [erste, zweite, dritte];
    const gesendet: string[] = [];
    const markiert: string[] = [];
    const prompts: string[] = [];
    const nachrichtenById = new Map(nachrichten.map((m) => [m.id, m]));

    const prompt = bauePrompt("Do not answer other mail.", erste);
    assert.ok(prompt.includes("I want private tutoring"));
    assert.ok(prompt.includes("Do not answer other mail."));

    const dienste: ResponderDienste = {
      liste: async () => nachrichten.map((m) => ({ id: m.id, threadId: m.threadId })),
      lies: async (id) => {
        const gefunden = nachrichtenById.get(id);
        if (!gefunden) throw new Error(`Unknown message ${id}`);
        return gefunden;
      },
      sende: async (m, text) => {
        gesendet.push(`${m.id}:${text}`);
      },
      markiere: async (id) => {
        markiert.push(id);
      },
      frageModel: async (text) => {
        prompts.push(text);
        return text.includes("I want private tutoring")
          ? "Thank you, I received your message."
          : "NO_REPLY";
      },
    };

    const ergebnis = await antworteAufMails(dienste);
    assert.deepStrictEqual(ergebnis, {
      geprueft: 3,
      gesendet: 1,
      fehler: 0,
    });
    assert.strictEqual(prompts.length, 2);
    assert.deepStrictEqual(gesendet, [
      "1:Thank you, I received your message.",
    ]);
    assert.deepStrictEqual(markiert, ["1", "2", "3"]);

    console.log("Alle Tests fuer den Mail-Responder bestanden.");
  } finally {
    for (const name of TEST_ENV) {
      const value = original[name];
      if (value !== undefined) process.env[name] = value;
      else delete process.env[name];
    }
    fs.rmSync(verzeichnis, { recursive: true, force: true });
  }
}

runTests().catch((fehler) => {
  console.error(fehler);
  process.exit(1);
});
