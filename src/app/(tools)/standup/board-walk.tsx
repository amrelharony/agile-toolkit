"use client";

import { useEffect, useRef, useState } from "react";
import Link from "@/components/motion/transition-link";
import {
  CheckCircle2,
  Hand,
  ListOrdered,
  Mic,
  Pause,
  Play,
  Shuffle,
  SkipForward,
  Square,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { notePaper } from "@/components/boards/board-art";
import { Barrier } from "@/components/ink/barrier";
import { StepMark, type StepState } from "@/components/ink/ink-circle";
import { MiniDial } from "@/components/ink/mini-dial";
import { AmrBeside } from "@/components/shared/amr-still";
import { SectionCard } from "@/components/shared/section-card";
import { SprintPicker } from "@/components/sprints/sprint-picker";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { useVisibilityTick } from "@/lib/hooks/use-visibility-tick";
import { AMR_THAT_IS_A_WRAP } from "@/lib/mascot/pictures/that-is-a-wrap";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { sprintHref, useSelectedSprint } from "@/lib/sprints/use-selected-sprint";
import { entryFor, previousEntry } from "@/lib/standup/entries";
import { useDockTimer } from "@/lib/timer/dock-timer";
import type { StandupEntry, Story, StoryStatus } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { EXAMPLE_SPRINT_NAME } from "./example";
import { byFocusKey, focusSoon } from "./focus";
import { LaneRule, MemberBadge, PartMark } from "./marks";
import { personKey, shortDay } from "./model";
import { AwayButton, AwayList, TeamLink, focusAfterAway, focusAfterBack } from "./people";
import {
  autoTurnSeconds,
  dockIsStandup,
  dropSpeaker,
  nextSpeaker,
  pauseTurn,
  publishTurn,
  resumeTurn,
  skipSpeaker,
  startWalk,
  stopOrphanedTurn,
  takeTurn,
  turnClock,
  turnRemaining,
  turnShare,
  turnState,
  useStandupWalk,
  withDockState,
  type TurnState,
  type Walk,
} from "./walk";

const NO_STORIES: Story[] = [];

/** The board's columns as a person walks it; a backlog story in the sprint reads as to do. */
const COLUMNS: { label: string; statuses: readonly StoryStatus[] }[] = [
  { label: "To do", statuses: ["backlog", "todo"] },
  { label: "In progress", statuses: ["in_progress"] },
  { label: "Review", statuses: ["review"] },
  { label: "Done", statuses: ["done"] },
];

/** Fixed turn lengths besides "Auto" (the Daily Scrum shared out). */
const TURN_OPTIONS = [60, 90, 120, 180] as const;

/** The Daily Scrum's timebox, in minutes. */
const DAILY_MINUTES = 15;

/**
 * Where focus goes after a move removes the pressed control (Start gives
 * way to Next speaker, the last Next speaker to End standup, End to Start).
 */
const focusWalkControl = () => focusSoon(byFocusKey("walk:next", "walk:end", "walk:start"));

/** One person's stories on the sprint the walk is over. */
interface PersonBoard {
  stories: Story[];
  sprintName: string;
  /** The sprint board, to move the cards after the standup. */
  href?: string;
}

const CHIP: Record<TurnState, { label: string; className: string }> = {
  speaking: { label: "Speaking", className: "border-accent/40 bg-accent/10 text-accent" },
  spoke: { label: "Spoke", className: "border-success/30 bg-success/10 text-success" },
  skipped: { label: "Skipped, not yet", className: "border-warning/30 bg-warning/10 text-warning" },
  // Beside "Update posted", a bare "Not yet" read as not posted yet.
  waiting: { label: "Yet to speak", className: "border-border bg-card text-sub" },
};

/** Where each person's turn is on the trail down the speaking order. */
const STEP: Record<TurnState, StepState> = {
  speaking: "now",
  spoke: "done",
  skipped: "next",
  waiting: "next",
};

/** One story on the speaker's board: ticked once it's done, a barrier where it's blocked. */
function StorySlip({ story }: { story: Story }) {
  const done = story.status === "done";
  const blocked = Boolean(story.blocked) && !done;
  return (
    <li
      className={cn(
        "ink-note flow-root min-w-0 break-words px-2 py-1.5 text-xs text-text",
        blocked && "border-l-[5px] border-l-danger"
      )}
      style={notePaper(done ? "success" : undefined)}
    >
      {/* The title runs on under its mark: beside one, a narrow lane broke "acceptance" in two. */}
      {done && (
        <span className="float-left mr-1">
          <PartMark part="done" />
        </span>
      )}
      {blocked && (
        <span className="float-left -mt-0.5 mr-1.5 hidden @xl:block">
          <Barrier level={3} className="h-6 w-6" />
        </span>
      )}
      {story.title}
      {typeof story.points === "number" && (
        <span className="whitespace-nowrap font-data text-sub"> · {story.points} pt</span>
      )}
      {blocked && <span className="whitespace-nowrap text-danger"> · blocked</span>}
    </li>
  );
}

function PersonBoardView({ name, board }: { name: string; board: PersonBoard | null }) {
  if (!board) {
    return (
      <p className="text-sm text-sub">
        No sprint to walk yet.{" "}
        <Link href="/sprint-planning" className="text-accent underline-offset-2 hover:underline">
          Plan a sprint
        </Link>{" "}
        and give its stories owners, and each person&apos;s cards show here.
      </p>
    );
  }
  const boardLink = board.href && (
    <Link href={board.href} className="text-accent underline-offset-2 hover:underline">
      Open the sprint board
    </Link>
  );
  if (board.stories.length === 0) {
    return (
      <p className="text-sm text-sub">
        No stories on {board.sprintName} have {name} as owner. {boardLink}
      </p>
    );
  }
  const blocked = board.stories.filter((s) => s.blocked && s.status !== "done").length;
  return (
    <div className="@container space-y-2">
      <p className="text-xs text-sub">
        {name}&apos;s stories on {board.sprintName}
        {blocked > 0 && <span className="text-danger">, {blocked} blocked</span>}
      </p>
      {/* One sheet, ruled into the board's four lanes. */}
      <div className="ink-box grid grid-cols-2 @md:grid-cols-4">
        {COLUMNS.map((col, i) => {
          const list = board.stories.filter((s) => col.statuses.includes(s.status));
          return (
            <section
              key={col.label}
              aria-label={`${col.label}: ${list.length}`}
              className="min-w-0 border-border p-2 pb-3 [&:nth-child(even)]:border-l [&:nth-child(n+3)]:border-t @md:[&:nth-child(3)]:border-l @md:[&:nth-child(n+3)]:border-t-0"
            >
              <div className="relative mb-2.5 flex items-center justify-between gap-1 pb-1.5 text-xs font-medium text-sub">
                {col.label}
                <span className="font-data">{list.length}</span>
                <LaneRule seed={i} />
              </div>
              {list.length > 0 ? (
                <ul className="space-y-2">
                  {list.map((s) => (
                    <StorySlip key={s.id} story={s} />
                  ))}
                </ul>
              ) : (
                <span
                  className="block h-8 rounded-[3px_5px_4px_6px] border-[1.5px] border-dashed border-border"
                  aria-hidden="true"
                  data-empty-lane=""
                />
              )}
            </section>
          );
        })}
      </div>
      {boardLink && <p className="text-xs">{boardLink}</p>}
    </div>
  );
}

/**
 * Live mode: the Daily Scrum run person by person over the sprint board.
 * Each turn shows that person's stories by status (and the blocked ones)
 * and what they planned last time, with a clock for the turn that also
 * docks on other pages. Next speaker, Skip for now (they stay "not yet"),
 * give someone the floor, or mark them out of today's standup. Before the
 * walk starts, Shuffle mixes the day's order (the same on every reload) and
 * "Back to roster order" undoes it.
 */
export function BoardWalk({
  order,
  shuffled = false,
  onShuffle,
  onRosterOrder,
  away,
  entries,
  today,
  exampleStories,
  isExamplePerson,
  onTurn,
  onAway,
  onBack,
}: {
  /** Who speaks, in order (lib: speakingOrder, shuffledOrder once shuffled). */
  order: readonly string[];
  /** Today's order is the day's shuffle. */
  shuffled?: boolean;
  /** Shuffle today's order; without it, no Shuffle button. */
  onShuffle?: () => void;
  /** Back to the roster's order (undoes the shuffle). */
  onRosterOrder?: () => void;
  away: readonly string[];
  entries: readonly StandupEntry[];
  today: string;
  /** The example's board while the example is loaded (never saved). */
  exampleStories: readonly Story[] | null;
  isExamplePerson: (name: string) => boolean;
  /** The speaker changed (null once the walk ends). */
  onTurn: (name: string | null) => void;
  onAway: (name: string) => void;
  onBack: (name: string) => void;
}) {
  const { sprints, selected, select } = useSelectedSprint();
  const stories = useWorkspaceStore((s) => s.stories ?? NO_STORIES);
  const stored = useStandupWalk((s) => s.walk);
  const setWalk = useStandupWalk((s) => s.setWalk);
  const walk = stored && stored.date === today ? stored : null;
  const announce = useAnnounce();

  // Picked before the walk starts; from then on the walk holds it, so it
  // survives leaving the page (a walk with no choice keeps its own length).
  const [pickedTurn, setPickedTurn] = useState<number | "auto">("auto");
  const turnChoice = walk ? (walk.turnChoice ?? walk.turnSeconds) : pickedTurn;
  const autoSeconds = autoTurnSeconds(order.length);
  const turnSeconds = turnChoice === "auto" ? autoSeconds : turnChoice;
  const overTimebox = turnSeconds * order.length > DAILY_MINUTES * 60;
  // Whole minutes the turns leave of the Daily Scrum, for blockers.
  const spareMinutes = Math.floor((DAILY_MINUTES * 60 - turnSeconds * order.length) / 60);

  const [now, setNow] = useState(() => Date.now());
  const running = Boolean(walk?.current && walk.endsAt !== null);
  useVisibilityTick(running, 1000, () => setNow(Date.now()));
  const remaining = walk ? turnRemaining(walk, now) : 0;

  const onTurnRef = useRef(onTurn);
  useEffect(() => {
    onTurnRef.current = onTurn;
  });

  // Back on the page mid-walk: pick up a pause or resume made from the
  // docked timer, and let the form follow the current speaker again. With
  // no walk for today (the tab reloaded), a docked turn clock is let go.
  useEffect(() => {
    const w = useStandupWalk.getState().walk;
    stopOrphanedTurn(w, today);
    if (!w || w.date !== today) return;
    const synced = withDockState(w, useDockTimer.getState().timer);
    if (synced !== w) setWalk(synced);
    if (w.current) onTurnRef.current(w.current);
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Time's up: said once per turn, never by sound. While the turn is on
  // the docked timer, the shell's DockedTimer says it (it runs on this
  // page too), so it isn't said twice.
  const announcedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!walk?.current || walk.endsAt === null || remaining > 0) return;
    if (announcedRef.current === walk.current) return;
    announcedRef.current = walk.current;
    if (!dockIsStandup()) announce(`Time's up for ${walk.current}`, "assertive");
  }, [walk, remaining, announce]);

  const commit = (next: Walk | null, message?: string) => {
    if (personKey(next?.current) !== personKey(walk?.current)) {
      announcedRef.current = null;
      onTurn(next?.current ?? null);
    }
    setWalk(next);
    setNow(Date.now());
    publishTurn(next);
    if (message) announce(message);
  };

  // The turn length (on Auto it follows who's in today) applies from the next turn on.
  const withLength = (w: Walk): Walk => ({ ...w, turnSeconds });

  const start = () => {
    const w = startWalk(order, today, turnSeconds, Date.now(), turnChoice);
    commit(w, w.current ? `${w.current}'s turn` : undefined);
    focusWalkControl();
  };
  const next = () => {
    if (!walk) return;
    const w = nextSpeaker(withLength(walk), order, Date.now());
    commit(w, w.current ? `${w.current}'s turn` : "Everyone has had a turn");
    if (!w.current) focusWalkControl();
  };
  const skip = () => {
    if (!walk?.current) return;
    const w = skipSpeaker(withLength(walk), order, Date.now());
    commit(
      w,
      w.current === walk.current
        ? "Nobody else is waiting"
        : `Skipped ${walk.current}. ${w.current}'s turn`
    );
  };
  const give = (name: string) => {
    if (!walk) return;
    commit(takeTurn(withLength(walk), name, Date.now()), `${name}'s turn`);
    focusWalkControl();
  };
  const togglePause = () => {
    if (!walk) return;
    const t = Date.now();
    commit(running ? pauseTurn(walk, t) : resumeTurn(walk, t), running ? "Paused" : "Resumed");
  };
  const end = () => {
    commit(null, "Standup ended");
    focusWalkControl();
  };
  // Out of today's standup. The speaker leaving mid-turn hands the floor
  // on (without counting a turn for them), rather than staying "speaking"
  // while missing from the order.
  const markAway = (name: string) => {
    onAway(name);
    if (walk?.current && personKey(walk.current) === personKey(name)) {
      const w = dropSpeaker(withLength(walk), order, Date.now());
      commit(
        w,
        `${name} is out of today's standup. ${w.current ? `${w.current}'s turn` : "Everyone has had a turn"}`
      );
      focusWalkControl();
    } else {
      focusAfterAway(order, name);
    }
  };
  const markBack = (name: string) => {
    onBack(name);
    focusAfterBack(away, name);
  };

  const boardFor = (name: string): PersonBoard | null => {
    if (exampleStories && isExamplePerson(name)) {
      return {
        stories: exampleStories.filter((s) => personKey(s.owner) === personKey(name)),
        sprintName: EXAMPLE_SPRINT_NAME,
      };
    }
    if (!selected) return null;
    return {
      stories: stories.filter(
        (s) => s.sprintId === selected.id && personKey(s.owner) === personKey(name)
      ),
      sprintName: selected.name,
      href: sprintHref("/kanban", selected.id),
    };
  };
  const unowned = selected
    ? stories.filter((s) => s.sprintId === selected.id && !s.owner?.trim() && s.status !== "done")
        .length
    : 0;

  const current = walk?.current ?? null;
  const lastPlan = current ? previousEntry(entries, current, today) : undefined;
  const spokenInOrder = walk ? order.filter((n) => walk.spoken.includes(personKey(n))).length : 0;
  const clockTone = remaining <= 0 ? "text-danger" : remaining <= 15 ? "text-warning" : "text-text";
  // The dial turns when its digits do.
  const clockFill =
    remaining <= 0 ? "var(--danger)" : remaining <= 15 ? "var(--warning)" : "var(--accent)";

  return (
    <SectionCard
      title="Walk the board"
      icon={Mic}
      contentClassName="space-y-4"
      actions={
        sprints.length > 0 ? (
          <SprintPicker
            sprints={sprints}
            selectedId={selected?.id}
            onSelect={select}
            allowCreate={false}
          />
        ) : undefined
      }
    >
      {order.length === 0 ? (
        <p className="text-sm text-sub">
          Nobody to call on yet. Add your team on the{" "}
          <Link href="/team" className="text-accent underline-offset-2 hover:underline">
            Team page
          </Link>
          , or post the first update.
        </p>
      ) : !walk ? (
        <div className="space-y-3">
          <p className="text-sm text-sub">
            {overTimebox ? (
              <>
                {order.length} {order.length === 1 ? "person" : "people"} at{" "}
                <span className="font-data text-text">{turnClock(turnSeconds)}</span> each: about{" "}
                <span className="font-data text-text">
                  {Math.ceil((turnSeconds * order.length) / 60)} minutes
                </span>
                , over the {DAILY_MINUTES}-minute Daily Scrum.
              </>
            ) : (
              <>
                {order.length} {order.length === 1 ? "person" : "people"}, about{" "}
                <span className="font-data text-text">{turnClock(turnSeconds)}</span> each in a{" "}
                {DAILY_MINUTES}-minute Daily Scrum
                {spareMinutes >= 1 && (
                  <>
                    , about{" "}
                    <span className="font-data text-text">
                      {spareMinutes} {spareMinutes === 1 ? "minute" : "minutes"}
                    </span>{" "}
                    left over for blockers
                  </>
                )}
                .
              </>
            )}{" "}
            Each person talks to their own cards on the board.
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Each turn" className="w-40">
              {(props) => (
                <select
                  {...props}
                  value={String(turnChoice)}
                  onChange={(e) =>
                    setPickedTurn(e.target.value === "auto" ? "auto" : Number(e.target.value))
                  }
                  className="h-11 rounded-md border border-border bg-surface-deep px-2 text-sm text-text focus:border-accent/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent pointer-fine:md:h-9"
                >
                  <option value="auto">Auto ({turnClock(autoSeconds)})</option>
                  {TURN_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {turnClock(s)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Button type="button" onClick={start} className="gap-1" data-focus-key="walk:start">
              <Play className="h-4 w-4" aria-hidden="true" />
              Start the standup
            </Button>
          </div>
        </div>
      ) : current ? (
        <div className="space-y-3 rounded-lg border border-accent/30 bg-accent/5 p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3 max-sm:gap-2">
              <MemberBadge name={current} className="h-12 w-12 text-base max-sm:h-10 max-sm:w-10" />
              <div className="min-w-0">
                <p className="text-balance text-xs uppercase tracking-wider text-sub">
                  Speaking now · turn {Math.min(order.length, spokenInOrder + 1)} of {order.length}
                </p>
                <p className="break-words font-display text-lg text-text">{current}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <MiniDial
                left={turnShare(walk, remaining)}
                over={remaining <= 0}
                paused={!running}
                color={clockFill}
                className="h-11 w-11"
              />
              <span
                role="timer"
                aria-label={
                  remaining > 0
                    ? `${turnClock(remaining)} left`
                    : `Time's up, ${turnClock(-remaining)} over`
                }
                className={cn("font-data text-2xl tabular-nums", clockTone)}
              >
                {turnClock(remaining)}
              </span>
            </div>
          </div>
          {lastPlan && lastPlan.today.trim() && (
            <p className="break-words text-sm text-sub">
              <span className="text-text">Planned on {shortDay(lastPlan.date)}:</span>{" "}
              {lastPlan.today}
            </p>
          )}
          <PersonBoardView name={current} board={boardFor(current)} />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" onClick={next} className="gap-1" data-focus-key="walk:next">
              <SkipForward className="h-4 w-4" aria-hidden="true" />
              Next speaker
            </Button>
            <Button type="button" variant="outline" onClick={skip}>
              Skip for now
            </Button>
            <IconButton
              label={running ? "Pause the turn" : "Resume the turn"}
              icon={running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              onClick={togglePause}
            />
            <Button type="button" variant="ghost" onClick={end} className="gap-1">
              <Square className="h-4 w-4" aria-hidden="true" />
              End standup
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-success/30 bg-success/5 p-3">
          <AmrBeside picture={AMR_THAT_IS_A_WRAP}>
            <p className="text-sm text-text" role="status">
              Everyone has had a turn.
            </p>
          </AmrBeside>
          <Button type="button" variant="outline" size="sm" onClick={end} data-focus-key="walk:end">
            End standup
          </Button>
        </div>
      )}

      {selected && unowned > 0 && (
        <p className="text-xs text-sub">
          {unowned} open {unowned === 1 ? "story" : "stories"} on {selected.name}{" "}
          {unowned === 1 ? "has" : "have"} no owner yet.
        </p>
      )}

      {order.length > 1 && onShuffle && (shuffled || !walk) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {shuffled && (
            <p className="min-w-0 text-xs text-sub">
              Shuffled for today: the same order on every reload, back to the roster tomorrow.
            </p>
          )}
          {!walk &&
            (shuffled ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="ml-auto gap-1"
                data-focus-key="order:roster"
                onClick={() => {
                  onRosterOrder?.();
                  focusSoon(byFocusKey("order:shuffle"));
                }}
              >
                <ListOrdered className="h-4 w-4" aria-hidden="true" />
                Back to roster order
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="ml-auto gap-1"
                data-focus-key="order:shuffle"
                onClick={() => {
                  onShuffle();
                  focusSoon(byFocusKey("order:roster"));
                }}
              >
                <Shuffle className="h-4 w-4" aria-hidden="true" />
                Shuffle
              </Button>
            ))}
        </div>
      )}
      {order.length > 0 && (
        <ol aria-label="Speaking order" className="@container space-y-1.5">
          {order.map((name, i) => {
            const state = turnState(walk, name);
            const posted = Boolean(entryFor(entries, name, today));
            return (
              <li
                key={name}
                className={cn(
                  "relative flex min-w-0 items-center gap-x-2 rounded-md border px-3 py-1 @md:ml-10",
                  // Beside the walk's chip and buttons a narrow list, on a phone or next
                  // to the form, has room for two letters of a name: there the name has
                  // the first line.
                  walk &&
                    "flex-wrap gap-x-1.5 px-2 pt-2 @md:flex-nowrap @md:gap-x-2 @md:px-3 @md:pt-1",
                  state === "speaking" ? "border-accent/40 bg-accent/10" : "border-border bg-card"
                )}
              >
                {/* The trail of turns runs down outside the rows where the list has room for it. */}
                <span className="flex shrink-0 @md:absolute @md:-left-10 @md:top-1/2 @md:-translate-y-1/2">
                  <StepMark state={walk ? STEP[state] : "next"} seed={i} decorative>
                    {i + 1}
                  </StepMark>
                </span>
                {i < order.length - 1 && (
                  <span
                    className={cn(
                      "absolute -bottom-[calc(50%-0.625rem)] -left-[1.6875rem] top-[calc(50%+1rem)] hidden border-l-2 @md:block",
                      state === "spoke" ? "border-text" : "border-dotted border-sub"
                    )}
                    aria-hidden="true"
                  />
                )}
                <MemberBadge name={name} />
                <span
                  className={cn(
                    "min-w-0 flex-1 text-sm text-text [overflow-wrap:anywhere]",
                    walk && "basis-[calc(100%-4.5rem)] @md:basis-0"
                  )}
                >
                  {name}
                </span>
                {posted && (
                  <span
                    className={cn(
                      "inline-flex shrink-0 items-center gap-1 text-xs text-success",
                      walk && "max-sm:w-7 max-sm:justify-center"
                    )}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="max-sm:sr-only">Update posted</span>
                  </span>
                )}
                {walk && (
                  <span
                    className={cn(
                      "shrink-0 rounded-full border px-2 py-0.5 text-xs",
                      // Under the name, with the buttons at the far end.
                      "mr-auto @md:mr-0",
                      !posted && "ml-[2.125rem] @md:ml-0",
                      CHIP[state].className
                    )}
                  >
                    {CHIP[state].label}
                  </span>
                )}
                {walk && state !== "speaking" && (
                  <IconButton
                    label={`Give ${name} the floor`}
                    icon={<Hand className="h-4 w-4" />}
                    className="text-sub hover:text-text"
                    onClick={() => give(name)}
                  />
                )}
                <AwayButton name={name} onAway={markAway} />
              </li>
            );
          })}
        </ol>
      )}
      <AwayList away={away} onBack={markBack} />
      {/* The empty card links to the Team page already. */}
      {order.length > 0 && <TeamLink />}
    </SectionCard>
  );
}
