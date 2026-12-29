import { useMemo } from "react";
import { ChosenTick } from "@/components/ink/choice-picture";
import { draftBox, nib } from "@/lib/ink/draft";
import type { InkTone } from "@/lib/ink/types";
import type { Story } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { STATE_LABEL } from "./markdown";
import { isUnsized, readinessState, type ReadinessState, type RefinementSession } from "./session";
import type { Criterion } from "./store";

/** More stories than this are too many to look at one by one: they lie in a meter. */
export const CARDS_MAX = 20;

const ORDER: readonly ReadinessState[] = [
  "ready",
  "needs-points",
  "partial",
  "not-ready",
  "unchecked",
];

const PAINT: Partial<Record<ReadinessState, InkTone>> = {
  ready: "success",
  "needs-points": "info",
  partial: "warning",
  "not-ready": "danger",
};

const FILL: Record<ReadinessState, string> = {
  ready: "bg-accent-green",
  "needs-points": "bg-info",
  partial: "bg-warning",
  "not-ready": "bg-danger",
  unchecked: "bg-card",
};

const CARD = draftBox(2, 2, 26, 34, { seed: 4, r: 3 });
const CARD_LINE = nib(CARD, 1.8, 3);
/** Begun, not finished: its corner is turned down. */
const TURNED = "M4.6 2L25.4 2Q28 2 28 4.6L28 26.4L18.8 36L4.4 36Q2 36 2 33.4L2 4.6Q2 2 4.6 2Z";
const TURNED_LINE = nib(TURNED, 1.8, 3);
const CORNER = "M28 26.4L20.4 27.4Q18.8 27.8 18.8 29.4L18.8 36Z";
const CORNER_LINE = nib(CORNER, 1.6, 6);

function StoryCard({ state, story }: { state: ReadinessState; story: Story }) {
  const begun = state === "partial" || state === "not-ready";
  const points = isUnsized(story) ? "?" : String(story.points);
  return (
    <span className="relative inline-block h-[38px] w-[30px]" data-story-card={state}>
      <svg viewBox="0 0 30 38" className="h-full w-full overflow-visible" focusable="false">
        <path className="ink-paint ink-fill-paper" d={begun ? TURNED : CARD} />
        {PAINT[state] && (
          <path
            className={cn("ink-paint", `ink-fill-${PAINT[state]}`)}
            d={begun ? TURNED : CARD}
            style={PALE}
          />
        )}
        <path className="ink-fill-ink" d={begun ? TURNED_LINE : CARD_LINE} />
        {begun && (
          <>
            <path className="ink-paint ink-fill-paper" d={CORNER} />
            <path className="ink-fill-ink" d={CORNER_LINE} />
          </>
        )}
        {/* A long number of points doesn't fit a card this small: the lists have it. */}
        {points.length <= 3 && (
          <text x={15} y={20} textAnchor="middle" className="ink-word">
            {points}
          </text>
        )}
      </svg>
      {state === "ready" && <ChosenTick className="absolute -bottom-1.5 -right-1.5 h-4 w-4" />}
    </span>
  );
}

const PALE = { opacity: 0.42 };

/** The backlog's stories, sorted by how far each is from ready. */
export function byReadiness(
  session: Pick<RefinementSession, "ready" | "toRefine">,
  criteria: readonly Criterion[]
): { state: ReadinessState; stories: Story[] }[] {
  const all = [...session.ready, ...session.toRefine].map((story) => ({
    story,
    state: readinessState(story, criteria),
  }));
  return ORDER.map((state) => ({
    state,
    stories: all.filter((s) => s.state === state).map((s) => s.story),
  })).filter((g) => g.stories.length > 0);
}

/**
 * The backlog laid out as its story cards, the ready ones ticked. Decorative:
 * the line above counts them, and the lists below name each one.
 */
export function ReadinessCards({
  session,
  criteria,
  className,
}: {
  session: RefinementSession;
  criteria: readonly Criterion[];
  className?: string;
}) {
  const groups = useMemo(() => byReadiness(session, criteria), [session, criteria]);
  if (session.total === 0) return null;
  const many = session.total > CARDS_MAX;
  return (
    <div className={className} aria-hidden="true" data-readiness={many ? "meter" : "cards"}>
      {many && (
        <div className="meter mb-2 max-w-xl">
          {groups.map((g) => (
            <div
              key={g.state}
              className={cn("meter-fill", FILL[g.state])}
              style={{ width: `${(g.stories.length / session.total) * 100}%` }}
            />
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-x-6 gap-y-3">
        {groups.map((g) => (
          <div key={g.state} className={cn(many && "flex items-center gap-1.5")}>
            {many ? (
              <span className={cn("h-3 w-3 rounded-sm border border-text/70", FILL[g.state])} />
            ) : (
              <div className="flex flex-wrap gap-2">
                {g.stories.map((s) => (
                  <StoryCard key={s.id} state={g.state} story={s} />
                ))}
              </div>
            )}
            <p className={cn("text-xs text-sub", !many && "mt-1.5")}>
              <span className="font-data font-semibold text-text">{g.stories.length}</span>{" "}
              {STATE_LABEL[g.state]}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
