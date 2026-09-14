import { Resend } from "resend";
import { env } from "@/env";

/**
 * Resend client. Lazily constructed so the app can boot without
 * `RESEND_API_KEY` — send calls no-op with a warning when the key is missing.
 * That way local dev doesn't need a Resend account to browse the app.
 */
let cached: Resend | null | undefined;

export function getResend(): Resend | null {
  if (cached !== undefined) return cached;
  if (!env.RESEND_API_KEY) {
    cached = null;
    return null;
  }
  cached = new Resend(env.RESEND_API_KEY);
  return cached;
}

export type SendEmailResult =
  | { ok: true; id: string }
  | { ok: false; error: string; skipped?: boolean };

/**
 * Thin wrapper — logs failures + soft-fails when Resend isn't configured
 * instead of throwing, so Inngest doesn't retry a config error 5 times.
 */
export async function sendEmail(input: {
  to: string;
  subject: string;
  html: string;
  text?: string;
}): Promise<SendEmailResult> {
  const resend = getResend();
  if (!resend) {
    console.warn(
      `[resend] RESEND_API_KEY not set — skipping email to ${input.to} ("${input.subject}")`,
    );
    return { ok: false, error: "RESEND_API_KEY missing", skipped: true };
  }
  const res = await resend.emails.send({
    from: env.NOTIFICATION_FROM_EMAIL,
    to: input.to,
    subject: input.subject,
    html: input.html,
    text: input.text,
  });
  if (res.error) {
    console.error("[resend] send failed", res.error);
    return { ok: false, error: res.error.message };
  }
  return { ok: true, id: res.data?.id ?? "" };
}
