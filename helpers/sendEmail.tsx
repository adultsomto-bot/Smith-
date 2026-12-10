// Sends the password-reset code. Floot's built-in email is gone after the move,
// so this uses Brevo's free email API (300 emails/day, no card). Set two secrets
// on the Worker: BREVO_API_KEY and EMAIL_FROM_ADDRESS (a sender address you verified in Brevo).
import { getEnv } from "./env";

export type SendEmailInput = {
  from: string;
  to: string;
  subject: string;
  text: string;
  html?: string;
};

export type SendEmailResult =
  | { ok: true }
  | { ok: false; error: { code: string; message: string } };

export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const key = getEnv("BREVO_API_KEY");
  const fromAddress = getEnv("EMAIL_FROM_ADDRESS");
  if (!key || !fromAddress) {
    return { ok: false, error: { code: "not_configured", message: "BREVO_API_KEY or EMAIL_FROM_ADDRESS is not set" } };
  }
  const senderName = input.from.replace(/<.*>/, "").trim() || "Smith";
  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": key, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: { name: senderName, email: fromAddress },
        to: [{ email: input.to }],
        subject: input.subject,
        textContent: input.text,
        htmlContent: input.html,
      }),
    });
    if (!res.ok) {
      return { ok: false, error: { code: `http_${res.status}`, message: (await res.text()).slice(0, 300) } };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: { code: "network", message: err instanceof Error ? err.message : "send failed" } };
  }
}
