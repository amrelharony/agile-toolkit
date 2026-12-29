import { useMemo } from "react";
import { Tally } from "@/components/ink/tally";
import { nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import { pickFor, teamsNeeded, type MultiTeamSummary } from "@/lib/refinement/multi-team";
import type { MultiTeamRefinement } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

/** Rows of shared stories drawn; the rest are in the list under the map. */
export const ROWS_MAX = 6;
/** Little cards in one team's box; its number says the rest. */
const CARDS_MAX = 12;

export interface SharedStory {
  id: string;
  title: string;
  /** The lane of the team that takes it. */
  home: number;
  /** The other lanes it needs, left to right. */
  needs: number[];
}

/**
 * The stories that need several teams, each in the lane of the team that takes
 * it. One no team has taken yet has no lane to lie in, so it isn't drawn.
 */
export function sharedStories(
  session: Pick<MultiTeamRefinement, "teams" | "picks">,
  storyIds: readonly string[],
  titleOf: (id: string) => string | undefined
): SharedStory[] {
  return storyIds.flatMap((id) => {
    const pick = pickFor(session, id);
    const title = titleOf(id);
    const home = pick?.team ? session.teams.indexOf(pick.team) : -1;
    if (home < 0 || title === undefined) return [];
    const needs = teamsNeeded(pick)
      .map((t) => session.teams.indexOf(t))
      .filter((lane) => lane >= 0 && lane !== home)
      .sort((a, b) => a - b);
    return needs.length > 0 ? [{ id, title, home, needs }] : [];
  });
}

const KNOT = disc(8, 8, 5.4);
const KNOT_LINE = nib(ring(8, 8, 5.4, 5.4, -2.2, 0.3), 1.8, 4);
const HEAD = nib("M2.4 2.6L8.4 8L2.6 13.6", 2.2, 5);

/** How much of a lane a story's card takes; the thread starts at its edge. */
const CARD_SHARE = 0.92;

/** The thread from a story's card to every lane on one side that it needs. */
function Thread({ story, lanes, side }: { story: SharedStory; lanes: number; side: 1 | -1 }) {
  const there = story.needs.filter((l) => (side === 1 ? l > story.home : l < story.home));
  if (there.length === 0) return null;
  const at = (lane: number) => ((lane + 0.5) / lanes) * 100;
  const start = at(story.home) + ((side * CARD_SHARE) / 2 / lanes) * 100;
  const end = at(side === 1 ? there[there.length - 1] : there[0]);
  return (
    <>
      <svg
        viewBox="0 0 100 6"
        preserveAspectRatio="none"
        className="absolute top-1/2 h-1.5 -translate-y-1/2"
        style={{ left: `${Math.min(start, end)}%`, width: `${Math.abs(end - start)}%` }}
        focusable="false"
      >
        <path
          className="ink-rule ink-tone-ink"
          d="M0 3.2C30 2 66 4.4 100 3"
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {there.map((lane) => (
        <svg
          key={lane}
          viewBox="0 0 16 16"
          className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${at(lane)}%` }}
          focusable="false"
          data-needs={lane}
        >
          <path className="ink-paint ink-fill-paper" d={KNOT} />
          <path className="ink-paint ink-fill-warning" d={KNOT} />
          <path className="ink-fill-ink" d={KNOT_LINE} />
        </svg>
      ))}
      {there.map((lane) => (
        <svg
          key={`to-${lane}`}
          viewBox="0 0 11 16"
          className="absolute top-1/2 h-4 w-[11px]"
          style={{
            left: `calc(${at(lane)}% + ${side === 1 ? -20 : 9}px)`,
            transform: `translateY(-50%)${side === 1 ? "" : " scaleX(-1)"}`,
          }}
          focusable="false"
        >
          <path className="ink-fill-ink" d={HEAD} />
        </svg>
      ))}
    </>
  );
}

/**
 * Who takes what: a lane for each team with its stories stacked in it, and a
 * thread from every shared story to the other teams it needs. Decorative: the
 * lists under it say the same, and on a phone they say it alone. Its parent is
 * the container it measures.
 */
export function TeamMap({
  session,
  summary,
  titleOf,
}: {
  session: MultiTeamRefinement;
  summary: MultiTeamSummary;
  titleOf: (id: string) => string | undefined;
}) {
  const lanes = summary.byTeam.length;
  const shared = useMemo(
    () => sharedStories(session, summary.multiTeam, titleOf),
    [session, summary, titleOf]
  );
  if (lanes === 0 || summary.byTeam.every((l) => l.storyIds.length === 0)) return null;
  const rows = shared.slice(0, ROWS_MAX);
  const more = summary.multiTeam.length - rows.length;
  const columns = { gridTemplateColumns: `repeat(${lanes}, minmax(0, 1fr))` };
  return (
    <div
      className={cn("relative mb-4 hidden pb-1", lanes <= 4 ? "@md:block" : "@2xl:block")}
      aria-hidden="true"
      data-team-map={lanes}
    >
      {rows.length > 0 && (
        <div className="absolute inset-0 grid" style={columns}>
          {summary.byTeam.map((l) => (
            <span key={l.team} className="mx-auto w-0 border-l-2 border-dashed border-rule" />
          ))}
        </div>
      )}
      <div className="relative grid" style={columns}>
        {summary.byTeam.map((l) => {
          const ready = Math.min(l.ready, CARDS_MAX);
          return (
            <div key={l.team} className="flex px-1.5 pb-1">
              <div className="ink-box flex w-full flex-col items-center gap-1 px-2 py-1.5 text-center">
                <span className="line-clamp-2 text-xs font-semibold text-text [overflow-wrap:anywhere]">
                  {l.team}
                </span>
                <span className="mt-auto flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5">
                  <span className="font-data text-sm font-semibold text-text">
                    {l.storyIds.length}
                  </span>
                  {/* The ready ones carry a tick, not only paint; both kinds fill the same rows. */}
                  <span className="inline-flex flex-wrap items-center justify-center gap-0.5">
                    <Tally
                      shape="slip"
                      count={ready}
                      tone="success"
                      className="contents"
                      itemClassName="h-5 w-5"
                    />
                    <Tally
                      shape="card"
                      count={Math.min(l.storyIds.length - l.ready, CARDS_MAX - ready)}
                      tone="paper"
                      className="contents"
                      itemClassName="h-4 w-4"
                    />
                  </span>
                </span>
              </div>
            </div>
          );
        })}
      </div>
      {rows.map((s) => (
        <div key={s.id} className="relative mt-2.5 grid" style={columns}>
          <Thread story={s} lanes={lanes} side={-1} />
          <Thread story={s} lanes={lanes} side={1} />
          <span
            className="ink-note relative mx-auto block px-2 py-1 text-xs font-medium leading-snug text-text"
            style={{ gridColumn: s.home + 1, width: `${CARD_SHARE * 100}%` }}
          >
            <span className="line-clamp-2 [overflow-wrap:anywhere]">{s.title}</span>
          </span>
        </div>
      ))}
      {rows.length > 0 && more > 0 && (
        <p className="relative mt-2 text-xs text-sub">
          <span className="bg-surface pr-1">and {more} more below</span>
        </p>
      )}
    </div>
  );
}
