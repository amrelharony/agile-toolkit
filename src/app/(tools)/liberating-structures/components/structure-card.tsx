"use client";

import dynamic from "next/dynamic";
import Link from "@/components/motion/transition-link";
import { ClipboardList, Clock, Heart, Play, Timer, Users } from "lucide-react";
import { SectionCreditLine } from "@/components/sectioned/section-credit";
import { InkArt } from "@/components/ink/ink-art";
import { part } from "@/components/shared/page-part";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { RefFor } from "@/hooks/use-return-focus";
import { getToolById } from "@/lib/constants/tools";
import {
  LS_FAMILY_LABEL,
  LS_LINK_LEAD,
  LS_PURPOSE_LABEL,
  lsPeopleLabel,
  stepsMinutes,
  type LsStructure,
} from "@/lib/liberating-structures/catalog";
import { STRUCTURE_ART } from "@/lib/ink/drawings/options/liberating-structures";
import type { DockedTimer } from "@/lib/timer/dock-timer";
import { cn } from "@/lib/utils";

/** The question to ask and its AI load when a card opens, never with the catalog. */
const InvitePanel = dynamic(
  part(() => import("./invite-panel").then((m) => m.InvitePanel)),
  {
    ssr: false,
    loading: () => <p className="text-xs text-sub">Loading the question to ask…</p>,
  }
);

/** Start a run's label (the guide names it). */
export const START_RUN_LABEL = "Start a run";

/** Under Start a run, for a format whose run sends lines on to other tools. */
export const START_RUN_HINT =
  "Keeps what the room says, with the question above, ready to send on.";
/** Under Start a run, for a format whose run sends nothing on. */
export const START_RUN_HINT_KEEPS = "Keeps what the room says, with the question above.";

/**
 * The formats whose runs send nothing on (Sparring: the feedback stays in
 * the run). The capture formats know it from their routes, but they load
 * with a run, never with the cards: a test keeps this list in step.
 */
export const RUN_SENDS_NOTHING: ReadonlySet<string> = new Set(["ws-sparring"]);

/**
 * Cards that keep nothing yet say why, where the reason matters: Heard,
 * Seen, Respected's stories belong to the people who told them.
 */
export const NO_CAPTURE_NOTE: Readonly<Record<string, string>> = {
  "ls-heard-seen-respected": "Nothing is captured for this one: the stories stay in the room.",
};

/** The Ceremony Timer link for a structure it has an agenda for. */
export const ceremonyTimerHref = (agenda: string) =>
  `/ceremony-timer?agenda=${encodeURIComponent(agenda)}`;

/**
 * The tools a structure links to, by their registry names, each with its
 * lead-in ("Make the groups in" Team Mixer). A tool the registry doesn't
 * know, or one with no lead-in, is left out.
 */
export function structureLinks(
  s: LsStructure
): { toolId: string; lead: string; name: string; href: string }[] {
  return (s.links ?? []).flatMap((toolId) => {
    const tool = getToolById(toolId);
    const lead = LS_LINK_LEAD[toolId];
    return tool && lead ? [{ toolId, lead, name: tool.name, href: tool.path }] : [];
  });
}

const LINK_CLASS =
  "text-accent underline-offset-2 hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

/** The steps end to end, each as long as its minutes, which it says where they fit. */
function StepsBar({ minutes }: { minutes: readonly number[] }) {
  const total = minutes.reduce((sum, m) => sum + m, 0);
  if (minutes.length < 2 || total <= 0) return null;
  return (
    <div
      className="flex h-7 overflow-hidden rounded-md border-[1.75px] border-text"
      aria-hidden="true"
    >
      {minutes.map((m, i) => (
        <span
          key={i}
          style={{ width: `${(m / total) * 100}%` }}
          className={cn(
            "flex min-w-0 items-center justify-center overflow-hidden font-data text-xs font-semibold text-text",
            i > 0 && "border-l-[1.75px] border-text",
            i % 2 === 1 && "bg-accent/20"
          )}
        >
          {m / total >= (m < 10 ? 0.045 : 0.07) && m}
        </span>
      ))}
    </div>
  );
}

