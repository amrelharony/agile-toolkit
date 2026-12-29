import type { FourC, TrainingModule, TrainingPlan } from "@/lib/stores/workspace-types";
import { moduleMinutes, planTotals, schedule } from "@/lib/training/model";

/** Places on the line are shares of it, 0 to 1. */
export interface LineBlock {
  id: string;
  at: number;
  share: number;
  parts: { c: FourC; minutes: number }[];
}

export interface LineMark {
  at: number;
  /** A whole hour, or the plan's start. */
  label?: string;
}

export interface PlanLine {
  blocks: LineBlock[];
  breaks: { after: string; at: number; share: number }[];
  /** Where the time you have ends; null when the plan doesn't say. */
  limit: number | null;
  over: boolean;
  marks: LineMark[];
}

/** A module's parts that have minutes. */
export const timedParts = (m: Pick<TrainingModule, "parts">) =>
  m.parts.filter((p) => p.minutes > 0).map(({ c, minutes }) => ({ c, minutes }));

const clock = (minute: number) =>
  `${String(Math.floor((minute % 1440) / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

/** How close to the start's own time an hour's may be written. */
const ROOM = 0.09;

/** Up to how long a line, the minutes from tick to tick and from one written hour to the next. */
const STEPS = [
  [300, 15, 60],
  [600, 30, 120],
  [1080, 60, 180],
  [2160, 60, 360],
  [4320, 180, 720],
] as const;

/**
 * The plan as one line of time: each module as long as its minutes, the breaks between
 * them, and the hours of the clock when it has a start. The line is as long as the plan or
 * as the time you have, whichever is more. Null while no module has any minutes.
 */
export function planLine(
  plan: Pick<TrainingPlan, "modules" | "minutes" | "startTime">
): PlanLine | null {
  const { modules, total, over } = planTotals(plan);
  if (modules <= 0) return null;
  const long = Math.max(total, plan.minutes ?? 0);
  const blocks: LineBlock[] = [];
  const breaks: PlanLine["breaks"] = [];
  let at = 0;
  plan.modules.forEach((m, i) => {
    const minutes = moduleMinutes(m);
    if (minutes > 0)
      blocks.push({ id: m.id, at: at / long, share: minutes / long, parts: timedParts(m) });
    at += minutes;
    const pause = i < plan.modules.length - 1 ? (m.breakAfter ?? 0) : 0;
    if (pause > 0) breaks.push({ after: m.id, at: at / long, share: pause / long });
    at += pause;
  });

  const first = schedule(plan)[0]?.start;
  const start = first ? Number(first.slice(0, 2)) * 60 + Number(first.slice(3)) : null;
  const [, small, hours] = STEPS.find(([upTo]) => long <= upTo) ?? [long, 720, 1440];
  const from = start ?? 0;
  const marks: LineMark[] = start === null ? [] : [{ at: 0, label: clock(start) }];
  for (let t = Math.ceil((from + 1) / small) * small; t < from + long; t += small) {
    const place = (t - from) / long;
    const named = start !== null && t % hours === 0 && place >= ROOM;
    marks.push({ at: place, ...(named ? { label: clock(t) } : {}) });
  }
  return {
    blocks,
    breaks,
    limit: plan.minutes !== undefined && plan.minutes > 0 ? plan.minutes / long : null,
    over: over !== null,
    marks,
  };
}
