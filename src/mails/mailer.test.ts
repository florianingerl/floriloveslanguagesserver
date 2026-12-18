import assert from "assert";
import { activeMailProvider, mailConfigured } from "./mailer";

const MAIL_ENV_VARS = [
  "RESEND_API_KEY",
  "RESEND_FROM",
  "GMAIL_USER",
  "GMAIL_CLIENT_ID",
  "GMAIL_CLIENT_SECRET",
  "GMAIL_REFRESH_TOKEN",
  "MAIL_VERIFICATION_PROVIDER",
];

function clearMailEnv(): void {
  for (const name of MAIL_ENV_VARS) delete process.env[name];
}

function konfiguriereGmail(): void {
  process.env.GMAIL_USER = "me@example.com";
  process.env.GMAIL_CLIENT_ID = "client-id";
  process.env.GMAIL_CLIENT_SECRET = "client-secret";
  process.env.GMAIL_REFRESH_TOKEN = "refresh-token";
}

function runTests(): void {
  const original = Object.fromEntries(
    MAIL_ENV_VARS.map((name) => [name, process.env[name]]),
  );

  try {
    clearMailEnv();
    assert.strictEqual(mailConfigured(), false);
    assert.strictEqual(activeMailProvider(), null);

    konfiguriereGmail();
    assert.strictEqual(activeMailProvider(), "gmail");

    process.env.RESEND_API_KEY = "re_test";
    process.env.RESEND_FROM = "Frag Florian <noreply@example.com>";
    assert.strictEqual(activeMailProvider(), "resend");

    process.env.MAIL_VERIFICATION_PROVIDER = "gmail";
    assert.strictEqual(activeMailProvider(), "gmail");

    process.env.MAIL_VERIFICATION_PROVIDER = "resend";
    assert.strictEqual(activeMailProvider(), "resend");

    delete process.env.RESEND_FROM;
    assert.strictEqual(activeMailProvider(), "gmail");

    process.env.MAIL_VERIFICATION_PROVIDER = "gmail";
    delete process.env.GMAIL_REFRESH_TOKEN;
    assert.strictEqual(activeMailProvider(), null);
    assert.strictEqual(mailConfigured(), false);

    console.log("Alle Tests fuer die Mail-Anbieter-Auswahl bestanden.");
  } finally {
    clearMailEnv();
    for (const name of MAIL_ENV_VARS) {
      const value = original[name];
      if (value !== undefined) process.env[name] = value;
    }
  }
}

runTests();
