const fs = require("fs");
const path = require("path");
const dotenv = require("dotenv");
const { authenticate } = require("@google-cloud/local-auth");

const envFile =
  process.env.NODE_ENV === "production" ? ".env.production" : ".env";
dotenv.config({ path: envFile });
dotenv.config();

const SCOPES = [
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/gmail.modify",
];
if (process.env.GOOGLE_CALENDAR_READONLY === "1") {
  SCOPES.push("https://www.googleapis.com/auth/calendar.readonly");
}
const CREDENTIALS_PATH = path.join(__dirname, "..", "credentials.json");

function normalisiereCredentialsDatei() {
  const inhalt = fs.readFileSync(CREDENTIALS_PATH, "utf8");
  try {
    JSON.parse(inhalt);
    return;
  } catch {}

  const jsonZeile = inhalt
    .split(/\r?\n/)
    .find((zeile) => zeile.trim().startsWith("{"));
  if (!jsonZeile) {
    throw new Error("credentials.json contains no JSON object.");
  }

  const geparsed = JSON.parse(jsonZeile);
  if (!geparsed.installed && !geparsed.web) {
    throw new Error("credentials.json has no installed/web OAuth client.");
  }
  fs.writeFileSync(CREDENTIALS_PATH, `${JSON.stringify(geparsed, null, 2)}\n`);
}

async function main() {
  if (!fs.existsSync(CREDENTIALS_PATH)) {
    console.error(
      "credentials.json nicht gefunden (erwartet im Wurzelverzeichnis des Servers).\n" +
        "Erstelle in der Google Cloud Console einen OAuth-Client (Typ 'Desktop app'),\n" +
        "aktiviere den Gmail-Scope und lade die JSON-Datei herunter.",
    );
    process.exit(1);
  }

  normalisiereCredentialsDatei();
  const auth = await authenticate({
    scopes: SCOPES,
    keyfilePath: CREDENTIALS_PATH,
  });

  const refreshToken =
    auth.credentials && auth.credentials.refresh_token
      ? auth.credentials.refresh_token
      : null;

  if (!refreshToken) {
    console.error(
      "Kein refresh_token erhalten. Pruefe, dass der Client-Typ 'Desktop app' ist\n" +
        "und versuche es erneut (ggf. vorher https://myaccount.google.com/permissions\n" +
        "den Testzugang widerrufen, sonst bekommst du evtl. keinen neuen Token).",
    );
    process.exit(1);
  }

  console.log("Refresh-Token (in die .env als GMAIL_REFRESH_TOKEN eintragen):");
  console.log(refreshToken);
}

main().catch((fehler) => {
  console.error("FEHLER:", fehler.message);
  process.exit(1);
});
