"use client";

/**
 * The session with several teams, under the refinement session: each team's
 * stories (how many are ready, how many unsized), the stories that need more
 * than one team with a Send to for the Dependency Map, the stories not
 * decided yet, the questions, Ask Amr for likely teams, a link to Team
 * Mixer and End session. Loaded with next/dynamic while a session is open,
 * so the AI kit, the Send to menu and the team map's reader come with it.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "@/components/motion/transition-link";
import { ArrowRight, Shuffle, Square, Users } from "lucide-react";
import { AiButton, AiSuggestions } from "@/components/ai";
import { SendToMenu } from "@/components/handoff/send-to-menu";
import { SectionCard } from "@/components/shared/section-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  refinementSuggestTeamsTask,
  suggestTeamsInput,
  teamSuggestions,
  type SuggestTeamsOutput,
  type TeamSuggestion,
} from "@/lib/ai/tasks/refinement.lite";
import type { AiSource } from "@/lib/ai/task-types";
import { useToolAi } from "@/lib/ai/use-tool-ai";
import { DEPENDENCY_MAP_ID } from "@/lib/handoffs/targets/dependency";
import { readOrgTeams } from "@/lib/org/teams";
import {
  DEPENDENCY_ROUTE,
  MULTI_TEAM_CREDIT,
  dayLabel,
  dependencyItem,
  dependencyNodeIds,
  dependencyProblem,
  liveDependencyLinks,
  multiTeamSummary,
  noRoomForPicks,
  pickFor,
  teamLineText,
  teamsNeeded,
} from "@/lib/refinement/multi-team";
import { REFINEMENT_TEAMS_AI_SENDS } from "@/lib/site/org-disclosure";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { HandoffLink, MultiTeamRefinement, Story } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { isExampleId } from "@/lib/utils/example-id";
import { TeamMap } from "./team-map";
import { PICK_REFUSED, type AcceptedSuggestions } from "./use-multi-team";

/** The answer shown, with the session and refs it was asked for. */
interface Answer {
  items: TeamSuggestion[];
  source: AiSource;
  sessionId: string;
}

