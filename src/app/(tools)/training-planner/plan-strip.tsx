import { InkArt } from "@/components/ink/ink-art";
import { StepMark } from "@/components/ink/ink-circle";
import { PoleFlag } from "@/components/ink/ruler";
import { BREAK_CUP, FOUR_C_ART } from "@/lib/ink/drawings/options/training-planner";
import { FOUR_CS, type FourC, type TrainingPlan } from "@/lib/stores/workspace-types";
import { FOUR_C_LABEL } from "@/lib/training/parts";
import { cn } from "@/lib/utils";
import { planLine, type LineBlock } from "./plan-line";

/** Each part's own paint, wherever it stands: a module's block, a card's head. */
export const PART_SHADE: Record<FourC, string> = {
  connections: "bg-info/20",
  concepts: "bg-accent-3/20",
  practice: "bg-success/20",
  conclusions: "bg-warning/20",
};

const pct = (share: number) => `${share * 100}%`;

/** A module's four parts side by side, each as wide as its minutes and with its picture where it fits. */
export function PartsBlock({
  parts,
  className,
}: {
  parts: LineBlock["parts"];
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex overflow-hidden rounded-[5px] border-[1.5px] border-text bg-card",
        className
      )}
    >
      {parts.map((p, i) => (
        <span
          key={p.c}
          className={cn(
            "flex h-full min-w-0 basis-0 items-center justify-center overflow-hidden @container",
            i > 0 && "border-l-[1.5px] border-text",
            PART_SHADE[p.c]
          )}
          style={{ flexGrow: p.minutes }}
        >
          {/* The span hides it, not the drawing: paper shows every drawing that prints. */}
          <span className="hidden shrink-0 @[1.9rem]:block">
            <InkArt drawing={FOUR_C_ART[p.c]} still rich prints className="h-7 w-7" />
          </span>
        </span>
      ))}
    </span>
  );
}

/** What the four paints and pictures are, once for the strip or for all the bars. */
export function PartsKey() {
  return (
    <div aria-hidden="true" className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-sub">
      {FOUR_CS.map((c) => (
        <span key={c} className="flex items-center gap-1.5">
          <span className={cn("rounded-[5px] border-[1.5px] border-text p-0.5", PART_SHADE[c])}>
            <InkArt drawing={FOUR_C_ART[c]} still rich prints className="h-6 w-6" />
          </span>
          {FOUR_C_LABEL[c]}
        </span>
      ))}
    </div>
  );
}

/**
 * The whole plan on one ruled line: a block per module, as wide as its minutes and with its
 * number over it, a cup where there is a break, the clock's hours under it and a flag where
 * the time you have ends. Decorative: the list under it says all of it.
 */
export function PlanStrip({ plan, className }: { plan: TrainingPlan; className?: string }) {
  const line = planLine(plan);
  if (!line) return null;
  const number = new Map(plan.modules.map((m, i) => [m.id, i + 1]));
  const limit = line.limit !== null && (
    <span
      className={cn(
        "absolute bottom-0 -translate-x-1/2 border-l-[2.5px] border-text",
        line.over ? "-top-10" : "-top-4"
      )}
      style={{ left: pct(line.limit) }}
      data-limit=""
    >
      <PoleFlag
        color={line.over ? "var(--danger)" : undefined}
        className="absolute -left-[4.5px] -top-1.5"
      />
    </span>
  );
  return (
    // Past the time you have the flag stands among the blocks, so it goes over their numbers.
    <div
      aria-hidden="true"
      className={cn("relative", line.over ? "pt-12" : "pt-8", className)}
      data-plan-strip=""
    >
      <div className="relative h-14">
        {/* Among the blocks it stands behind them, or its pole runs through a number or a picture. */}
        {line.over && limit}
        {line.blocks.map((b) => (
          <span
            key={b.id}
            className="absolute inset-y-0 flex justify-center @container"
            style={{ left: pct(b.at), width: pct(b.share) }}
            data-block={number.get(b.id)}
          >
            <span className="absolute -top-8 hidden @[1.6rem]:block">
              <StepMark state="now" seed={number.get(b.id)} decorative className="h-7 w-7">
                {number.get(b.id)}
              </StepMark>
            </span>
            <PartsBlock parts={b.parts} className="h-full w-full" />
          </span>
        ))}
        {line.breaks.map((b) => (
          <span
            key={b.after}
            className="absolute inset-y-0 flex items-end justify-center @container"
            style={{ left: pct(b.at), width: pct(b.share) }}
            data-break=""
          >
            <span className="hidden shrink-0 @[1.4rem]:block">
              <InkArt drawing={BREAK_CUP} still rich prints className="h-7 w-7" />
            </span>
          </span>
        ))}
        {!line.over && limit}
      </div>
      <div
        className={cn(
          "relative border-t-2 border-text",
          line.marks.some((m) => m.label) ? "h-7" : "h-2"
        )}
      >
        {line.over && line.limit !== null && (
          // From the flag's foot on, the line is the time you don't have.
          <span
            className="absolute -top-[5px] right-0 h-2 border-b-[5px] border-l-[2.5px] border-danger border-l-text"
            style={{ left: pct(line.limit) }}
            data-over=""
          />
        )}
        {line.marks.map((m) => (
          <span
            key={m.at}
            className={cn("absolute top-0 border-l-[1.5px] border-text", m.label ? "h-2" : "h-1")}
            style={{ left: pct(m.at) }}
          />
        ))}
        {line.marks.map(
          (m) =>
            m.label && (
              <span
                key={m.at}
                className={cn(
                  "absolute top-2.5 text-xs leading-4 tabular-nums text-sub",
                  m.at > 0.95 ? "-translate-x-full" : m.at > 0 && "-translate-x-1/2"
                )}
                style={{ left: pct(m.at) }}
              >
                {m.label}
              </span>
            )
        )}
      </div>
    </div>
  );
}

/** The plan in one thin line, for a list of plans: its modules and the gaps between them. */
export function PlanLineSmall({ plan }: { plan: TrainingPlan }) {
  const line = planLine({ ...plan, minutes: undefined, startTime: undefined });
  if (!line) return null;
  return (
    <span aria-hidden="true" className="relative mt-1.5 block h-3" data-plan-line="">
      <span className="absolute inset-x-0 top-1/2 border-t border-text" />
      {line.blocks.map((b) => (
        <span
          key={b.id}
          className="absolute inset-y-0 flex overflow-hidden rounded-[3px] border border-text bg-card"
          style={{ left: pct(b.at), width: pct(b.share) }}
        >
          {b.parts.map((p) => (
            <span
              key={p.c}
              className={cn("h-full basis-0", PART_SHADE[p.c])}
              style={{ flexGrow: p.minutes }}
            />
          ))}
        </span>
      ))}
    </span>
  );
}
