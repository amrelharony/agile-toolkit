"use client";

import { useMemo } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { useBoxWidth } from "@/hooks/use-box-width";
import { textWidth } from "@/lib/charts/chart-text";
import { hasCondition, latestReading, valueText, workingObstacle } from "@/lib/improve/model";
import { draftBox, draftLine, nib } from "@/lib/ink/draft";
import { CLIMBER } from "@/lib/ink/drawings/options/improve";
import type { Improvement, KataObstacleStatus } from "@/lib/stores/workspace-types";
import { ObstaclePicture } from "./improve-art";

/*
 * The kata as the stairs it is drawn as: somebody on today's step, a stone on
 * every step ahead for what is in the way (the one being worked on first), the
 * ones already cleared behind, the flag of the next target at the top and the
 * challenge far off beyond it. Hidden from readers: the cards under it say it all.
 */

const HEIGHT = 196;
/** Room over the top step for the target's flag. */
const HEAD = 66;
/** How high the lowest step stands. */
const FLOOR = 18;
/** The highest step: a kata with little in its way is a low stair, not a wall. */
const RISE_MAX = 34;
const TREAD_MAX = 92;

const tenth = (n: number) => Math.round(n * 10) / 10;

export interface Tread {
  /** Its left edge, its width and how high its top is, from the top of the picture. */
  x: number;
  w: number;
  y: number;
  holds: "cleared" | "today" | "stone" | "target";
  /** Which obstacle stands on it. */
  id?: string;
  status?: KataObstacleStatus;
  /** Stones there is no step for, on the last step that holds one. */
  more?: number;
}

/**
 * The steps of the stairs, lowest first, for a picture this wide: a few of the
 * cleared stones, today, a step for each stone ahead, the target.
 */
export function stairsOf(
  obstacles: readonly { id: string; status: KataObstacleStatus }[],
  width: number
): Tread[] {
  const wide = width >= 520;
  const cleared = obstacles.filter((o) => o.status === "cleared");
  const ahead = [
    ...obstacles.filter((o) => o.status === "working"),
    ...obstacles.filter((o) => o.status === "open"),
  ];
  const behindMax = wide ? 3 : 1;
  const aheadMax = wide ? 5 : 3;
  const behind = cleared.slice(-behindMax);
  const shown = ahead.slice(0, aheadMax);
  const list: Omit<Tread, "x" | "w" | "y">[] = [
    ...behind.map((o, i) => ({
      holds: "cleared" as const,
      id: o.id,
      status: o.status,
      ...(i === 0 && cleared.length > behindMax ? { more: cleared.length - behindMax } : {}),
    })),
    { holds: "today" as const },
    ...shown.map((o, i) => ({
      holds: "stone" as const,
      id: o.id,
      status: o.status,
      ...(i === shown.length - 1 && ahead.length > aheadMax
        ? { more: ahead.length - aheadMax }
        : {}),
    })),
    { holds: "target" as const },
  ];
  const run = width * (wide ? 0.72 : 0.7);
  const tread = Math.min(TREAD_MAX, run / list.length);
  const rise = Math.min(RISE_MAX, (HEIGHT - HEAD - FLOOR) / Math.max(1, list.length - 1));
  // A short stair keeps its steps, and starts from a longer floor.
  const first = run - tread * (list.length - 1);
  return list.map((t, i) => ({
    ...t,
    x: tenth(i === 0 ? 0 : first + tread * (i - 1)),
    w: tenth(i === 0 ? first : tread),
    y: tenth(HEIGHT - FLOOR - rise * i),
  }));
}

/** A figure for the room there is, in 12 px type: with its unit, without it, or not at all. Never cut: that is another number. */
export function figureFor(room: number, value: number | undefined, unit?: string): string {
  const whole = [valueText({ value, unit }), valueText({ value })];
  return whole.find((t) => t && textWidth(t) <= room) ?? "";
}

/** Where something stands on a step: its middle, or near the end of a long floor. */
const standsAt = (t: Tread) => tenth(t.x + t.w - Math.min(t.w, TREAD_MAX) / 2);

const TOOL_PAINT = { fill: "var(--tool-pigment, var(--pigment-accent))", opacity: 0.45 };

