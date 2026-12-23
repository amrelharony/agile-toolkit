"use client";

/**
 * The page's side of refinement with several teams: the sessions read
 * through their reader, and every write the page makes to them (start, a
 * story's pick, accepted suggestions, a dependency's links, end, delete),
 * each from the freshest stored state, with a size check and the history
 * the page logs.
 *
 * The team's sessions are workspace rows (synced for the signed-in owner);
 * the example's session sits in this tool's store beside the example
 * stories, so nothing of the example reaches the workspace, is logged or
 * sent.
 */

import { useCallback, useMemo } from "react";
import { currentDependencyMap } from "@/lib/handoffs/targets/dependency";
import { REFINEMENT_ACTIONS } from "@/lib/history/event-actions";
import {
  SESSION_TOO_BIG,
  dependencyNodeIds,
  endedSession,
  newMultiTeamSession,
  newMultiTeamSessionId,
  openSession,
  closedSessions,
  liveDependencyLinks,
  pickFor,
  readMultiTeamRefinement,
  readMultiTeamRefinements,
  reopenedSession,
  sessionFits,
  staleOpenSessions,
  withPick,
  withPickLinks,
  withPicksFrom,
  withSuggestedPicks,
  type PickChange,
  type PickRefusal,
  type StartDraft,
  type SuggestedPick,
} from "@/lib/refinement/multi-team";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  MULTI_TEAM_REFINEMENT_MAX,
  type HandoffLink,
  type MultiTeamRefinement,
  type Story,
} from "@/lib/stores/workspace-types";
import { isExampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";
import { undoable } from "@/lib/utils/undoable";
import { useRefinementStore } from "./store";

type Log = (action: string, payload?: Record<string, unknown>) => void;

const nowIso = () => new Date().toISOString();

/** The team's sessions as stored now, read against the workspace's stories. */
function readTeamSessions(): MultiTeamRefinement[] {
  const w = useWorkspaceStore.getState();
  return readMultiTeamRefinements(
    w.multiTeamRefinements,
    (w.stories ?? []).map((s) => s.id)
  );
}

/**
 * The example's session over the example's stories: only while some are
 * loaded (it goes with the last of them), read against them.
 */
function exampleSessionOf(
  raw: unknown,
  exampleStories: readonly Story[]
): MultiTeamRefinement | null {
  return raw && exampleStories.length > 0
    ? readMultiTeamRefinement(raw, new Set(exampleStories.map((x) => x.id)))
    : null;
}

/** The example's session as stored now. */
function readExampleSession(): MultiTeamRefinement | null {
  const s = useRefinementStore.getState();
  return exampleSessionOf(s.exampleSession, s.exampleStories);
}

/** The open session a story's pick belongs to: the example's for an example story. */
function readSessionFor(storyId: string): MultiTeamRefinement | null {
  return isExampleId(storyId) ? readExampleSession() : openSession(readTeamSessions());
}

/** Write a session where it lives; false (and nothing written) when it is too big to save. */
function putSession(session: MultiTeamRefinement): boolean {
  if (!sessionFits(session)) return false;
  if (isExampleId(session.id)) useRefinementStore.getState().setExampleSession(session);
  else useWorkspaceStore.getState().upsertMultiTeamRefinement(session);
  return true;
}

export const PICK_REFUSED: Record<PickRefusal, string> = {
  unknown_team: "That team isn't in this session.",
  too_many_also: `Tick ${MULTI_TEAM_REFINEMENT_MAX.also} teams at most under Also needs.`,
  full: "This session holds teams for 100 stories, its most. End it and start another.",
};

export const ALREADY_OPEN =
  "A session with several teams is already open. End it before you start another.";

/** What accepting suggestions did: the stories it set, and why it left others out. */
export interface AcceptedSuggestions {
  applied: string[];
  /**
   * The session holds no more picks, or would be too big to save; null when
   * every story left out got a likely team meanwhile.
   */
  refused: string | null;
}

export interface MultiTeam {
  /** The team's open session, if any. */
  open: MultiTeamRefinement | null;
  /** The example's session, while the example is loaded. */
  example: MultiTeamRefinement | null;
  /** The team's ended sessions, the one ended last first. */
  closed: MultiTeamRefinement[];
  /** Every session the page knows, by id (for `?session=`). */
  byId: ReadonlyMap<string, MultiTeamRefinement>;
  /** The session a story's Team row writes to, or null (no session for its kind). */
  sessionFor: (storyId: string) => MultiTeamRefinement | null;
  /** Each story's likely team, in its own session. */
  teamOf: ReadonlyMap<string, string>;
  /** Open a session for the team; its id, or why not (one is open already). */
  start: (values: StartDraft) => { id: string } | { error: string };
  setPick: (storyId: string, change: PickChange) => string | null;
  acceptSuggestions: (
    items: readonly SuggestedPick[],
    source: "ai" | "fallback"
  ) => AcceptedSuggestions;
  getLinks: (storyId: string) => readonly HandoffLink[] | undefined;
  /** False when the link couldn't be written (the send then takes its row back). */
  setLinks: (
    storyId: string,
    update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]
  ) => false | void;
  canLink: (storyId: string) => boolean;
  end: () => void;
  remove: (session: MultiTeamRefinement) => void;
}

