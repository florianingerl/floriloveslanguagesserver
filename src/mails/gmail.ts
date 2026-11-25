import { google } from "googleapis";
import type { gmail_v1 } from "googleapis";
import "../config/env";

export const AUTORESPONDER_LABEL = "MAIL_RESPONDER_PROCESSED";

export interface MailNachricht {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  body: string;
  messageId: string;
  references: string;
}

export function gmailKonfiguriert(): boolean {
  return Boolean(
    process.env.GMAIL_CLIENT_ID &&
      process.env.GMAIL_CLIENT_SECRET &&
      process.env.GMAIL_REFRESH_TOKEN &&
      process.env.GMAIL_USER,
  );
}

function sichererHeaderwert(wert: string): string {
  return wert.replace(/[\r\n]+/g, " ").trim();
}

function gmailClient(): gmail_v1.Gmail {
  const oauth2Client = new google.auth.OAuth2(
    process.env.GMAIL_CLIENT_ID,
    process.env.GMAIL_CLIENT_SECRET,
  );
  oauth2Client.setCredentials({
    refresh_token: process.env.GMAIL_REFRESH_TOKEN,
  });
  return google.gmail({ version: "v1", auth: oauth2Client });
}

export function baueRohNachricht(
  an: string,
  betreff: string,
  text: string,
  zusatzlicheKopfzeilen: Record<string, string> = {},
): string {
  const kodierterText = Buffer.from(text, "utf8").toString("base64");
  const zusatz = Object.entries(zusatzlicheKopfzeilen)
    .filter(([, wert]) => Boolean(wert))
    .map(([name, wert]) => `${name}: ${sichererHeaderwert(wert)}`);
  const kopfzeilen = [
    `To: ${sichererHeaderwert(an)}`,
    `Subject: ${sichererHeaderwert(betreff)}`,
    ...zusatz,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    kodierterText.replace(/(.{76})/g, "$1\r\n").trimEnd(),
  ];
  return Buffer.from(kopfzeilen.join("\r\n"), "utf8").toString("base64url");
}

export async function sendeMail(
  an: string,
  betreff: string,
  text: string,
  zusatzlicheKopfzeilen: Record<string, string> = {},
): Promise<void> {
  const gmail = gmailClient();
  await gmail.users.messages.send({
    userId: "me",
    requestBody: {
      raw: baueRohNachricht(an, betreff, text, zusatzlicheKopfzeilen),
    },
  });
}

function dekodiereBody(data: string | null | undefined): string {
  if (!data) return "";
  return Buffer.from(data, "base64url").toString("utf8");
}

function textAusPayload(payload: gmail_v1.Schema$MessagePart): string {
  if (payload.mimeType === "text/plain" && payload.body?.data) {
    return dekodiereBody(payload.body.data);
  }
  const teile = payload.parts ?? [];
  return teile.map(textAusPayload).filter(Boolean).join("\n");
}

function headerWert(
  headers: gmail_v1.Schema$MessagePartHeader[] | undefined,
  name: string,
): string {
  const gesucht = name.toLowerCase();
  const gefunden = headers?.find(
    (header) => header.name?.toLowerCase() === gesucht,
  );
  return gefunden?.value ?? "";
}

export async function listeUngeleseneNachrichten(): Promise<
  Array<{ id: string; threadId: string }>
> {
  const gmail = gmailClient();
  const antwort = await gmail.users.messages.list({
    userId: "me",
    q: `is:unread in:inbox -from:me -label:${AUTORESPONDER_LABEL}`,
    maxResults: 50,
  });
  return (antwort.data.messages ?? [])
    .filter((nachricht): nachricht is { id: string; threadId?: string | null } =>
      Boolean(nachricht.id),
    )
    .map((nachricht) => ({
      id: nachricht.id as string,
      threadId: nachricht.threadId ?? "",
    }));
}

export async function liesNachricht(id: string): Promise<MailNachricht> {
  const gmail = gmailClient();
  const antwort = await gmail.users.messages.get({
    userId: "me",
    id,
    format: "full",
  });
  const headers = antwort.data.payload?.headers;
  return {
    id,
    threadId: antwort.data.threadId ?? "",
    from: headerWert(headers, "From"),
    subject: headerWert(headers, "Subject"),
    body: antwort.data.payload ? textAusPayload(antwort.data.payload) : "",
    messageId: headerWert(headers, "Message-ID"),
    references: headerWert(headers, "References"),
  };
}

export async function sendeAntwort(
  nachricht: MailNachricht,
  text: string,
): Promise<void> {
  const betreff = /^re:/i.test(nachricht.subject)
    ? nachricht.subject
    : `Re: ${nachricht.subject}`;
  const references = [nachricht.references, nachricht.messageId]
    .filter(Boolean)
    .join(" ");
  await sendeMail(nachricht.from, betreff, text, {
    "In-Reply-To": nachricht.messageId,
    References: references,
  });
}

async function findeOderErstelleLabel(): Promise<string> {
  const gmail = gmailClient();
  const labels = await gmail.users.labels.list({ userId: "me" });
  const vorhanden = labels.data.labels?.find(
    (label) => label.name === AUTORESPONDER_LABEL,
  );
  if (vorhanden?.id) return vorhanden.id;

  const erstellt = await gmail.users.labels.create({
    userId: "me",
    requestBody: { name: AUTORESPONDER_LABEL },
  });
  if (!erstellt.data.id) {
    throw new Error("Gmail label could not be created.");
  }
  return erstellt.data.id;
}

export async function markiereAlsVerarbeitet(id: string): Promise<void> {
  const gmail = gmailClient();
  const labelId = await findeOderErstelleLabel();
  await gmail.users.messages.modify({
    userId: "me",
    id,
    requestBody: {
      addLabelIds: [labelId],
      removeLabelIds: ["UNREAD"],
    },
  });
}