export function KataStairs({ item }: { item: Improvement }) {
  const [ref, measured] = useBoxWidth<HTMLDivElement>();
  const width = measured || 640;
  const treads = useMemo(() => stairsOf(item.obstacles, width), [item.obstacles, width]);
  const outline = useMemo(() => {
    const end = tenth(treads[treads.length - 1].x + treads[treads.length - 1].w);
    const steps = treads.map((t) => `L${t.x} ${t.y}L${tenth(t.x + t.w)} ${t.y}`).join("");
    return {
      fill: `M0 ${HEIGHT}${steps}L${end} ${HEIGHT}Z`,
      line: `M0 ${treads[0].y}${steps}L${end} ${HEIGHT}`,
      end,
    };
  }, [treads]);

  const unit = item.target.unit ?? item.current.unit;
  const reached = latestReading(item)?.value ?? item.current.value;
  const now = valueText({ value: reached, unit });
  const goal = valueText(item.target);
  const aimed = hasCondition(item.target);
  const challenge = item.background.trim();
  const working = workingObstacle(item);
  const today = treads.find((t) => t.holds === "today")!;
  const last = treads[treads.length - 1];
  const size = Math.min(44, last.w - 4);

  // The challenge: a mountain behind the stairs, its top well beyond the flag.
  const peakX = tenth(outline.end + (width - outline.end) * 0.56);
  const [left, right] = [tenth(outline.end - 26), width - 2];
  const peak = `M${left} ${HEIGHT}L${tenth(peakX - 22)} 62L${tenth(peakX - 12)} 70L${peakX} 30L${tenth(
    (peakX + right) / 2
  )} 108L${right} ${HEIGHT}Z`;
  const pole = tenth(standsAt(last) - 6);
  // Short of the mountain's own flag, where the two stand close.
  const cloth = Math.min(96, peakX - 8 - pole, Math.max(34, textWidth(goal) + 18));

  // In shares of the picture, so what stands on the stairs keeps its place on a sheet of paper.
  const place = (x: number, y: number, side: number) => ({
    left: `${(x / width) * 100}%`,
    top: `${(y / HEIGHT) * 100}%`,
    width: `${(side / width) * 100}%`,
    height: `${(side / HEIGHT) * 100}%`,
  });

  return (
    <div
      className="break-inside-avoid rounded-lg border border-border bg-card p-3 @container"
      aria-hidden="true"
      data-kata-stairs={treads.length}
    >
      <div
        ref={ref}
        className="relative overflow-hidden"
        style={{ aspectRatio: `${width} / ${HEIGHT}` }}
      >
        <svg
          viewBox={`0 0 ${width} ${HEIGHT}`}
          className="absolute inset-0 h-full w-full"
          focusable="false"
        >
          {challenge ? (
            <>
              <path className="ink-paint ink-fill-accent2" d={peak} style={{ opacity: 0.35 }} />
              <path className="ink-fill-sub" d={nib(peak, 2, 4)} />
              <path
                className="ink-paint ink-fill-accent3"
                d={`M${peakX} 8L${peakX + 17} 12L${peakX} 17Z`}
              />
              <path
                className="ink-fill-sub"
                d={nib(`M${peakX} 31L${peakX} 7L${peakX + 17} 12L${peakX} 17`, 2, 5)}
              />
            </>
          ) : (
            <path
              className="ink-rule ink-tone-sub"
              d={peak}
              strokeWidth={1.5}
              strokeDasharray="3 5"
            />
          )}
          <path className="ink-paint ink-fill-paper" d={outline.fill} />
          <path className="ink-tint" d={outline.fill} style={TOOL_PAINT} />
          <path className="ink-fill-ink" d={nib(outline.line, 2.4, 3)} />
          {aimed ? (
            <>
              <path
                className="ink-paint ink-fill-paper"
                d={draftBox(pole, last.y - 54, cloth, 25, { seed: 4, r: 3 })}
              />
              <path
                className="ink-tint ink-fill-success"
                d={draftBox(pole, last.y - 54, cloth, 25, { seed: 4, r: 3 })}
                style={{ opacity: 0.4 }}
              />
              <path
                className="ink-fill-ink"
                d={nib(draftBox(pole, last.y - 54, cloth, 25, { seed: 4, r: 3 }), 1.8, 6)}
              />
            </>
          ) : (
            <path
              className="ink-rule ink-tone-sub"
              d={draftBox(pole, last.y - 54, cloth, 25, { seed: 4, r: 3 })}
              strokeWidth={1.5}
              strokeDasharray="3 4"
            />
          )}
          <path
            className="ink-fill-ink"
            d={nib(draftLine(pole, last.y, pole, last.y - 58, { seed: 5 }), 2.6, 7)}
          />
          <text className="ink-word" x={pole + 9} y={last.y - 37}>
            {figureFor(cloth - 14, item.target.value, item.target.unit)}
          </text>
          {/* Out to the left, where the stairs are lower and nothing stands. */}
          <text
            className="ink-word"
            x={standsAt(today) + 14}
            y={today.y - 48}
            textAnchor="end"
            style={{ fontSize: 14, fontWeight: 700 }}
          >
            {figureFor((standsAt(today) + 8) * (12 / 15), reached, unit)}
          </text>
          {treads.map(
            (t) =>
              t.more && (
                <text
                  key={t.id}
                  className="ink-word ink-word-sub"
                  x={standsAt(t)}
                  y={t.y + 14}
                  textAnchor="middle"
                >
                  +{t.more}
                </text>
              )
          )}
        </svg>
        {treads.map(
          (t) =>
            t.status && (
              <span
                key={t.id}
                className="absolute"
                // The drawings stand 4 units over the edge of their square.
                style={place(standsAt(t) - size / 2, t.y - size * (44 / 48), size)}
              >
                <ObstaclePicture status={t.status} prints className="h-full w-full" />
              </span>
            )
        )}
        <span className="absolute" style={place(standsAt(today) - 23, today.y - 42, 46)}>
          <InkArt drawing={CLIMBER} still rich prints className="h-full w-full" />
        </span>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-border pt-2 text-xs text-sub @[36rem]:grid-cols-4">
        <Said lead="Where we are" value={now} words={item.current.text} />
        <Said lead="In the way" words={working?.text ?? ""} />
        <Said lead="Next target" value={goal} words={item.target.text} />
        <Said lead="Challenge" words={challenge} />
      </div>
    </div>
  );
}

/** One place on the stairs in the team's own words, or a blank line while it has none. */
function Said({ lead, value, words }: { lead: string; value?: string; words: string }) {
  return (
    <div className="min-w-0">
      <p className="line-clamp-2 break-words font-semibold text-text">
        {value ? `${lead}: ${value}` : `${lead}:`}
      </p>
      {words.trim() ? (
        <p className="line-clamp-3 break-words">{words}</p>
      ) : (
        !value && <span className="mt-3 block border-b border-dashed border-sub" />
      )}
    </div>
  );
}
