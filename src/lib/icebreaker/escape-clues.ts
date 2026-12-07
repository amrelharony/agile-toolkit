/**
 * Escape the Release, the half a player's phone may load: the chain's title,
 * its locks' titles and questions, the clue fragments and how they are dealt
 * to the seats. Never an answer or a hint: those are in ./escape-locks,
 * which only the host's page loads (a test walks the play page's imports and
 * fails if it reaches that file, or if a word of an answer list is here).
 *
 * Dealing: the fragments are numbered lock by lock (fragment j of lock k is
 * g = 4k + j) and fragment g goes to seat g mod players. For 2 to 8 players
 * every fragment goes out once, every seat gets at least one (12 ≥ 8), and
 * no seat holds a whole lock, since a lock's four fragments land on four
 * seats in a row, which are at least two different seats.
 *
 * Every word is our own. Pure data and arithmetic: no React, no store.
 */

export const ESCAPE_CHAIN_IDS = ["stuck-release"] as const;
export type EscapeChainId = (typeof ESCAPE_CHAIN_IDS)[number];

/** The lock ids, in the order they open. */
export const ESCAPE_LOCK_IDS = ["lock-1", "lock-2", "lock-3", "lock-4"] as const;
export type EscapeLockId = (typeof ESCAPE_LOCK_IDS)[number];

/** The clock's choices, in minutes. */
export const ESCAPE_MINUTES = [15, 20, 25] as const;
export type EscapeMinutes = (typeof ESCAPE_MINUTES)[number];

/** How many can play: each seat holds its own clues. */
export const ESCAPE_PLAYERS = { min: 2, max: 8 } as const;

export interface EscapeLockMeta {
  id: EscapeLockId;
  /** "Lock 1", "The final lock". */
  label: string;
  title: string;
  /** What the team answers (the room shows it on every phone). */
  question: string;
}

export interface EscapeFragment {
  lock: EscapeLockId;
  text: string;
}

export interface EscapeChainMeta {
  id: EscapeChainId;
  title: string;
  /** What the team is told before they start. */
  story: string;
  locks: readonly EscapeLockMeta[];
  /** The clues, lock by lock, four a lock (the final lock has none: it uses the other three). */
  fragments: readonly EscapeFragment[];
}

const STUCK_RELEASE: EscapeChainMeta = Object.freeze({
  id: "stuck-release",
  title: "The stuck release",
  story:
    "The release is locked behind four locks. Each of you holds different clues: say what yours tell you, and open the locks together.",
  locks: Object.freeze([
    {
      id: "lock-1",
      label: "Lock 1",
      title: "The standup order",
      question: "In what order did the five speak at standup?",
    },
    {
      id: "lock-2",
      label: "Lock 2",
      title: "Over the limits",
      question: "How many cards are over the limits, in all?",
    },
    {
      id: "lock-3",
      label: "Lock 3",
      title: "The day work grew",
      question: "On which day was work added?",
    },
    {
      id: "lock-4",
      label: "The final lock",
      title: "The release code",
      question:
        "Which code opens the release? It is the second speaker's initial, the cards over the limits, then the first three letters of the day work was added.",
    },
  ] satisfies EscapeLockMeta[]),
  fragments: Object.freeze([
    { lock: "lock-1", text: "Five people spoke at standup: Ana, Ben, Chloe, Dev and Eli." },
    { lock: "lock-1", text: "Ben spoke straight after Eli." },
    { lock: "lock-1", text: "Ana spoke first and Dev spoke last." },
    { lock: "lock-1", text: "Chloe didn't speak second." },
    { lock: "lock-2", text: "The limits are Doing 3, Review 2 and Testing 2." },
    { lock: "lock-2", text: "Doing holds 5 cards, and one of them is blocked." },
    { lock: "lock-2", text: "Review holds 2 cards and Testing holds 3." },
    { lock: "lock-2", text: "Blocked cards still count towards a limit." },
    { lock: "lock-3", text: "Work remaining: Monday 40, Tuesday 34." },
    { lock: "lock-3", text: "Work remaining: Wednesday 37, Thursday 30." },
    { lock: "lock-3", text: "Work remaining: Friday 22." },
    { lock: "lock-3", text: "Work remaining only goes up when work is added." },
  ] satisfies EscapeFragment[]),
});

const CHAINS: Readonly<Record<EscapeChainId, EscapeChainMeta>> = Object.freeze({
  "stuck-release": STUCK_RELEASE,
});

export function isEscapeChainId(v: unknown): v is EscapeChainId {
  return typeof v === "string" && (ESCAPE_CHAIN_IDS as readonly string[]).includes(v);
}

/** A chain's meta by its id. */
export function escapeChain(id: EscapeChainId): EscapeChainMeta {
  return CHAINS[id];
}

/** Whether a number of players can play (2 to 8, whole). */
export function isEscapePlayers(v: unknown): v is number {
  return (
    typeof v === "number" &&
    Number.isInteger(v) &&
    v >= ESCAPE_PLAYERS.min &&
    v <= ESCAPE_PLAYERS.max
  );
}

/** A seat's clue: its fragment's number (1-based, as the cards print it), its lock and its text. */
export interface SeatClue {
  n: number;
  lock: EscapeLockMeta;
  text: string;
}

/**
 * Each seat's clues for `players` players (2–8): seat 1 first, every
 * fragment once, by its global number g to seat g mod players.
 */
export function dealClues(chain: EscapeChainMeta, players: number): SeatClue[][] {
  if (!isEscapePlayers(players)) return [];
  const seats: SeatClue[][] = Array.from({ length: players }, () => []);
  chain.fragments.forEach((f, g) => {
    const lock = chain.locks.find((l) => l.id === f.lock);
    if (lock) seats[g % players].push({ n: g + 1, lock, text: f.text });
  });
  return seats;
}

/** A seat's clues grouped by lock, in the locks' order. */
export function cluesByLock(
  clues: readonly SeatClue[]
): { lock: EscapeLockMeta; clues: SeatClue[] }[] {
  const out: { lock: EscapeLockMeta; clues: SeatClue[] }[] = [];
  for (const c of clues) {
    const group = out.find((g) => g.lock.id === c.lock.id);
    if (group) group.clues.push(c);
    else out.push({ lock: c.lock, clues: [c] });
  }
  return out;
}

/** The clue cards as Markdown, one card a seat, for Print clue cards. */
export function clueCardsMarkdown(chain: EscapeChainMeta, players: number): string {
  const out: string[] = [];
  dealClues(chain, players).forEach((clues, i) => {
    out.push(`## ${chain.title}: player ${i + 1}`, "");
    for (const group of cluesByLock(clues)) {
      out.push(
        `**${group.lock.label}, ${group.lock.title.toLowerCase()}:** ${group.lock.question}`
      );
      for (const c of group.clues) out.push(`- ${c.text}`);
      out.push("");
    }
    out.push("No peeking at the other cards.", "");
  });
  return `${out.join("\n").trimEnd()}\n`;
}
