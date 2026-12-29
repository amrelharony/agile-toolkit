import { useMemo, type CSSProperties } from "react";
import { ChosenTick } from "@/components/ink/choice-picture";
import { draftBox, nib } from "@/lib/ink/draft";
import { r1, seedFrom } from "@/lib/ink/rng";
import { PIGMENT_VAR, type InkTone } from "@/lib/ink/types";
import type { ExampleMap, ExampleMapQuestion } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

/** The four colours of an example map's cards. */
export type CardKind = "story" | "rule" | "example" | "question";
const PAINT: Record<CardKind, InkTone> = {
  story: "warning",
  rule: "info",
  example: "success",
  question: "danger",
};

/** An index card's paper, for `ink-note`. */
export const cardPaper = (kind: CardKind): CSSProperties =>
  ({ "--note": PIGMENT_VAR[PAINT[kind]] }) as CSSProperties;
/** Plain paper: a question that is no longer open. */
export const PLAIN_PAPER = { "--note": "var(--card)" } as CSSProperties;

const KEY_CARD = draftBox(1.2, 1.4, 15.4, 10.2, { seed: 4, r: 1.4 });
/** What tells the cards apart without their colours: a rule's head, a question's mark. */
const KEY_MARK: Partial<Record<CardKind, string>> = {
  rule: "M1.6 4.2L16.4 4.4",
  question: "M7 5Q7.2 3.4 9 3.4Q11 3.5 10.8 5Q10.6 6 9 6.6L9 7.4M9 9.3L9.1 9.4",
};

/** One small card in the middle of a sentence: the colour and mark that count has on the map. */
export function KeyCard({ kind }: { kind: CardKind }) {
  return (
    <svg
      viewBox="0 0 18 13"
      className="pointer-events-none mr-1 inline-block h-[13px] w-[18px] align-[-2px]"
      aria-hidden="true"
      focusable="false"
      data-key={kind}
    >
      <path className="ink-paint ink-fill-paper" d={KEY_CARD} />
      <path className={`ink-paint ink-fill-${PAINT[kind]}`} d={KEY_CARD} />
      <path className="ink-rule ink-tone-ink" d={KEY_CARD} strokeWidth={1.5} />
      {KEY_MARK[kind] && (
        <path className="ink-rule ink-tone-ink" d={KEY_MARK[kind]} strokeWidth={1.4} />
      )}
    </svg>
  );
}

const ASK = nib(
  "M10 11.4Q10.4 4.4 17.4 4.2Q25.2 4.4 24.8 11.4Q24 16 19 18.6Q16.8 20 16.8 24.4",
  4,
  3
);
const ASK_DOT =
  "M14.4 30.4Q14.6 28 17 28Q19.4 28.2 19.2 30.6Q19 32.8 16.8 32.8Q14.4 32.8 14.4 30.4Z";
const CROSSED = nib("M4.6 25.4Q16 18.6 31 9.6", 2.6, 6);

/**
 * A question's mark, as large as two lines of its text: a question mark while it
 * is open, a tick once somebody has answered it, a question mark struck out when
 * the team let it go. The words under the question say the same.
 */
export function QuestionMark({ status }: { status: ExampleMapQuestion["status"] }) {
  if (status === "answered") return <ChosenTick className="h-8 w-8" />;
  const open = status === "open";
  return (
    <svg
      viewBox="0 0 35 36"
      className="pointer-events-none h-8 w-8 shrink-0"
      aria-hidden="true"
      focusable="false"
      data-question={status}
    >
      <path className={open ? "ink-fill-danger" : "ink-fill-sub"} d={ASK} />
      <path className={open ? "ink-fill-danger" : "ink-fill-sub"} d={ASK_DOT} />
      {!open && <path className="ink-fill-ink" d={CROSSED} />}
    </svg>
  );
}

/* ── The whole map, small ────────────────────────────────────────────── */

