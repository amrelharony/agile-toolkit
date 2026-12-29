"use client";

/**
 * Community of Practice Kit: run a guild, chapter or community of practice
 * across teams. Each community has a charter (what it cares about, why now,
 * who it's for, what it shares, how it runs), coordinators and members from
 * many teams, a rhythm with its next meeting days and a calendar file, a
 * topic backlog the group votes on (here or in Quick Vote), sessions with
 * takeaways that go on to the Decision Log, the Working Agreement or
 * Impediments, a pulse taken in Quick Vote's room or from counted paper
 * slips (never hands: its answers stay anonymous), and How it's going, from
 * its own rows with no AI.
 *
 * Communities and sessions live in the workspace (practiceCommunities,
 * communitySessions), so Amr, the community-topic route (Training Planner's
 * open questions) and the next steps read the same records. `?community=`,
 * `?topic=` (the community that holds it, on its Topics tab) and
 * `?session=` (on its Sessions tab) open one.
 *
 * Store writes stamp nothing: every change stamps `updatedAt` here. A write
 * that would pass one synced row's size is refused with a sentence. Deletes
 * have Undo, and so does every accepted suggestion. The example carries
 * example ids: Clear example removes it, it is never sent or counted, and
 * changes to it aren't logged.
 *
 * One pulse room per page, on the community shown: switching, deleting it,
 * Load example or Clear example while it's live asks first, then ends it for
 * every phone before going on.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlameKindling, Plus } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import type { LiveVoteRoom } from "@/components/collab/vote-room/vote-round-panel";
import { InkArt } from "@/components/ink/ink-art";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { OnSearchParams, dropSearchParams } from "@/components/shared/on-search-params";
import { SectionCard } from "@/components/shared/section-card";
import { WorkspaceLoading } from "@/components/shared/workspace-loading";
import { focusAfterClearingExample } from "@/components/tool-frame/after-clear-example";
import {
  ExampleNotice,
  LoadExampleButton,
  hasExampleItems,
  isExampleId,
} from "@/components/tool-frame/example-data";
import { Button } from "@/components/ui/button";
import { useClientToday } from "@/hooks/use-client-today";
import { generateCommunityPrompts } from "@/lib/ai-prompts/community-of-practice";
import {
  COMMUNITY_TOO_BIG,
  KIND_LABELS,
  STATUS_LABELS,
  blankCommunity,
  fitsRow,
  newCommunityId,
  readSessions,
  sessionsOf,
  shortText,
  type CommunityValues,
} from "@/lib/community/model";
import { withPulse, withoutPulse } from "@/lib/community/pulse";
import { findTopic, readCommunities } from "@/lib/community/read";
import { COMMUNITY_OF_PRACTICE_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { PENNANTS } from "@/lib/ink/drawings/options/community-of-practice";
import { AMR_COMMUNITY } from "@/lib/mascot/pictures/community";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  TOOL_LIST_MAX,
  type CommunityPulse,
  type CommunitySession,
  type PracticeCommunity,
} from "@/lib/stores/workspace-types";
import { useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { readTrainingPlans, realPlans } from "@/lib/training/read";
import { undoable } from "@/lib/utils/undoable";
import { cn } from "@/lib/utils";
import { focusSoon } from "@/lib/utils/focus-soon";
import { CommunityView, type CommunityTab } from "./community-view";
import {
  COMMUNITY_GONE,
  PULSE_COMMUNITY_GONE,
  type CommunityHandle,
  type CommunityWrite,
  type PulseSave,
} from "./handle";
import { communityToMarkdown } from "./markdown";
import { StartCommunity } from "./start-form";
import { cantLoad } from "@/lib/utils/cant-load";
import { ListBeside } from "@/components/shared/list-beside";

const TOOL_ID = "community-of-practice";
const NONE: readonly unknown[] = [];

const ws = () => useWorkspaceStore.getState();
const nowIso = () => new Date().toISOString();
/** The community as the kit reads it, fresh from the store; null when it's gone. */
const fresh = (id: string): PracticeCommunity | null =>
  readCommunities((ws().practiceCommunities ?? []).filter((c) => c?.id === id))[0] ?? null;

/** A file name's part from a name: "Testing guild!" → "testing-guild". */
export function slugOf(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return slug || "community";
}

/** The write every tab goes through: the newest row, stamped, refused when too big to save. */
export function writeCommunity(
  id: string,
  fn: (cur: PracticeCommunity, now: string) => PracticeCommunity | null
): CommunityWrite {
  const cur = fresh(id);
  if (!cur) return { ok: false, message: COMMUNITY_GONE };
  const next = fn(cur, nowIso());
  if (!next || next === cur) return { ok: false, message: null };
  if (!fitsRow(next)) return { ok: false, message: COMMUNITY_TOO_BIG };
  ws().upsertPracticeCommunity(next);
  return { ok: true, community: next };
}

