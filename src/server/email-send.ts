/**
 * Sends the emails waiting in the `emails` table.
 *
 * Sending is on only when the email service is connected: RESEND_API_KEY
 * (from resend.com) and EMAIL_FROM (an address at the restaurant's own
 * domain, such as "Mack's Pizza <orders@example.com>"). Until then emails
 * are only saved, and staff read them on the Emails screen.
 *
 * Replies go to the order email address in Settings. Practice sends only
 * to listed test addresses and starts each subject with "[Practice]".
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

export function emailSending(practice = false) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  const recipients = practice
    ? (process.env.PRACTICE_EMAIL_ALLOWLIST ?? "").split(",")
      .map((address) => address.trim().toLowerCase())
      .filter((address) => /^[^\s@*<>;]+@[^\s@*<>;]+\.[a-z]{2,}$/.test(address))
    : undefined;
  return { on: Boolean(key && from && (!recipients || recipients.length)), from, recipients };
}

interface Waiting {
  id: string;
  to_email: string;
  subject: string;
  body_text: string;
  send_claim_until: Date;
}

/**
 * Sends up to `limit` waiting emails and returns how many went out. An
 * email is claimed before it is sent, so two requests arriving together
 * never send the same one twice. A failed one is tried three times in all.
 */
export async function sendWaitingEmails(sql: Sql, limit = 10): Promise<number> {
  await hideOldEmailLinks(sql);
  const practice = await isPractice(sql);
  const sending = emailSending(practice);
  if (!sending.on || !sending.from) return 0;
  const replyTo = (await getSettings(sql)).orderEmail;
  const tried: string[] = [];
  let sent = 0;
  while (tried.length < limit) {
    // Claim one at a time. The lease outlasts the ten-second provider timeout,
    // even if earlier messages in this batch took a long time to send.
    const [email] = await sql<Waiting[]>`
      update emails set send_claim_until = now() + interval '1 minute'
      where id = (
        select id from emails
        where sent_at is null and attempts < ${MAX_ATTEMPTS} and created_at > now() - interval '1 day'
          and (send_claim_until is null or send_claim_until <= now())
          and exists (select 1 from practice_clock where enabled = ${practice})
          and not screen_only
          and not exists (select 1 from orders o where o.id = emails.order_id and o.note = 'practice')
          ${sending.recipients ? sql`and lower(to_email) in ${sql(sending.recipients)}` : sql``}
          ${tried.length ? sql`and id not in ${sql(tried)}` : sql``}
        order by created_at, id limit 1 for update skip locked)
      returning id, to_email, subject, body_text, send_claim_until`;
    if (!email) break;
    tried.push(email.id);
    let receipt: string | null = null;
    let problem: string | null = null;
    try {
      receipt = await deliver({
        id: email.id,
        from: sending.from,
        to: email.to_email,
        subject: practice ? `[Practice] ${email.subject}` : email.subject,
        text: email.body_text,
        replyTo,
      });
    } catch (error) {
      problem = error instanceof DeliveryProblem ? error.message : "The email service didn’t confirm this message.";
      console.error("Email not confirmed", email.id, problem);
    }
    // A crash before this write consumes no attempt. The next worker uses
    // the same Resend key. A late result cannot overwrite a newer claim.
    const [recorded] = await sql`
      update emails set attempts = attempts + 1, send_claim_until = null, error = ${problem},
        resend_id = ${receipt}, sent_at = case when ${Boolean(receipt)} then now() else null end,
        body_text = case when ${Boolean(receipt)} or attempts + 1 >= ${MAX_ATTEMPTS}
          then regexp_replace(body_text, ${HIDE_LINKS}, ${HIDDEN}, 'g') else body_text end
      where id = ${email.id} and sent_at is null and send_claim_until = ${email.send_claim_until}
      returning id`;
    if (recorded && receipt) sent += 1;
  }
  return sent;
}

class DeliveryProblem extends Error {}

async function deliver(email: { id: string; from: string; to: string; subject: string; text: string; replyTo: string }): Promise<string> {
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
  if (!response.ok) throw new DeliveryProblem(`The email service answered ${response.status}.`);
  const result = await response.json();
  if (typeof result?.id !== "string" || !result.id.trim()) throw new DeliveryProblem("The email service didn’t confirm this message.");
  return result.id;
}
