import { roleAtLeast } from "@/server/auth";
import { isPractice } from "@/server/clock";
import { db } from "@/server/db";
import { emailSending } from "@/server/email-send";
import { requireStaff, route } from "@/server/request";

interface StaffEmail {
  id: string;
  to_email: string;
  subject: string;
  body_text: string;
  created_at: Date;
  sent_at: Date | null;
  error: string | null;
  screen_only: boolean;
  expired: boolean;
}

/** The newest emails the site wrote to customers. */
export const GET = route(async () => {
  const staff = await requireStaff();
  const practice = await isPractice(db());
  const sending = emailSending(practice);
  // Practice admins can try the links only when no sender is configured.
  const whole = roleAtLeast(staff.role, "admin") && practice && !emailSending().on;
  const emails = await db()<StaffEmail[]>`
    select id, to_email, subject, body_text, created_at, sent_at, error, screen_only,
      created_at <= now() - interval '1 day' as expired
    from emails order by created_at desc limit 100`;
  return {
    emails: emails.map((email) => {
      const screenOnly = email.screen_only || (practice && !sending.recipients?.includes(email.to_email.toLowerCase()));
      return {
        id: email.id,
        to: email.to_email,
        subject: email.subject,
        body: whole ? email.body_text : email.body_text.replace(/([?#&](?:k|reset)=)[A-Za-z0-9_-]+/g, "$1(hidden)"),
        createdAt: email.created_at.toISOString(),
        sent: Boolean(email.sent_at),
        screenOnly,
        problem: email.sent_at || screenOnly ? undefined : (email.error ?? (email.expired ? "This email is more than a day old." : undefined)),
      };
    }),
    sending: sending.on,
  };
});
