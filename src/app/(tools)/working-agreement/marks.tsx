import { TickBox } from "@/components/ink/tick-box";
import { draftBox, nib } from "@/lib/ink/draft";
import { mulberry32, r1, seedFrom } from "@/lib/ink/rng";
import type { CharterCheckInResult, CharterConsentVote } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { firstChars } from "@/lib/utils/first-chars";

/** A rule in a check-in round: not checked, or what the round found. */
export type RoundResult = "unset" | CharterCheckInResult;

// The same box as TickBox's, so the four stand in one row.
const BOX = draftBox(3, 4.6, 15.4, 15, { seed: 6, r: 1.4 });
const BOX_LINE = nib(BOX, 1.9, 4);
const HALF = {
  partly: { paint: "ink-fill-warning", mark: nib("M6.4 12.4L15.2 12", 3.6, 5) },
  not_working: {
    paint: "ink-fill-danger",
    mark: nib("M6.6 8L14.8 16.6M15 7.8L6.4 16.4", 3, 5),
  },
} as const;
const PALE = { opacity: 0.4 };

/**
 * What a check-in found, as the mark a pen leaves in a rule's box: empty, ticked, a dash
 * for partly, a cross. Decorative: the rule or the round says it in words.
 */
export function RoundMark({ result, className }: { result: RoundResult; className?: string }) {
  if (result === "unset" || result === "working") {
    return <TickBox state={result === "working" ? "done" : "open"} className={className} />;
  }
  const { paint, mark } = HALF[result];
  return (
    <svg
      viewBox="0 0 24 24"
      className={cn("pointer-events-none h-6 w-6 shrink-0 overflow-visible", className)}
      aria-hidden="true"
      focusable="false"
      data-round-mark={result}
    >
      <path className="ink-paint ink-fill-paper" d={BOX} />
      <path className={cn("ink-paint", paint)} d={BOX} style={PALE} />
      <path className="ink-fill-ink" d={BOX_LINE} />
      <path className="ink-fill-ink" d={mark} />
    </svg>
  );
}

/** As many as stay countable at a glance; the sentence beside them carries the number. */
const ROW_MAX = 24;

/** A round as its rules' boxes, in a row. */
export function RoundStrip({
  results,
  className,
}: {
  results: readonly RoundResult[];
  className?: string;
}) {
  if (results.length === 0 || results.length > ROW_MAX) return null;
  return (
    <span
      className={cn("flex flex-wrap gap-0.5", className)}
      aria-hidden="true"
      data-round-strip=""
    >
      {results.map((r, i) => (
        <RoundMark key={i} result={r} className="h-5 w-5" />
      ))}
    </span>
  );
}

const SIGNS = {
  consent: {
    tone: "ink-fill-accent2",
    line: nib(
      "M4 12.4Q5.4 2.4 8.6 3.4Q10.4 5.2 6.6 12Q10.4 6.8 12.2 8.4Q12 12 14.4 11.2Q17.6 8.6 22 9.6",
      2,
      3
    ),
  },
  concern: {
    tone: "ink-fill-warning",
    line: nib(
      "M9.4 5Q9.8 1.6 13.2 1.8Q17 2.2 16.2 5.6Q15.2 8 13 8.6L12.8 9.8M12.7 12.2L12.9 12.4",
      2.4,
      4
    ),
  },
  object: { tone: "ink-fill-danger", line: nib("M8.4 2.8L17.4 12.2M17.6 2.6L8.2 12", 2.6, 5) },
} as const;

/**
 * One person's answer on the line that waits for it: signed, a question mark for a
 * concern, a cross for an objection, or still an empty dashed line. Decorative.
 */
