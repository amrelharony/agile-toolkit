/**
 * Quiz rooms: what a participant's tab keeps for its session, in
 * sessionStorage like the room identity (`visitor-rooms.ts`): a refresh
 * keeps it, closing the tab forgets it, and nothing here is sent as it is.
 *  - The tab's secret. It travels inside every sealed answer, and the host
 *    ties the member id to it on first use, so nobody else can answer under
 *    that id (`host.ts`). A refresh keeps it, so the same person goes on.
 *  - The picks this tab locked in, by question (its wire id), and whether
 *    the host confirmed each, so a refresh still shows the answer as locked
 *    and sends an unconfirmed one again.
 * The picks go once the room is over for this tab or it leaves
 * (`clearPickMemo`), and the secret with them once the room can't take
 * this member back (it ended, ran out of time, or removed them). Every
 * read and write is guarded: with storage blocked, it all lives in the
 * tab's memory only.
 */

import { tabSecret as sharedTabSecret } from "../tab-secret";
import { ROUND_ID_RE } from "../vote-room/wire";
import { QUIZ_CAPS } from "@/lib/quiz/limits";
import { isQuizPick } from "./protocol";

const PREFIX = "agile-toolkit:quiz-room:";

function session(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null; // storage blocked
  }
}

/**
 * This tab's secret in room `code` as member `member`: the stored one, or
 * `make()`'s, stored for next time (the shared `tab-secret.ts`, under the
 * quiz's prefix).
 */
export function tabSecret(code: string, member: string, make: () => string): string {
  return sharedTabSecret(PREFIX, code, member, make);
}

/** A pick this tab locked in: display indexes, and whether the host confirmed it. */
export interface LockedPick {
  pick: number[];
  acked: boolean;
}

/** Question wire id → this tab's locked pick, at most a game's worth. */
export type QuizPickMemo = Record<string, LockedPick>;

const key = (code: string, member: string) => `${PREFIX}picks:${code}:${member}`;
/** Where `tabSecret` keeps the secret (the shared `tab-secret.ts`'s key, under the quiz's prefix). */
const secretKey = (code: string, member: string) => `${PREFIX}secret:${code}:${member}`;

/** The picks this tab locked in, in room `code` (empty when none or unreadable). */
export function readPickMemo(code: string, member: string): QuizPickMemo {
  let raw: string | null = null;
  try {
    raw = session()?.getItem(key(code, member)) ?? null;
  } catch {
    raw = null;
  }
  if (!raw || raw.length > 8_000) return {};
  let m: unknown;
  try {
    m = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!m || typeof m !== "object" || Array.isArray(m)) return {};
  const out: QuizPickMemo = {};
  for (const [qid, v] of Object.entries(m as Record<string, unknown>)) {
    if (!ROUND_ID_RE.test(qid) || !v || typeof v !== "object") continue;
    const { pick, acked } = v as Record<string, unknown>;
    if (!isQuizPick(pick) || typeof acked !== "boolean") continue;
    out[qid] = { pick: [...pick], acked };
    if (Object.keys(out).length >= QUIZ_CAPS.gameItems) break;
  }
  return out;
}

/** Keep `memo`, its newest `QUIZ_CAPS.gameItems` entries only. */
export function writePickMemo(code: string, member: string, memo: QuizPickMemo): void {
  const entries = Object.entries(memo).slice(-QUIZ_CAPS.gameItems);
  try {
    session()?.setItem(key(code, member), JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Full or blocked: memory only.
  }
}

/**
 * Forget the picks this tab locked in, in room `code` as `member`, and with
 * `secret` the tab's secret too. Keep the secret while this member can
 * still come back to the same room from this tab (after leaving it, or
 * while the host is away): a rejoin under the same member id with a new
 * secret would be refused as someone else's.
 */
export function clearPickMemo(
  code: string,
  member: string,
  { secret = false }: { secret?: boolean } = {}
): void {
  const s = session();
  try {
    s?.removeItem(key(code, member));
    if (secret) s?.removeItem(secretKey(code, member));
  } catch {
    // Blocked: nothing was kept.
  }
}
