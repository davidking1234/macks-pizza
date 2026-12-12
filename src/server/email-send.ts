/**
 * Sends the emails waiting in the `emails` table.
 *
 * Sending is on only when the email service is connected: RESEND_API_KEY
 * (from resend.com) and EMAIL_FROM (an address at the restaurant's own
 * domain, such as "Mack's Pizza <orders@example.com>"). Until then emails
 * are only saved, and staff read them on the Emails screen.
 *
 * Replies go to the order email address in Settings. On the practice site
 * every subject starts with "[Practice]".
 */

import { isPractice } from "./clock";
import type { Sql } from "./db";
import { getSettings } from "./settings";

const MAX_ATTEMPTS = 3;

/**
 * The link in an email lets its customer cancel and be refunded, or choose a
 * new password. Once the email has gone out (or never will), the stored copy
 * keeps the words and loses the key.
 */
const HIDE_LINKS = String.raw`([?#&](k|reset)=)[A-Za-z0-9_-]+`;
const HIDDEN = String.raw`\1(hidden)`;

/** Hides the keys in emails that are no longer waiting to be sent: given up on, or more than a day old. */
export async function hideOldEmailLinks(sql: Sql): Promise<void> {
  await sql`
    update emails set body_text = regexp_replace(body_text, ${HIDE_LINKS}, ${HIDDEN}, 'g')
    where (attempts >= ${MAX_ATTEMPTS} or created_at < now() - interval '1 day') and body_text ~ ${HIDE_LINKS}`;
}

export function emailSending(): { on: boolean; from?: string } {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  return key && from ? { on: true, from } : { on: false };
}

interface Waiting {
  id: string;
  to_email: string;
  subject: string;
  body_text: string;
}

/**
 * Sends up to `limit` waiting emails and returns how many went out. An
 * email is claimed before it is sent, so two requests arriving together
 * never send the same one twice. A failed one is tried three times in all.
 */
export async function sendWaitingEmails(sql: Sql, limit = 10): Promise<number> {
  await hideOldEmailLinks(sql);
  const sending = emailSending();
  if (!sending.on) return 0;

  const claimed = await sql<Waiting[]>`
    update emails set sent_at = now(), attempts = attempts + 1
    where id in (
      select id from emails
      where sent_at is null and attempts < ${MAX_ATTEMPTS} and created_at > now() - interval '1 day'
        -- An order the practice night made up has a made-up customer: its emails are only ever read on screen.
        and not exists (select 1 from orders o where o.id = emails.order_id and o.note = 'practice')
      order by created_at limit ${limit} for update skip locked)
    returning id, to_email, subject, body_text`;
  if (claimed.length === 0) return 0;

  const practice = await isPractice(sql);
  const replyTo = (await getSettings(sql)).orderEmail;
  let sent = 0;
  for (const email of claimed) {
    try {
      await deliver({
        id: email.id,
        from: sending.from!,
        to: email.to_email,
        subject: practice ? `[Practice] ${email.subject}` : email.subject,
        text: email.body_text,
        replyTo,
      });
      await sql`update emails set error = null, body_text = regexp_replace(body_text, ${HIDE_LINKS}, ${HIDDEN}, 'g') where id = ${email.id}`;
      sent += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : "The email could not be sent.";
      console.error("Email not sent", email.id, message);
      await sql`update emails set sent_at = null, error = ${message.slice(0, 500)} where id = ${email.id}`;
    }
  }
  return sent;
}

async function deliver(email: { id: string; from: string; to: string; subject: string; text: string; replyTo: string }): Promise<void> {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
      // The service drops a repeat of the same email, should a retry cross a slow success.
      "Idempotency-Key": `macks-email-${email.id}`,
    },
    body: JSON.stringify({ from: email.from, to: [email.to], subject: email.subject, text: email.text, reply_to: email.replyTo || undefined }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`The email service answered ${response.status}. ${detail.slice(0, 300)}`);
  }
}