export function SignMark({ vote, className }: { vote?: CharterConsentVote; className?: string }) {
  return (
    <svg
      viewBox="0 0 26 18"
      className={cn("pointer-events-none h-[18px] w-[26px] shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-sign={vote ?? "none"}
    >
      <path
        className="ink-rule ink-tone-sub"
        d="M2.4 15.6Q13 15 23.6 15.8"
        strokeWidth={1.5}
        strokeDasharray={vote ? undefined : "2.6 3"}
      />
      {vote && <path className={SIGNS[vote].tone} d={SIGNS[vote].line} />}
    </svg>
  );
}

/** The big first letter of a name, as a pen makes it. */
const CAPITALS: Readonly<Record<string, string>> = {
  A: "M4 22L11 3L15 21M6 15Q11 12 16 15",
  B: "M6 3L5 22M4 5Q15 0 15 7Q14 12 7 12Q17 12 15 18Q12 23 5 21",
  C: "M16 7Q11 0 6 8Q2 18 9 21Q14 22 17 16",
  D: "M7 4L6 21M4 5Q17 0 17 11Q16 22 5 21",
  E: "M15 5Q8 1 6 6Q6 11 12 12Q4 12 5 18Q8 24 16 18",
  F: "M9 4Q8 14 6 22M4 6Q10 2 17 4M6 13Q11 11 14 12",
  G: "M16 7Q11 0 6 8Q2 18 8 20Q14 20 15 13L16 22Q13 29 8 26",
  H: "M6 4L5 21M15 3L14 21M5 13Q10 11 15 12",
  I: "M6 5Q11 2 15 4M10 4L9 21M5 21Q10 19 14 21",
  J: "M6 5Q11 2 17 4M13 4L11 20Q9 27 4 23",
  K: "M6 3L5 22M16 4Q11 11 6 13Q12 14 17 21",
  L: "M12 5Q9 0 8 8Q8 16 5 20Q11 18 17 21",
  M: "M4 22L7 4L11 16L15 4L17 21",
  N: "M5 22L6 4L15 21L16 3",
  O: "M11 3Q3 5 4 14Q6 23 12 21Q18 17 16 9Q14 3 9 5",
  P: "M7 4L6 22M4 6Q15 0 16 8Q15 14 7 13",
  Q: "M11 3Q3 5 4 14Q6 22 12 20Q18 16 16 9Q14 3 9 5M11 16Q14 20 18 22",
  R: "M7 4L6 22M4 6Q15 0 16 8Q15 13 7 13Q12 14 16 21",
  S: "M15 6Q8 0 6 7Q7 12 12 13Q16 18 10 21Q5 22 4 17",
  T: "M4 6Q10 2 18 4M11 4L9 22",
  U: "M5 4Q3 20 8 21Q14 20 15 4Q14 14 17 20",
  V: "M4 4Q8 10 10 21Q12 9 17 3",
  W: "M3 4Q5 12 7 21Q9 13 11 8Q12 14 14 21Q16 12 18 3",
  X: "M5 4Q11 12 16 21M16 4Q10 12 4 21",
  Y: "M5 4Q7 12 12 11M17 3Q13 15 8 26",
  Z: "M5 6Q11 2 16 4Q9 12 4 20Q10 18 17 21",
};
/** For a name in another alphabet. */
const LOOP = "M5 21Q8 3 16 4Q20 8 9 20";

/**
 * A name written by hand: its first letter, a run of small ones about as long as the name
 * with a tall one here and there, and one of three ways to end. The same name always signs
 * the same way.
 */
export function signatureOf(name: string): string {
  const seed = seedFrom(name.trim().toLowerCase());
  const rand = mulberry32(seed);
  const between = (a: number, b: number) => a + (b - a) * rand();
  const letters = Math.max(3, Math.min(7, name.trim().length));
  const step = between(5.4, 7);
  const base = 20.5;
  // "É" signs as E; a name that starts with anything but a letter from A to Z gets the loop.
  const first = firstChars(name)
    .normalize("NFD")
    .replace(/[^a-z]/gi, "")
    .toUpperCase();
  let x = 18;
  let d = `${CAPITALS[first] ?? LOOP}M${x} ${base - 5}`;
  for (let i = 0; i < letters; i++) {
    const kind = rand();
    const mid = r1(x + step * 0.5);
    const end = r1(x + step);
    if (kind < 0.2) d += `Q${r1(x + step * 0.9)} 5 ${mid} 6Q${r1(x + 1)} 12 ${end} ${base - 1}`;
    else if (kind < 0.35) d += `Q${mid} ${base} ${mid} 28Q${r1(x - 1)} 28 ${end} ${base - 4}`;
    else
      d += `Q${mid} ${r1(base - between(6, 10))} ${mid} ${base}Q${mid} ${r1(base - 3)} ${end} ${r1(base - between(3, 6))}`;
    x += step;
  }
  const end = seed % 3;
  if (end === 0) return `${d}Q${r1(x + 8)} 12 ${r1(x + 17)} 15`;
  if (end === 1) return `${d}Q${r1(x + 9)} 16 ${r1(x + 5)} 24Q${r1(x - 16)} 28 12 26`;
  return `${d}Q${r1(x + 12)} 4 ${r1(x + 15)} 9Q${r1(x + 12)} 16 ${r1(x + 1)} 18`;
}

const RULES = [
  "M0 3.2C24 1.8 68 4.6 100 2.8",
  "M0 2.6C32 4.6 64 1.8 100 3.4",
  "M0 3.2C20 4.4 76 2 100 3.6",
] as const;

/** A line ruled right across, by hand. */
export function RuledLine({
  seed = 0,
  quiet = false,
  className,
}: {
  seed?: number;
  quiet?: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 100 6"
      preserveAspectRatio="none"
      className={cn("pointer-events-none block h-1.5 w-full", className)}
      aria-hidden="true"
      focusable="false"
    >
      <path
        className={cn("ink-rule", quiet ? "ink-tone-sub" : "ink-tone-ink")}
        d={RULES[seed % RULES.length]}
        strokeWidth={quiet ? 1.2 : 2}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

const CHANGES = {
  added: { tone: "ink-fill-success", line: nib("M2.4 16L9.6 4.4L17 16", 2.8, 2) },
  removed: { tone: "ink-fill-danger", line: nib("M2 10.6Q10 8.6 18 10", 3.2, 3) },
  reworded: {
    tone: "ink-fill-warning",
    line: nib("M2 11.6Q4.6 5.4 8 9.4Q11.6 14.8 14.2 10.6Q15.6 8 18 8.2", 2.8, 4),
  },
  moved: {
    tone: "ink-fill-info",
    line: nib("M3.6 16.4Q3 6.4 15.6 7.2M11.2 2.8L16.6 7.2L11.8 12.2", 2.6, 5),
  },
  redescribed: {
    tone: "ink-fill-ink",
    line: nib("M3 5.4L17 5M3.2 10.2L17 10M3.2 15L11.4 14.8", 1.9, 6),
  },
} as const;

/** The proofreader's mark for each kind of change between two versions. Decorative. */
export function ChangeMark({ change }: { change: keyof typeof CHANGES }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className="pointer-events-none mt-0.5 h-4 w-4 shrink-0"
      aria-hidden="true"
      focusable="false"
    >
      <path className={CHANGES[change].tone} d={CHANGES[change].line} />
    </svg>
  );
}
