import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Sql } from "./db";
import { sendWaitingEmails } from "./email-send";
import { saveEmail } from "./emails";
import { sendPracticeOnlineOrder, startPracticeNight } from "./simulator";
import { at, closeTestDb, FRIDAY, testDb } from "./testing";

let sql: Sql;

interface Sent {
  url: string;
  headers: Record<string, string>;
  body: { from: string; to: string[]; subject: string; text: string; reply_to?: string };
}

function service(status = 200) {
  const sent: Sent[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      sent.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
      return new Response(status === 200 ? '{"id":"abc"}' : "no thanks", { status });
    }),
  );
  return sent;
}

const email = { to: "pat@example.com", subject: "Your Mack's Pizza order", body: "Pickup number 700." };

beforeEach(async () => {
  sql = await testDb();
  vi.stubEnv("RESEND_API_KEY", "test-key");
  vi.stubEnv("EMAIL_FROM", "Mack's Pizza <orders@example.com>");
  vi.stubEnv("PRACTICE_EMAIL_ALLOWLIST", email.to);
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Unexpected network request")));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

afterAll(closeTestDb);

describe("sending emails", () => {
  it("sends nothing until the email service is connected", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    const sent = service();
    await saveEmail(sql, email);
    expect(await sendWaitingEmails(sql)).toBe(0);
    expect(sent).toHaveLength(0);
    const [row] = await sql`select sent_at, attempts from emails`;
    expect(row).toMatchObject({ sent_at: null, attempts: 0 });
  });

  it("sends a waiting email once, with replies going to the restaurant", async () => {
    const sent = service();
    await saveEmail(sql, email);
    expect(await sendWaitingEmails(sql)).toBe(1);
    expect(await sendWaitingEmails(sql)).toBe(0);

    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe("https://api.resend.com/emails");
    expect(sent[0].headers.Authorization).toBe("Bearer test-key");
    expect(sent[0].body).toMatchObject({
      from: "Mack's Pizza <orders@example.com>",
      to: ["pat@example.com"],
      text: "Pickup number 700.",
      reply_to: "mackspizzaofshorders@gmail.com",
    });
    const [row] = await sql`select sent_at, error from emails`;
    expect(row.sent_at).not.toBeNull();
    expect(row.error).toBeNull();
  });

  it("marks practice emails so nobody takes them for a real order", async () => {
    const sent = service();
    await saveEmail(sql, email);
    await sendWaitingEmails(sql);
    expect(sent[0].body.subject).toBe("[Practice] Your Mack's Pizza order");

    await sql`update practice_clock set enabled = false`;
    vi.stubEnv("PRACTICE_EMAIL_ALLOWLIST", "");
    await saveEmail(sql, email);
    await sendWaitingEmails(sql);
    expect(sent[1].body.subject).toBe("Your Mack's Pizza order");
  });

  it("keeps practice emails local by default and allows only explicitly listed addresses", async () => {
    const sent = service();
    vi.stubEnv("PRACTICE_EMAIL_ALLOWLIST", "");
    await saveEmail(sql, { ...email, to: "other@example.com" });
    await saveEmail(sql, email);
    expect(await sendWaitingEmails(sql)).toBe(0);
    vi.stubEnv("PRACTICE_EMAIL_ALLOWLIST", "*, *@example.com, example.com");
    expect(await sendWaitingEmails(sql)).toBe(0);
    vi.stubEnv("PRACTICE_EMAIL_ALLOWLIST", "test@example.org, PAT@Example.com ");
    expect(await sendWaitingEmails(sql, 1)).toBe(1);
    expect(sent.map((request) => request.body.to)).toEqual([[email.to]]);
    const [blocked] = await sql`select sent_at, attempts, send_claim_until from emails where to_email = 'other@example.com'`;
    expect(blocked).toMatchObject({ sent_at: null, attempts: 0, send_claim_until: null });
  });

  it("never sends the emails of orders the practice night made up", async () => {
    const sent = service();
    vi.stubEnv("PRACTICE_EMAIL_ALLOWLIST", "dana.whitman@example.com");
    await sql`update practice_clock set enabled = true`;
    await startPracticeNight(sql, { scenario: "quiet", date: FRIDAY, minutes: at(18, 15), autoOrders: false, autoKitchen: false });
    expect(await sendPracticeOnlineOrder(sql)).toBe(true);
    expect((await sql`select 1 from emails`).length).toBe(1);
    expect(await sendWaitingEmails(sql)).toBe(0);
    // The practice night can be reset, deleting the original order.
    await sql`delete from orders where note = 'practice'`;
    expect((await sql`select order_id, screen_only from emails`)[0]).toMatchObject({ order_id: null, screen_only: true });
    expect(await sendWaitingEmails(sql)).toBe(0);
    expect(sent).toHaveLength(0);
  });

  it("tries a failed email three times, then leaves it for staff to see", async () => {
    const sent = service(500);
    await saveEmail(sql, { ...email, body: "https://example.com/order/TICKET#k=private" });
    for (let i = 0; i < 5; i += 1) expect(await sendWaitingEmails(sql)).toBe(0);
    expect(sent).toHaveLength(3);
    const [row] = await sql`select sent_at, attempts, error, body_text from emails`;
    expect(row.sent_at).toBeNull();
    expect(row.attempts).toBe(3);
    expect(row.error).toContain("500");
    expect(row.body_text).toBe("https://example.com/order/TICKET#k=(hidden)");
  });

  it("leaves no false success when a worker crashes and reclaims the last try under the same Resend key", async () => {
    const started = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const keys: string[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      keys.push((init.headers as Record<string, string>)["Idempotency-Key"]);
      if (keys.length === 1) {
        started.resolve();
        await release.promise;
        return Response.json({ id: "late-result" });
      }
      return Response.json({ id: "confirmed" });
    });
    const body = "https://example.com/order/TICKET?k=private";
    await saveEmail(sql, { ...email, body });
    await sql`update emails set attempts = 2`;
    const first = sendWaitingEmails(sql);
    await started.promise;
    try {
      const [held] = await sql`select id, attempts, sent_at, send_claim_until, body_text from emails`;
      expect(held).toMatchObject({ attempts: 2, sent_at: null, body_text: body });
      expect(held.send_claim_until).not.toBeNull();
      expect(await sendWaitingEmails(sql)).toBe(0);
      await sql`update emails set send_claim_until = now() - interval '1 second'`;
      expect(await sendWaitingEmails(sql)).toBe(1);
      expect(keys).toEqual([`macks-email-${held.id}`, `macks-email-${held.id}`]);
    } finally {
      release.resolve();
      expect(await first).toBe(0);
    }
    const [saved] = await sql`select attempts, resend_id, sent_at, send_claim_until, body_text from emails`;
    expect(saved).toMatchObject({ attempts: 3, resend_id: "confirmed", send_claim_until: null, body_text: "https://example.com/order/TICKET?k=(hidden)" });
    expect(saved.sent_at).not.toBeNull();
  });

  it("does not mark an unconfirmed response as sent or consume all retries in one batch", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    await saveEmail(sql, email);
    await saveEmail(sql, email);
    expect(await sendWaitingEmails(sql)).toBe(0);
    expect(await sql`select attempts, sent_at from emails`).toEqual([{ attempts: 1, sent_at: null }, { attempts: 1, sent_at: null }]);
    service();
    expect(await sendWaitingEmails(sql)).toBe(2);
  });

  it("does not send the same email twice when two requests arrive together", async () => {
    const sent = service();
    await saveEmail(sql, email);
    const counts = await Promise.all([sendWaitingEmails(sql), sendWaitingEmails(sql), sendWaitingEmails(sql)]);
    expect(counts.reduce((sum, count) => sum + count, 0)).toBe(1);
    expect(sent).toHaveLength(1);
  });

  it("keeps the words of a sent email and forgets the key in its link", async () => {
    const sent = service();
    const body = "Cancel here: https://example.com/order/ABC123#k=secretKey_123-xyz\nNew password: https://example.com/account?reset=resetKey456";
    await saveEmail(sql, { ...email, body });
    await sendWaitingEmails(sql);
    // The customer got the working links.
    expect(sent[0].body.text).toBe(body);
    const [row] = await sql`select body_text from emails`;
    expect(row.body_text).toBe("Cancel here: https://example.com/order/ABC123#k=(hidden)\nNew password: https://example.com/account?reset=(hidden)");
  });

  it("keeps the link while an email is still waiting, and forgets it once it is a day old", async () => {
    service(500);
    await saveEmail(sql, { ...email, body: "https://example.com/order/ABC123?k=secretKey" });
    await sendWaitingEmails(sql);
    expect((await sql`select body_text from emails`)[0].body_text).toContain("k=secretKey");

    await sql`update emails set created_at = now() - interval '2 days'`;
    await sendWaitingEmails(sql);
    expect((await sql`select body_text from emails`)[0].body_text).toBe("https://example.com/order/ABC123?k=(hidden)");
  });
});