/**
 * One structure: its purpose, people and timing; opened, the question to
 * ask, what to bring, the room, how it runs step by step, the step timer,
 * the tools that help, and the credit.
 *
 * Its title and Start button register with the page's useReturnFocus
 * (`title:<id>`, `start:<id>`): opening it from the favourites strip, and
 * stopping its run at the top of the page, bring focus back here.
 */
export function StructureCard({
  structure: s,
  refFor,
  isFavorite,
  expanded,
  onExpand,
  onToggleFavorite,
  isRunning,
  ownRunTitle,
  otherTimer,
  onStartTimer,
  people,
  onQuestionChange,
  onStartRun,
}: {
  structure: LsStructure;
  refFor: RefFor;
  isFavorite: boolean;
  expanded: boolean;
  onExpand: () => void;
  onToggleFavorite: () => void;
  /** This structure's steps are on the step timer now. */
  isRunning: boolean;
  /** Another structure's run this page has on the dock, which Start replaces. */
  ownRunTitle: string | null;
  /** Another page's timer holding the dock, which this page never replaces. */
  otherTimer: DockedTimer | null;
  onStartTimer: () => void;
  /** The People filter's headcount, for Ask Amr; null when it isn't set. */
  people: number | null;
  /** The question the open card shows, for the page's Markdown export (null when it closes). */
  onQuestionChange?: (structureId: string, question: string | null) => void;
  /** Start a workshop run of it, carrying the question shown (a format that keeps results). */
  onStartRun?: () => void;
}) {
  const total = stepsMinutes(s);
  const links = expanded ? structureLinks(s) : [];
  const art = STRUCTURE_ART[s.id];
  return (
    <Card
      id={`ls-card-${s.id}`}
      className={cn(
        "relative bg-surface border-border transition cursor-pointer scroll-mt-10",
        expanded ? "border-accent/40" : "hover:border-accent/30"
      )}
    >
      <CardContent className="p-4 space-y-2">
        <div className="flex items-center justify-between gap-2.5">
          {art && <InkArt drawing={art} still rich className="ink-slot h-12 w-12 shrink-0" />}
          {/* The title button stretches over the card (see icebreaker). */}
          <button
            ref={refFor(`title:${s.id}`)}
            type="button"
            onClick={onExpand}
            aria-expanded={expanded}
            className="min-w-0 flex-1 text-sm font-semibold text-text text-left focus-visible:outline-none after:absolute after:inset-0 after:rounded-[inherit] after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-accent"
          >
            {s.name}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite();
            }}
            aria-label={`${isFavorite ? "Remove" : "Add"} ${s.name} ${isFavorite ? "from" : "to"} favorites`}
            aria-pressed={isFavorite}
            className="relative z-10 shrink-0 self-start p-1 -m-1 min-touch-coarse inline-flex items-center justify-center rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Heart
              aria-hidden="true"
              className={cn(
                "w-4 h-4 transition",
                isFavorite ? "fill-accent text-accent" : "text-sub hover:text-accent"
              )}
            />
          </button>
        </div>
        <div className="text-xs text-sub line-clamp-2">{s.purpose}</div>
        <div className="flex flex-wrap gap-1.5 pt-1">
          <Badge variant="outline" className="text-xs bg-bg border-border text-sub">
            <Clock className="w-3 h-3 mr-0.5" aria-hidden="true" />
            {s.timing}
          </Badge>
          <Badge variant="outline" className="text-xs bg-bg border-border text-sub">
            <Users className="w-3 h-3 mr-0.5" aria-hidden="true" />
            {lsPeopleLabel(s)}
          </Badge>
          {s.purposes.map((p) => (
            <Badge
              key={p}
              variant="outline"
              className="text-xs bg-accent/10 border-accent/30 text-accent"
            >
              {LS_PURPOSE_LABEL[p]}
            </Badge>
          ))}
          {s.family === "other" && (
            <Badge variant="outline" className="text-xs bg-bg border-border text-sub">
              {LS_FAMILY_LABEL.other}
            </Badge>
          )}
          {isRunning && (
            <Badge variant="outline" className="text-xs bg-info/10 border-info/30 text-info">
              <Timer className="w-3 h-3 mr-0.5" aria-hidden="true" />
              Running
            </Badge>
          )}
        </div>
        {expanded && (
          // Above the title's stretched hit area, so the text is selectable
          // and the buttons clickable.
          <div className="relative z-10 pt-2 border-t border-border space-y-3 cursor-auto">
            <p className="text-xs text-text leading-relaxed">{s.description}</p>

            <InvitePanel structure={s} people={people} onQuestionChange={onQuestionChange} />

            {s.materials && s.materials.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-sub">
                  What to bring
                </p>
                <ul className="list-disc space-y-0.5 pl-4 text-xs text-text">
                  {s.materials.map((m) => (
                    <li key={m} className="min-w-0 break-words">
                      {m}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {s.setup && (
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-sub">The room</p>
                <p className="text-xs text-text">{s.setup}</p>
              </div>
            )}

            {s.steps ? (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-sub">
                  Steps ({total} min)
                </p>
                <StepsBar minutes={s.steps.map((step) => step.minutes)} />
                <ol className="space-y-1 text-xs">
                  {s.steps.map((step) => (
                    <li key={step.id} className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 text-text">
                        {step.label}
                        <span className="block text-sub">{step.hint}</span>
                      </span>
                      <span className="shrink-0 font-mono text-sub">{step.minutes} min</span>
                    </li>
                  ))}
                </ol>
              </div>
            ) : (
              <p className="text-xs text-sub">
                It runs as one open session at the group&apos;s pace, so there is no step timer.
              </p>
            )}

            {s.steps && (
              <div className="space-y-1.5">
                {isRunning ? (
                  <p className="text-xs text-sub">On the step timer at the top of the page.</p>
                ) : otherTimer ? (
                  <p className="text-xs text-sub" role="status">
                    The {otherTimer.label} timer is running, so the step timer can&apos;t start.{" "}
                    <Link
                      href={otherTimer.href}
                      className="text-accent underline-offset-2 hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      Open the {otherTimer.label} timer
                    </Link>
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      ref={refFor(`start:${s.id}`)}
                      type="button"
                      size="sm"
                      className="gap-1.5"
                      onClick={onStartTimer}
                    >
                      <Play aria-hidden="true" />
                      Start step timer
                    </Button>
                    {ownRunTitle && (
                      <span className="text-xs text-sub">Replaces the {ownRunTitle} timer.</span>
                    )}
                  </div>
                )}
                {s.ceremonyTimerAgenda && (
                  <p className="text-xs text-sub">
                    <Link
                      href={ceremonyTimerHref(s.ceremonyTimerAgenda)}
                      className="text-accent underline-offset-2 hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      Open in the Ceremony Timer
                    </Link>{" "}
                    (opens its {s.name} agenda unless a meeting is already running there).
                  </p>
                )}
              </div>
            )}

            {s.capture && onStartRun ? (
              <div className="space-y-1">
                <Button
                  ref={refFor(`run:${s.id}`)}
                  type="button"
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  onClick={(e) => {
                    e.stopPropagation();
                    onStartRun();
                  }}
                >
                  <ClipboardList aria-hidden="true" />
                  {START_RUN_LABEL}
                </Button>
                <p className="text-xs text-sub">
                  {RUN_SENDS_NOTHING.has(s.id) ? START_RUN_HINT_KEEPS : START_RUN_HINT}
                </p>
              </div>
            ) : (
              NO_CAPTURE_NOTE[s.id] && <p className="text-xs text-sub">{NO_CAPTURE_NOTE[s.id]}</p>
            )}

            {links.length > 0 && (
              <ul
                className="space-y-1 text-xs text-sub"
                aria-label={`Tools that help run ${s.name}`}
              >
                {links.map((l) => (
                  <li key={l.toolId} className="min-w-0">
                    {l.lead}{" "}
                    <Link
                      href={l.href}
                      className={cn(LINK_CLASS, "inline-flex items-center min-touch-coarse")}
                    >
                      {l.name}
                    </Link>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <SectionCreditLine credit={s.credit} className="min-w-0 flex-1 basis-48" />
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFavorite();
                }}
                aria-pressed={isFavorite}
                className="gap-1.5 text-xs"
              >
                <Heart
                  aria-hidden="true"
                  className={cn("w-3.5 h-3.5", isFavorite && "fill-accent text-accent")}
                />
                {isFavorite ? "Saved" : "Save"}
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