export function CommunityOfPracticeClient() {
  const hydrated = useWorkspaceHydrated();
  const storedCommunities = useWorkspaceStore((s) => s.practiceCommunities) ?? NONE;
  const storedSessions = useWorkspaceStore((s) => s.communitySessions) ?? NONE;
  const storedPlans = useWorkspaceStore((s) => s.trainingPlans) ?? NONE;
  const communities = useMemo(() => readCommunities(storedCommunities), [storedCommunities]);
  const sessions = useMemo(() => readSessions(storedSessions), [storedSessions]);
  const plans = useMemo(() => realPlans(readTrainingPlans(storedPlans)), [storedPlans]);
  const today = useClientToday();
  const { log } = useHistoryLogger(TOOL_ID);
  const announce = useAnnounce();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<CommunityTab>("charter");
  const [focusTopic, setFocusTopic] = useState<string | null>(null);
  const [focusSession, setFocusSession] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [startKey, setStartKey] = useState(0);

  /**
   * The community whose pulse room is live (it is the one shown), as it was
   * when the room opened, and whether the room holds unsaved totals. Held so
   * the room stays on screen even if the community goes from the store
   * meanwhile (another tab, a sync): its Save round then says it's gone.
   */
  const [live, setLive] = useState<{
    communityId: string;
    held: PracticeCommunity | null;
    unsaved: boolean;
  } | null>(null);
  const liveRef = useRef(live);
  liveRef.current = live;
  /** That room has ended (End room, idle, its limit); its ended panel shows until Close. */
  const [roomEnded, setRoomEnded] = useState(false);
  const endRoomRef = useRef<(() => Promise<void>) | null>(null);
  /** A change that would end the live room, waiting on the host's answer. */
  const [pending, setPending] = useState<{
    go: () => void;
    action: "switch" | "delete" | "example";
  } | null>(null);
  /**
   * Run `go`, or, when it would take the live room away (another community
   * shown, the shown one deleted, the example loaded or cleared), ask first.
   */
  const guard = useCallback(
    (
      endsRoom: (liveId: string) => boolean,
      action: "switch" | "delete" | "example",
      go: () => void
    ) => {
      const room = liveRef.current;
      if (room && endsRoom(room.communityId)) setPending({ go, action });
      else go();
    },
    []
  );

  const headingRef = useRef<HTMLSpanElement>(null);
  const startRef = useRef<HTMLDivElement>(null);
  const newButton = useRef<HTMLButtonElement>(null);
  const focus = useRef<"shown" | "start" | null>(null);
  useEffect(() => {
    const want = focus.current;
    if (!want) return;
    focus.current = null;
    const target =
      want === "start"
        ? startRef.current?.querySelector<HTMLElement>("input, select, textarea, button")
        : (headingRef.current ??
          startRef.current?.querySelector<HTMLElement>("input, select, textarea, button"));
    target?.focus();
  });

  const select = useCallback((id: string | null) => {
    focus.current = "shown";
    setSelectedId(id);
  }, []);

  const openFromUrl = useCallback(
    (params: URLSearchParams) => {
      const communityId = params.get("community");
      const topicId = params.get("topic");
      const sessionId = params.get("session");
      if (!communityId && !topicId && !sessionId) return;
      dropSearchParams(["community", "topic", "session"]);
      const all = readCommunities(ws().practiceCommunities ?? []);
      let target: string | null = null;
      let nextTab: CommunityTab | null = null;
      if (topicId) {
        const found = findTopic(all, topicId);
        if (found) {
          target = found.community.id;
          nextTab = "topics";
        }
      } else if (sessionId) {
        const found = readSessions(ws().communitySessions ?? []).find((s) => s.id === sessionId);
        if (found && all.some((c) => c.id === found.communityId)) {
          target = found.communityId;
          nextTab = "sessions";
        }
      } else if (communityId && all.some((c) => c.id === communityId)) {
        target = communityId;
      }
      if (!target) return;
      const id = target;
      guard(
        (liveId) => liveId !== id,
        "switch",
        () => {
          setCreating(false);
          setSelectedId(id);
          if (nextTab) setTab(nextTab);
          setFocusTopic(topicId && nextTab === "topics" ? topicId : null);
          setFocusSession(sessionId && nextTab === "sessions" ? sessionId : null);
          if (!nextTab) focus.current = "shown";
        }
      );
    },
    [guard]
  );

  // A live room's community stays shown, even once it's gone from the store.
  const heldLive = live && live.communityId === selectedId ? live.held : null;
  const selected =
    communities.find((c) => c.id === selectedId) ?? heldLive ?? communities[0] ?? null;
  // Pin what shows: a change to another community (Amr, another tab, a
  // sync) never moves the page, nor a live room on the one shown.
  if (hydrated && selected && selected.id !== selectedId) setSelectedId(selected.id);
  const example = hasExampleItems(communities);
  /** The community shown, for a change that goes on after the host's answer. */
  const shownRef = useRef<string | null>(null);
  shownRef.current = selected?.id ?? null;

  /** Log a change unless it's to the example. */
  const logFor = useCallback(
    (communityId: string) => (action: string, payload?: Record<string, unknown>) => {
      if (!isExampleId(communityId)) log(action, payload);
    },
    [log]
  );

  const handleFor = useCallback(
    (c: PracticeCommunity): CommunityHandle => ({
      community: c,
      example: isExampleId(c.id),
      read: () => fresh(c.id),
      write: (fn) => writeCommunity(c.id, fn),
      log: logFor(c.id),
    }),
    [logFor]
  );

  const create = (values: CommunityValues) => {
    const c = blankCommunity(values, newCommunityId(), nowIso());
    ws().upsertPracticeCommunity(c);
    log(COMMUNITY_OF_PRACTICE_ACTIONS.COMMUNITY_CREATED, { communityId: c.id, kind: c.kind });
    setCreating(false);
    // With a live room on the one shown, the new community waits in the list until the host says.
    guard(
      () => true,
      "switch",
      () => {
        setTab("charter");
        select(c.id);
      }
    );
    announce(`Started “${shortText(c.name)}”.`);
  };

  /** Delete a community and its sessions, with Undo putting both back. */
  const remove = (c: PracticeCommunity) => {
    const at = communities.findIndex((x) => x.id === c.id);
    const neighbour = communities[at + 1] ?? communities[at - 1];
    const saved = (ws().practiceCommunities ?? []).find((x) => x.id === c.id) ?? c;
    let removedSessions: CommunitySession[] = [];
    undoable({
      label: `Deleted “${shortText(c.name)}”`,
      apply: () => {
        removedSessions = (ws().communitySessions ?? []).filter((s) => s.communityId === c.id);
        for (const s of removedSessions) ws().removeCommunitySession(s.id);
        ws().removePracticeCommunity(c.id);
        if (!isExampleId(c.id)) {
          log(COMMUNITY_OF_PRACTICE_ACTIONS.COMMUNITY_REMOVED, { communityId: c.id });
        }
      },
      revert: () => {
        if (!(ws().practiceCommunities ?? []).some((x) => x.id === c.id)) {
          ws().upsertPracticeCommunity(saved);
        }
        const kept = ws().communitySessions ?? [];
        for (const s of removedSessions) {
          if (!kept.some((x) => x.id === s.id)) ws().upsertCommunitySession(s);
        }
        guard(
          () => true,
          "switch",
          () => setSelectedId(c.id)
        );
      },
    });
    select(neighbour?.id ?? null);
  };

  // The example loads on click, so no visit downloads it otherwise.
  const loadExample = () =>
    guard(
      () => true,
      "example",
      () =>
        void import("./example").then(({ buildExample }) => {
          const { community, sessions: exampleSessions } = buildExample();
          ws().upsertPracticeCommunity(community);
          for (const s of exampleSessions) ws().upsertCommunitySession(s);
          setTab("charter");
          setSelectedId(community.id);
        }, cantLoad("the example"))
    );

  const clearExample = () =>
    guard(
      (liveId) => isExampleId(liveId),
      "example",
      () => {
        let removed: PracticeCommunity[] = [];
        let removedSessions: CommunitySession[] = [];
        undoable({
          label: "Cleared the example",
          apply: () => {
            removed = (ws().practiceCommunities ?? []).filter((c) => isExampleId(c.id));
            removedSessions = (ws().communitySessions ?? []).filter(
              (s) => isExampleId(s.id) || isExampleId(s.communityId)
            );
            for (const s of removedSessions) ws().removeCommunitySession(s.id);
            for (const c of removed) ws().removePracticeCommunity(c.id);
          },
          revert: () => {
            const keptC = ws().practiceCommunities ?? [];
            for (const c of removed)
              if (!keptC.some((x) => x.id === c.id)) ws().upsertPracticeCommunity(c);
            const keptS = ws().communitySessions ?? [];
            for (const s of removedSessions) {
              if (!keptS.some((x) => x.id === s.id)) ws().upsertCommunitySession(s);
            }
          },
        });
        // The example was shown (a room on it would hold it on screen even once
        // it's gone, until its host closed it): show the first real community,
        // or none, as a delete shows its neighbour, so the room's panel goes.
        const shown = shownRef.current;
        if (shown && isExampleId(shown)) {
          setSelectedId(readCommunities(ws().practiceCommunities ?? [])[0]?.id ?? null);
        }
        focusAfterClearingExample();
      }
    );

  /**
   * Save round: a pulse on the community the round's id names, with Undo;
   * or why nothing was saved (it's gone, or too big to save another pulse).
   */
  const savePulse = useCallback(
    (communityId: string, pulse: CommunityPulse): PulseSave => {
      let dropped: CommunityPulse[] = [];
      const w = writeCommunity(communityId, (cur, now) => {
        const r = withPulse(cur, pulse, TOOL_LIST_MAX.communityPulses, now);
        dropped = r.dropped;
        return r.community;
      });
      if (!w.ok) return w.message === COMMUNITY_TOO_BIG ? COMMUNITY_TOO_BIG : PULSE_COMMUNITY_GONE;
      if (!isExampleId(communityId)) {
        log(COMMUNITY_OF_PRACTICE_ACTIONS.PULSE_SAVED, {
          source: pulse.source,
          responses: pulse.responses,
        });
      }
      return () => {
        writeCommunity(communityId, (cur, now) =>
          withoutPulse(cur, pulse.id, dropped, TOOL_LIST_MAX.communityPulses, now)
        );
      };
    },
    [log]
  );

  /** The room on the shown community opened (held as it is now), changed, or closed. */
  const onLiveChange = useCallback(
    (communityId: string) => (room: LiveVoteRoom | null) =>
      setLive((was) =>
        room
          ? {
              communityId,
              held: was?.communityId === communityId ? was.held : fresh(communityId),
              unsaved: room.unsaved,
            }
          : null
      ),
    []
  );

  const liveName = live
    ? (communities.find((c) => c.id === live.communityId)?.name ?? live.held?.name ?? "")
    : "";
  const selectedSessions = useMemo(
    () => (selected ? sessionsOf(sessions, selected.id) : []),
    [selected, sessions]
  );
  const markdown = communityToMarkdown(selected, sessions, { today });
  const promptConfig = useMemo(
    () => ({
      toolName: "Community of Practice Kit",
      prompts: generateCommunityPrompts(selected, selectedSessions),
    }),
    [selected, selectedSessions]
  );

  const startCard = (
    <SectionCard title="Start a community" icon={Plus}>
      <div ref={startRef}>
        <StartCommunity
          key={startKey}
          onStart={create}
          onCancel={
            communities.length > 0
              ? () => {
                  setCreating(false);
                  focusSoon(() => newButton.current);
                }
              : undefined
          }
        />
      </div>
    </SectionCard>
  );

  const dialogText: Record<
    "switch" | "delete" | "example",
    { what: string; confirm: string; endedConfirm: string }
  > = {
    switch: {
      what: "Showing another community",
      confirm: "End it and switch",
      endedConfirm: "Switch anyway",
    },
    delete: {
      what: "Deleting the community",
      confirm: "End it and delete",
      endedConfirm: "Delete anyway",
    },
    example: {
      what: "Changing the example",
      confirm: "End it and go on",
      endedConfirm: "Go on anyway",
    },
  };
  // The question before the pulse room goes: an ended room only loses totals not saved.
  const pulseOn = `The pulse round on “${shortText(liveName) || "this community"}”`;
  const what = pending ? dialogText[pending.action].what : "Going on";
  const ask = !roomEnded
    ? {
        title: "End the live pulse?",
        description: `${pulseOn} is still live. ${what} ends it for everyone in it${
          live?.unsaved ? ", and its totals aren't saved, so they'd be lost." : "."
        }`,
        confirm: pending ? dialogText[pending.action].confirm : "End it",
        cancel: "Keep the room",
      }
    : live?.unsaved
      ? {
          title: "Lose the pulse's totals?",
          description: `${pulseOn} has ended, and its totals aren't saved. ${what} loses them.`,
          confirm: pending ? dialogText[pending.action].endedConfirm : "Go on anyway",
          cancel: "Keep the totals",
        }
      : {
          title: "The pulse has ended",
          description: `${pulseOn} has ended, with nothing left to save. ${what} closes it.`,
          confirm: pending ? dialogText[pending.action].endedConfirm : "Go on anyway",
          cancel: "Keep the room",
        };

  return (
    <ToolPageWrapper
      toolId="community-of-practice"
      title="Community of Practice Kit"
      description="A guild's charter, members, topic backlog, sessions and pulse."
      nextStep={{ preview: example }}
    >
      <OnSearchParams onChange={openFromUrl} />
      {!hydrated ? (
        <WorkspaceLoading>Loading communities…</WorkspaceLoading>
      ) : (
        <div className="space-y-5">
          {example && <ExampleNotice onClear={clearExample} />}
          {communities.length === 0 ? (
            <>
              <EmptyState
                picture={AMR_COMMUNITY}
                icon={FlameKindling}
                action={<LoadExampleButton onLoad={loadExample} className="mt-4" />}
              >
                No community yet. Start one below, or load an example.
              </EmptyState>
              {startCard}
            </>
          ) : (
            <ListBeside>
              <nav aria-label="Communities" className="min-w-0 space-y-2">
                <ul className="space-y-1.5">
                  {communities.map((c) => {
                    const current = selected?.id === c.id;
                    return (
                      <li key={c.id}>
                        <button
                          type="button"
                          aria-current={current ? "true" : undefined}
                          onClick={() =>
                            guard(
                              (liveId) => liveId !== c.id,
                              "switch",
                              () => {
                                setCreating(false);
                                select(c.id);
                              }
                            )
                          }
                          className={cn(
                            "flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                            current
                              ? "border-2 border-accent bg-accent/10"
                              : "border-border bg-card hover:border-accent/40"
                          )}
                        >
                          <InkArt
                            drawing={PENNANTS[`${c.kind}-${c.status}`]}
                            still
                            className="h-9 w-9 shrink-0"
                          />
                          <span className="min-w-0">
                            <span className="block break-words text-sm font-medium text-text">
                              {c.name}
                            </span>
                            <span className="block text-xs text-sub">
                              {KIND_LABELS[c.kind]} · {STATUS_LABELS[c.status]}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {!creating && (
                  <Button
                    ref={newButton}
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-full gap-1.5"
                    onClick={() => {
                      setCreating(true);
                      setStartKey((n) => n + 1);
                      focus.current = "start";
                    }}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    New community
                  </Button>
                )}
              </nav>
              <div className="min-w-0 space-y-4">
                {creating && startCard}
                {selected && (
                  <section aria-labelledby={`${selected.id}-heading`} className="min-w-0 space-y-3">
                    <h2
                      id={`${selected.id}-heading`}
                      className="flex items-start gap-2 text-lg font-semibold text-text"
                    >
                      <FlameKindling
                        className="mt-1 h-5 w-5 shrink-0 text-accent"
                        aria-hidden="true"
                      />
                      <span
                        ref={headingRef}
                        tabIndex={-1}
                        className="min-w-0 break-words rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {selected.name}
                      </span>
                    </h2>
                    <CommunityView
                      key={selected.id}
                      handle={handleFor(selected)}
                      tab={tab}
                      onTab={(t) => {
                        setTab(t);
                        setFocusTopic(null);
                        setFocusSession(null);
                      }}
                      allSessions={sessions}
                      sessions={selectedSessions}
                      plans={plans}
                      today={today}
                      focusTopic={focusTopic}
                      focusSession={focusSession}
                      savePulse={savePulse}
                      onLiveChange={onLiveChange(selected.id)}
                      onRoomEndedChange={setRoomEnded}
                      endRoomRef={endRoomRef}
                      onRemove={() =>
                        guard(
                          (liveId) => liveId === selected.id,
                          "delete",
                          () => remove(selected)
                        )
                      }
                    />
                  </section>
                )}
              </div>
            </ListBeside>
          )}

          <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
            <AiPromptGenerator config={promptConfig} />
            <ExportButton
              filename={`community-${slugOf(selected?.name ?? "")}`}
              markdown={markdown}
              clipboardText={markdown}
            />
          </div>
          <ConfirmDialog
            open={pending !== null}
            onOpenChange={(open) => {
              if (!open) setPending(null);
            }}
            title={ask.title}
            description={ask.description}
            picture={live?.unsaved ? undefined : null}
            confirmLabel={ask.confirm}
            cancelLabel={ask.cancel}
            onConfirm={() => {
              const go = pending?.go;
              if (!go) return;
              const end = endRoomRef.current;
              if (!end) {
                go();
                return;
              }
              // End the room first, so every phone hears "The host ended the
              // room" now; then go on (after 3 s whatever happens).
              let done = false;
              const once = () => {
                if (done) return;
                done = true;
                go();
              };
              void end().then(once, once);
              window.setTimeout(once, 3000);
            }}
          />
        </div>
      )}
    </ToolPageWrapper>
  );
}
