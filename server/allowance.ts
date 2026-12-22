/**
 * The day's allowance. Cloudflare's free plan has daily limits for the whole account, and other things live on the same
 * account, so the rooms stop by themselves well before. Pure.
 */

/**
 * Cloudflare's own daily limits for Durable Objects are 100,000 requests, and 13,000 GB-seconds, which is 104,000 seconds
 * of open rooms. Its prices count 20 messages as one request. Whether the free limit does too is not written anywhere, so
 * here every message counts as one. MESSAGES_A_DAY in wrangler.jsonc changes the first number, once the dashboard shows
 * what a real evening costs.
 */
export const CAP = { messages: 60_000, seconds: 54_000 };

export interface Used {
  /** in UTC, as Cloudflare counts */
  day: string;
  messages: number;
  seconds: number;
}

/** Adds what a room has used. */
export function add(used: Used | undefined, now: number, messages: number, seconds: number): Used {
  const day = new Date(now).toISOString().slice(0, 10);
  const today = used?.day === day ? used : { day, messages: 0, seconds: 0 };
  return { day, messages: today.messages + messages, seconds: today.seconds + seconds };
}

export const spent = (used: Used, messages = CAP.messages) => used.messages >= messages || used.seconds >= CAP.seconds;