/** The most room the picture takes; a small map is narrower. */
export const MAP_W = 320;
export const MAP_H = 120;
/** A question's card, and the air round it. */
const ASK_W = 24;
const ASK_GAP = 4;

export interface Spot {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface MapSpots {
  /** How far right the last card reaches, and the picture with it. */
  width: number;
  story: Spot;
  rules: Spot[];
  /** Each example under its own rule. */
  examples: Spot[];
  questions: (Spot & { status: ExampleMapQuestion["status"] })[];
  /** Where a rule's first example is still missing; on an empty map, the pattern of one. */
  gaps: Spot[];
}

/**
 * Where every card of the map lies: the story on top, a column to each rule with
 * its examples under it, and the questions at the side.
 */
export function mapSpots(map: Pick<ExampleMap, "rules" | "examples" | "questions">): MapSpots {
  const perColumn = Math.max(5, Math.ceil(map.questions.length / 4));
  const columns = Math.ceil(map.questions.length / perColumn);
  const side = columns === 0 ? 0 : columns * (ASK_W + ASK_GAP) + 10;
  const none = map.rules.length === 0;
  const places = none ? 3 : map.rules.length;
  const pitch = Math.min(72, (MAP_W - side - 4) / places);
  const w = pitch * 0.88;
  const beside = 2 + Math.max(110, places * pitch) + (columns === 0 ? 0 : 10);
  const down = (MAP_H - 4) / perColumn;
  const questions = map.questions.map((q, i) => ({
    x: beside + Math.floor(i / perColumn) * (ASK_W + ASK_GAP),
    y: 2 + (i % perColumn) * down,
    w: ASK_W,
    h: Math.min(18, down * 0.78),
    status: q.status,
  }));

  const ruleAt = (i: number): Spot => ({ x: 2 + i * pitch, y: 31, w, h: 16 });
  const under = new Map(map.rules.map((r) => [r.id, [] as string[]]));
  map.examples.forEach((e) => under.get(e.ruleId)?.push(e.id));
  const longest = Math.max(1, ...Array.from(under.values(), (ids) => ids.length));
  const step = Math.min(22, (MAP_H - 55) / longest);
  const exampleAt = (i: number, k: number): Spot => {
    const r = ruleAt(i);
    return { x: r.x + w * 0.16, y: 53 + k * step, w: w * 0.84, h: step * 0.74 };
  };
  return {
    width: beside + columns * (ASK_W + ASK_GAP),
    story: { x: 2, y: 2, w: Math.max(110, places * pitch) - (pitch - w), h: 22 },
    rules: map.rules.map((_, i) => ruleAt(i)),
    examples: map.rules.flatMap((r, i) => under.get(r.id)!.map((_, k) => exampleAt(i, k))),
    questions,
    gaps: none
      ? [0, 1, 2].flatMap((i) => [ruleAt(i), exampleAt(i, 0), exampleAt(i, 1)])
      : map.rules.flatMap((r, i) => (under.get(r.id)!.length === 0 ? [exampleAt(i, 0)] : [])),
  };
}

const boxes = (spots: readonly Spot[], seed: number) =>
  spots
    .map((s, i) => draftBox(s.x, s.y, s.w, s.h, { seed: seed + i * 7, r: Math.min(2, s.h / 4) }))
    .join("");

/** What stands on a question's card: its mark while open, a tick, or a stroke through it. */
function markOn(q: MapSpots["questions"][number]): string {
  const k = q.h / 18;
  const at = (x: number, y: number) =>
    `${(q.x + q.w / 2 + x * k).toFixed(1)} ${(q.y + q.h / 2 + y * k).toFixed(1)}`;
  if (q.status === "answered") return `M${at(-4.4, 0.4)}L${at(-1.4, 3.6)}L${at(4.6, -4)}`;
  if (q.status === "dropped") return `M${at(-7.4, 3.8)}L${at(7.4, -3.8)}`;
  return `M${at(-2.8, -2.6)}Q${at(-2.6, -5.6)} ${at(0.2, -5.6)}Q${at(3.4, -5.4)} ${at(3, -2.4)}Q${at(2.6, -0.8)} ${at(0.2, 0.4)}L${at(0.2, 2)}M${at(0.2, 5)}L${at(0.3, 5.2)}`;
}

/**
 * The map as it would lie on the table: how many rules, how many examples hang
 * from each, which rule has none, and what is still open beside them. Its height
 * stays the same however many cards there are, so adding one moves nothing below.
 * Decorative: the lists below hold every card, and the line beside it the counts.
 */
export function MapPicture({ map, className }: { map: ExampleMap; className?: string }) {
  const { rules, examples, questions } = map;
  const art = useMemo(() => {
    const spots = mapSpots({ rules, examples, questions });
    const open = spots.questions.filter((q) => q.status === "open");
    const closed = spots.questions.filter((q) => q.status !== "open");
    const story = boxes([spots.story], 3);
    return {
      width: Math.ceil(spots.width),
      story,
      storyPen: nib(story, 2, 3),
      layers: [
        { tone: "info", d: boxes(spots.rules, 11) },
        { tone: "success", d: boxes(spots.examples, 23) },
        { tone: "danger", d: boxes(open, 41) },
        { tone: "paper", d: boxes(closed, 57) },
      ].filter((l) => l.d),
      gaps: boxes(spots.gaps, 5),
      heads: spots.rules
        .map((s) => `M${r1(s.x)} ${s.y + 5}L${r1(s.x + s.w)} ${s.y + 5.2}`)
        .join(""),
      marks: spots.questions.map(markOn).join(""),
      lines: storyLines(spots.story, seedFrom(map.id)),
    };
  }, [rules, examples, questions, map.id]);
  return (
    <svg
      viewBox={`0 0 ${art.width} ${MAP_H}`}
      className={cn("pointer-events-none h-auto max-w-full", className)}
      style={{ width: art.width }}
      aria-hidden="true"
      focusable="false"
      data-map=""
    >
      <path className="ink-shade" d={art.story} transform="translate(2 2)" />
      <path className="ink-paint ink-fill-paper" d={art.story} />
      <path className="ink-paint ink-fill-warning" d={art.story} />
      <path className="ink-rule ink-tone-sub" d={art.lines} strokeWidth={1.6} />
      <path className="ink-fill-ink" d={art.storyPen} />
      {art.gaps && (
        <path
          className="ink-rule ink-tone-sub"
          d={art.gaps}
          strokeWidth={1.5}
          strokeDasharray="3.4 3"
        />
      )}
      {art.layers.map((l) => (
        <g key={l.tone}>
          <path className="ink-shade" d={l.d} transform="translate(1.6 1.6)" />
          <path className="ink-paint ink-fill-paper" d={l.d} />
          {l.tone !== "paper" && <path className={`ink-paint ink-fill-${l.tone}`} d={l.d} />}
          <path className="ink-rule ink-tone-ink" d={l.d} strokeWidth={1.6} />
        </g>
      ))}
      <path className="ink-rule ink-tone-ink" d={art.heads} strokeWidth={1.4} />
      <path className="ink-rule ink-tone-ink" d={art.marks} strokeWidth={1.7} />
    </svg>
  );
}

/** Two lines of writing on the story's card, no two maps alike. */
function storyLines(s: Spot, seed: number): string {
  const long = 0.42 + (seed % 5) * 0.06;
  return `M${s.x + 8} ${s.y + 8}L${(s.x + 8 + (s.w - 16) * long).toFixed(1)} ${s.y + 7.6}M${s.x + 8} ${s.y + 14.6}L${(s.x + 8 + (s.w - 16) * long * 0.6).toFixed(1)} ${s.y + 14.4}`;
}