export function useMultiTeam({
  stories,
  exampleStories,
  log,
}: {
  /** The workspace's stories. */
  stories: readonly Story[];
  exampleStories: readonly Story[];
  log: Log;
}): MultiTeam {
  const raw = useWorkspaceStore((s) => s.multiTeamRefinements);
  const exampleRaw = useRefinementStore((s) => s.exampleSession);
  const sessions = useMemo(
    () =>
      readMultiTeamRefinements(
        raw,
        stories.map((s) => s.id)
      ),
    [raw, stories]
  );
  const example = useMemo(
    () => exampleSessionOf(exampleRaw, exampleStories),
    [exampleRaw, exampleStories]
  );
  const open = openSession(sessions);
  const closed = useMemo(() => closedSessions(sessions), [sessions]);
  const byId = useMemo(
    () => new Map([...sessions, ...(example ? [example] : [])].map((s) => [s.id, s])),
    [sessions, example]
  );
  const teamOf = useMemo(() => {
    const out = new Map<string, string>();
    for (const s of [open, example]) {
      for (const p of s?.picks ?? []) if (p.team) out.set(p.storyId, p.team);
    }
    return out;
  }, [open, example]);

  const titleOf = useCallback(
    (id: string) =>
      (isExampleId(id)
        ? useRefinementStore.getState().exampleStories
        : useWorkspaceStore.getState().stories
      ).find((s) => s.id === id)?.title ?? "the story",
    []
  );

  const sessionFor = useCallback(
    (storyId: string) => (isExampleId(storyId) ? example : open),
    [example, open]
  );

  const start = (values: StartDraft): { id: string } | { error: string } => {
    if (openSession(readTeamSessions())) return { error: ALREADY_OPEN };
    const session = newMultiTeamSession({
      id: newMultiTeamSessionId(),
      teams: values.teams,
      title: values.title,
      date: todayLocalISO(),
      now: nowIso(),
    });
    useWorkspaceStore.getState().upsertMultiTeamRefinement(session);
    log(REFINEMENT_ACTIONS.SESSION_STARTED, { teams: session.teams.length });
    return { id: session.id };
  };

  const setPick = (storyId: string, change: PickChange): string | null => {
    const session = readSessionFor(storyId);
    if (!session) return "Start a session with several teams first.";
    const result = withPick(session, storyId, change, nowIso());
    if (!("session" in result)) return PICK_REFUSED[result.reason];
    if (!putSession(result.session)) return SESSION_TOO_BIG;
    const pick = pickFor(result.session, storyId);
    if (change.team && !isExampleId(storyId)) {
      log(REFINEMENT_ACTIONS.TEAM_PICKED, {
        also: pick?.also?.length ?? 0,
        question: Boolean(pick?.question),
      });
    }
    return null;
  };

  const acceptSuggestions = (
    items: readonly SuggestedPick[],
    source: "ai" | "fallback"
  ): AcceptedSuggestions => {
    const first = items[0];
    if (!first) return { applied: [], refused: null };
    const exampleItems = isExampleId(first.storyId);
    const before = exampleItems ? readExampleSession() : openSession(readTeamSessions());
    if (!before) return { applied: [], refused: null };
    const ofKind = items.filter((i) => isExampleId(i.storyId) === exampleItems);
    const { session, applied, full } = withSuggestedPicks(before, ofKind, nowIso());
    const refused = full.length > 0 ? PICK_REFUSED.full : null;
    if (applied.length === 0) return { applied: [], refused };
    if (!sessionFits(session)) return { applied: [], refused: SESSION_TOO_BIG };
    undoable({
      id: "refinement-teams-suggested",
      label:
        applied.length === 1
          ? `Set the likely team of “${titleOf(applied[0])}”`
          : `Set the likely teams of ${applied.length} stories`,
      apply: () => {
        putSession(session);
      },
      // Only those stories go back: a pick made on another story since stays.
      revert: () => {
        const now = exampleItems
          ? readExampleSession()
          : readTeamSessions().find((s) => s.id === before.id);
        if (now) putSession(withPicksFrom(now, before, applied, nowIso()));
      },
    });
    if (!exampleItems) {
      log(REFINEMENT_ACTIONS.TEAMS_SUGGESTED, { source, stories: applied.length });
    }
    return { applied, refused };
  };

  /** The team's session a sent story belongs to: the open one (sends never come from the example). */
  const linkSession = () => openSession(readTeamSessions());

  const getLinks = (storyId: string) => {
    const s = linkSession();
    return s ? pickFor(s, storyId)?.sentTo : undefined;
  };

  const canLink = (storyId: string) => {
    const s = linkSession();
    if (!s || isExampleId(storyId)) return false;
    const probe: HandoffLink = { route: "dependency", targetId: "x".repeat(64), at: nowIso() };
    return sessionFits(withPickLinks(s, storyId, (links) => [...(links ?? []), probe], nowIso()));
  };

  const setLinks = (
    storyId: string,
    update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]
  ) => {
    if (isExampleId(storyId)) return false;
    const session = linkSession();
    if (!session) return false;
    const before = pickFor(session, storyId)?.sentTo ?? [];
    const next = withPickLinks(session, storyId, update, nowIso());
    if (!putSession(next)) return false;
    // Only a link a send just made counts, and its node is on the map now:
    // the Undo of a re-send puts back the dead link it replaced, whose node is gone.
    const nodes = dependencyNodeIds(currentDependencyMap());
    for (const link of liveDependencyLinks(pickFor(next, storyId)?.sentTo, nodes)) {
      if (!before.some((l) => l.route === link.route && l.targetId === link.targetId)) {
        log(REFINEMENT_ACTIONS.DEPENDENCY_SENT, { route: link.route });
      }
    }
  };

  const end = () => {
    const session = openSession(readTeamSessions());
    if (!session) return;
    undoable({
      id: "refinement-session-ended",
      label: `Ended “${session.title}”`,
      description: "It's under Earlier sessions with several teams.",
      apply: () => {
        const now = nowIso();
        // An older session still stored as open reads as closed: it is
        // stored closed too, or it would read as the open one after this.
        const w = useWorkspaceStore.getState();
        const stale = staleOpenSessions(
          w.multiTeamRefinements,
          (w.stories ?? []).map((s) => s.id),
          now
        );
        putSession(endedSession(session, now));
        for (const s of stale) putSession(s);
      },
      // Open again, unless another session was started since (only this one: the stale stay closed).
      revert: () => {
        const all = readTeamSessions();
        const now = all.find((s) => s.id === session.id);
        if (now && !openSession(all)) putSession(reopenedSession(now, nowIso()));
      },
    });
    log(REFINEMENT_ACTIONS.SESSION_ENDED, {
      teams: session.teams.length,
      picked: session.picks.filter((p) => p.team).length,
    });
  };

  const remove = (session: MultiTeamRefinement) => {
    if (isExampleId(session.id)) return;
    undoable({
      id: "refinement-session-removed",
      label: `Deleted “${session.title}”`,
      apply: () => useWorkspaceStore.getState().removeMultiTeamRefinement(session.id),
      revert: () => useWorkspaceStore.getState().upsertMultiTeamRefinement(session),
    });
    log(REFINEMENT_ACTIONS.SESSION_REMOVED, { teams: session.teams.length });
  };

  return {
    open,
    example,
    closed,
    byId,
    sessionFor,
    teamOf,
    start,
    setPick,
    acceptSuggestions,
    getLinks,
    setLinks,
    canLink,
    end,
    remove,
  };
}
