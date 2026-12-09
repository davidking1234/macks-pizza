import { roleAtLeast } from "@/server/auth";
import { isPractice } from "@/server/clock";
import { db } from "@/server/db";
import { emailSending } from "@/server/email-send";
import { requireStaff, route } from "@/server/request";

/** The newest emails the site wrote to customers. */
export const GET = route(async () => {
  const staff = await requireStaff();
  // On a practice site that sends no email, an admin sees the links whole, so
  // the people trying it out can follow them. Nothing on a practice site is real.
  const whole = roleAtLeast(staff.role, "admin") && (await isPractice(db())) && !emailSending().on;
  const emails = await db()<{ id: string; to_email: string; subject: string; body_text: string; created_at: Date; sent_at: Date | null; error: string | null }[]>`
    select id, to_email, subject, body_text, created_at, sent_at, error from emails order by created_at desc limit 100`;
  return {
    emails: emails.map((email) => ({
      id: email.id,
      to: email.to_email,
      subject: email.subject,
      // The link in an email lets its customer cancel and be refunded, or choose a new password: staff see the email, not the key.
      body: whole ? email.body_text : email.body_text.replace(/([?&](?:k|reset)=)[A-Za-z0-9_-]+/g, "$1(hidden)"),
      createdAt: email.created_at.toISOString(),
      sent: Boolean(email.sent_at),
      /** Why it did not go out, when sending failed. */
      problem: email.sent_at ? undefined : (email.error ?? undefined),
    })),
    /** False until the email service is connected: emails are only kept here. */
    sending: emailSending().on,
  };
});