export function MultiTeamSummaryCard({
  session,
  example,
  stories,
  focus,
  onFocused,
  onAccept,
  getLinks,
  onLinksChange,
  canLink,
  onEnd,
  onOpenStory,
}: {
  session: MultiTeamRefinement;
  /** The example's session: nothing is sent, and no AI reads it. */
  example: boolean;
  /** The session's stories still to refine, in the walk's order (to refine, then ready). */
  stories: readonly Story[];
  /** A `?session=` link points here: focus the heading once. */
  focus: boolean;
  onFocused: () => void;
  /**
   * Set suggested teams (with Undo); returns the stories it set (one with a
   * team already isn't) and why it left others out when the session is full.
   */
  onAccept: (items: readonly TeamSuggestion[], source: AiSource) => AcceptedSuggestions;
  getLinks: (storyId: string) => readonly HandoffLink[] | undefined;
  /** False when the link couldn't be written (lib/handoffs/send takes the send back). */
  onLinksChange: (
    storyId: string,
    update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]
  ) => unknown;
  canLink: (storyId: string) => boolean;
  onEnd: () => void;
  /** Open a story in the walk. */
  onOpenStory: (storyId: string) => void;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!focus) return;
    headingRef.current?.scrollIntoView?.({ block: "start" });
    headingRef.current?.focus();
    onFocused();
  }, [focus, onFocused]);

  const summary = useMemo(() => multiTeamSummary(session, stories), [session, stories]);
  const byId = useMemo(() => new Map(stories.map((s) => [s.id, s])), [stories]);
  const titleOf = useCallback((id: string) => byId.get(id)?.title, [byId]);

  // Sent stays sent only while the dependency is still on the map.
  const maps = useWorkspaceStore((s) => s.dependencyMaps);
  const nodeIds = useMemo(
    () => dependencyNodeIds((maps ?? []).find((d) => d.id === DEPENDENCY_MAP_ID)),
    [maps]
  );
  // The team map without its example rows (Team Types' example teams): they
  // are never sent, and one sharing a name mustn't rename the team's own.
  const orgRaw = useWorkspaceStore((s) => s.orgTeams);
  const orgTeams = useMemo(
    () => readOrgTeams((orgRaw ?? []).filter((t) => !isExampleId(t?.id))),
    [orgRaw]
  );

  /* ── Ask Amr for likely teams ─────────────────────────────────────── */

  const ai = useToolAi(refinementSuggestTeamsTask);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [status, setStatus] = useState("");
  const askRef = useRef<HTMLDivElement>(null);
  const asked = useRef<{ refs: Record<string, string>; sessionId: string } | null>(null);
  const undecided = useMemo(
    () => summary.undecided.flatMap((id) => byId.get(id) ?? []),
    [summary, byId]
  );
  const buildInput = () => {
    const { input, refs } = suggestTeamsInput(session.teams, orgTeams, undecided);
    asked.current = { refs, sessionId: session.id };
    return input;
  };
  const show = (data: SuggestTeamsOutput, source: AiSource) => {
    const a = asked.current;
    if (!a) return;
    const items = teamSuggestions(data, a.refs, session.teams);
    setStatus(
      items.length > 0
        ? ""
        : source === "fallback"
          ? "No team shares a word with these stories. Pick their likely teams in each story."
          : "Amr couldn't place these stories. Pick their likely teams in each story."
    );
    setAnswer(items.length > 0 ? { items, source, sessionId: a.sessionId } : null);
  };
  // The example has no AI: its words stay on this page.
  const suggestWithoutAi = () => {
    try {
      show(refinementSuggestTeamsTask.fallback(buildInput()), "fallback");
    } catch {
      setStatus("Every story has a likely team.");
    }
  };
  const shown = answer && answer.sessionId === session.id ? answer : null;
  /** Set the items' teams; the indexes of those it didn't set (a team picked meanwhile). */
  const accept = (items: readonly TeamSuggestion[]): number[] => {
    if (!shown) return items.map((_, i) => i);
    const { applied, refused } = onAccept(items, shown.source);
    const set = new Set(applied);
    const kept = items.flatMap((s, i) => (set.has(s.storyId) ? [] : [i]));
    setStatus(
      kept.length === 0
        ? ""
        : // A full session (or one too big to save) says so; otherwise the rest got a team meanwhile.
          (refused ??
            (kept.length === 1
              ? `${titleOf(items[kept[0]].storyId) ?? "That story"} has a likely team already.`
              : `${kept.length} of these stories have likely teams already.`))
    );
    return kept;
  };
  // Why Ask Amr is off: nothing left to decide, or no story left to decide
  // can take a pick (the session is full), as the Team row would say. The
  // example's plain button has no reason of its own (its status says it).
  const askOff = example
    ? null
    : undecided.length === 0
      ? "Every story has a likely team."
      : noRoomForPicks(session, summary.undecided)
        ? PICK_REFUSED.full
        : null;
  // The button shows its own reason: the status never repeats it.
  const statusText = status === askOff ? "" : status;
  const askFocus = () => askRef.current?.querySelector("button") ?? null;

  /* ── Page ─────────────────────────────────────────────────────────── */

  const multi = summary.multiTeam;
  return (
    <SectionCard
      title={
        <span
          ref={headingRef}
          tabIndex={-1}
          className="focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Refining with several teams
        </span>
      }
      icon={Users}
      titleSuffix={example ? <Badge variant="outline">Example</Badge> : undefined}
      contentClassName="space-y-4"
    >
      <p className="break-words text-sm text-text">
        <span className="font-medium">{session.title}</span>
        <span className="text-sub"> · {dayLabel(session.date)}</span>
      </p>

      <div className="@container">
        <TeamMap session={session} summary={summary} titleOf={titleOf} />
        <ul aria-label="Stories by likely team" className="space-y-1 text-sm text-text">
          {summary.byTeam.map((line) => (
            <li key={line.team} className="break-words">
              {teamLineText(line)}
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-medium text-text">Needs more than one team: {multi.length}</h3>
        {multi.length > 0 && (
          <ul aria-label="Stories that need more than one team" className="divide-y divide-border">
            {multi.map((id, i) => {
              const story = byId.get(id);
              if (!story) return null;
              const pick = pickFor(session, id);
              const reason = dependencyProblem(story, pick);
              // An example's rows share one reason: it shows on the first only.
              const quiet = example && i > 0;
              return (
                <li key={id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                  <button
                    type="button"
                    className="min-w-0 flex-1 basis-40 break-words text-left text-sm text-text underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent pointer-coarse:min-h-11"
                    aria-label={`Open ${story.title}`}
                    onClick={() => onOpenStory(id)}
                  >
                    {story.title}
                  </button>
                  <span className="min-w-0 break-words text-xs text-sub">
                    {teamsNeeded(pick).join(", ")}
                  </span>
                  <span className="flex min-w-0 flex-wrap items-center gap-2">
                    <SendToMenu
                      routes={[DEPENDENCY_ROUTE]}
                      item={dependencyItem(session, story, pick)}
                      sentTo={liveDependencyLinks(pick?.sentTo, nodeIds)}
                      getLinks={() => getLinks(id)}
                      onLinksChange={(update) => onLinksChange(id, update)}
                      canLink={() => canLink(id)}
                      disabled={quiet}
                      disabledReason={quiet ? null : reason}
                    />
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <p className="text-sm text-text">Not decided: {summary.undecided.length}</p>

      {summary.questions.length > 0 && (
        <div className="space-y-1">
          <h3 className="text-sm font-medium text-text">Questions for other teams</h3>
          <ul className="space-y-1 text-sm text-text">
            {summary.questions.map((q) => (
              <li key={q.storyId} className="break-words">
                <span className="font-medium">{titleOf(q.storyId)}</span>
                {q.for ? ` (for ${q.for})` : ""}: {q.question}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div ref={askRef} className="space-y-2">
        {example ? (
          <Button type="button" size="sm" variant="outline" onClick={suggestWithoutAi}>
            Suggest without AI
          </Button>
        ) : (
          <AiButton
            task={refinementSuggestTeamsTask}
            input={buildInput}
            label="Ask Amr for likely teams"
            fallbackLabel="Suggest without AI"
            disabledReason={askOff}
            onResult={(data, meta) => show(data, meta.source)}
          />
        )}
        {/* Said only while the button sends to the AI service (or may, while that is still being worked out). */}
        {!example && (ai.available || ai.reason === "loading") && (
          <p className="text-xs text-sub">{REFINEMENT_TEAMS_AI_SENDS}</p>
        )}
        <p
          role="status"
          aria-live="polite"
          className={cn("text-xs text-sub", !statusText && "sr-only")}
        >
          {statusText}
        </p>
        {shown && (
          <AiSuggestions
            items={shown.items}
            source={shown.source}
            title="Likely teams"
            acceptLabel="Set"
            itemKey={(s) => s.storyId}
            render={(s) => ({
              title: `${titleOf(s.storyId) ?? "A story"}: ${s.team}`,
              detail:
                [s.also.length > 0 ? `Also needs ${s.also.join(", ")}` : "", s.why ?? ""]
                  .filter(Boolean)
                  .join(" · ") || undefined,
            })}
            onAccept={(s) => accept([s]).length === 0}
            onAcceptAll={(items) => accept(items)}
            onDismiss={() => setAnswer(null)}
            returnFocus={askFocus}
          />
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-3">
        <Link
          href="/team-mixer"
          className="inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-accent underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent pointer-coarse:min-h-11"
        >
          <Shuffle className="h-4 w-4" aria-hidden="true" />
          Mix people across teams
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
        {!example && (
          <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={onEnd}>
            <Square aria-hidden="true" />
            End session
          </Button>
        )}
      </div>
      <p className="text-xs text-sub">
        <a
          href={MULTI_TEAM_CREDIT.url}
          target="_blank"
          rel="noopener noreferrer"
          className="underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent pointer-coarse:inline-block pointer-coarse:py-3"
        >
          {MULTI_TEAM_CREDIT.text}
        </a>
      </p>
    </SectionCard>
  );
}
