import "../config/env";
import { gmailKonfiguriert, sendeMail as sendMailWithGmail } from "./gmail";
import { resendConfigured, sendMailWithResend } from "./resend";

export type MailProvider = "resend" | "gmail";

export function activeMailProvider(): MailProvider | null {
  const preference = (
    process.env.MAIL_VERIFICATION_PROVIDER || "gmail"
  ).toLowerCase();

  if (preference === "gmail" && gmailKonfiguriert()) return "gmail";
  if (preference === "resend" && resendConfigured()) return "resend";
  if (gmailKonfiguriert()) return "gmail";
  if (resendConfigured()) return "resend";
  return null;
}

export function mailConfigured(): boolean {
  return activeMailProvider() !== null;
}

export async function sendMail(
  to: string,
  subject: string,
  text: string,
): Promise<void> {
  const provider = activeMailProvider();
  if (provider === "resend") {
    await sendMailWithResend(to, subject, text);
    return;
  }
  if (provider === "gmail") {
    await sendMailWithGmail(to, subject, text);
    return;
  }
  throw new Error(
    "No email provider is configured (set RESEND_API_KEY and RESEND_FROM, or the GMAIL_* variables).",
  );
}
