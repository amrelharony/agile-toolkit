"use client";

/**
 * One workshop run, open on the page (P3.8 a2): its header (what it's
 * about, the day, how many people, the question), what's still open, Force
 * Field's balance, the live room (one at a time), each section of its
 * capture format with its lines and marks, How-Now-Wow's two batch sends,
 * the Lightning Decision Jam's reframe and effort-and-impact grid, then
 * Done (or Reopen) and the format's credit.
 *
 * Loaded when a run opens, with the capture formats, the sectioned kit and
 * the run's Markdown: none of them rides on the page's first load. The
 * rooms, the grid and the AI kit load on first use inside it.
 *
 * Every write reads the newest row, goes through the run's reader and is
 * refused when the row would grow past what one saved row holds. The page
 * hears about the room (so it can ask before taking it away), the run's
 * Markdown and its copyable prompt.
 */

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { CheckCircle2, Hammer, RotateCcw, X } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import type { EndLiveRoomRef } from "@/components/collab/vote-room/host-vote-room";
import { SectionCard } from "@/components/shared/section-card";
import { SectionCreditLine } from "@/components/sectioned/section-credit";
import { part } from "@/components/shared/page-part";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { RunPromptData } from "@/lib/ai-prompts/liberating-structures";
import { cheer } from "@/lib/celebrate/cheer";
import { LIBERATING_STRUCTURES_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import {
  FORCE_FIELD_ID,
  HOW_NOW_WOW_ID,
  STAR_ID,
  collectSections,
  voteRooms,
  type LsCaptureSectionDef,
  type LsRoom,
} from "@/lib/liberating-structures/capture";
import { VOTE_ROOM_NAME } from "@/lib/liberating-structures/rooms";
import {
  RUN_PLACEHOLDER_NO_SEND,
  RUN_TOO_BIG,
  balanceText,
  forceBalance,
  formatOfRun,
  itemsOf,
  readWorkshopRun,
  runGaps,
  runItemCount,
  sendProblem,
  sentOn,
  withItemPatch,
  withMarks,
  withStatus,
  writeFits,
} from "@/lib/liberating-structures/runs";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { HandoffLink, WorkshopRun, WorkshopRunItem } from "@/lib/stores/workspace-types";
import { isExampleId } from "@/lib/utils/example-id";
import {
  RUN_GONE,
  roomHolds,
  type RunHandle,
  type RunRoomState,
  type RunWrite,
} from "./run-handle";
import { RunHeader } from "./run-header";
import { ColourDot, ForceFieldPicture, HowNowWowMap, StarPicture } from "./run-pictures";
import { runToMarkdown } from "./run-markdown";
import { RunSection } from "./run-section";
import { lineSource, sendRunBatch, type RunBatchItem } from "./run-send";
import { cantLoad } from "@/lib/utils/cant-load";
import { focusSoon } from "@/lib/utils/focus-soon";

const RunCollectRoom = dynamic(
  part(() => import("./run-rooms").then((m) => m.RunCollectRoom)),
  {
    ssr: false,
    loading: () => <p className="text-sm text-sub">Loading the room…</p>,
  }
);
const RunVoteRoom = dynamic(
  part(() => import("./run-rooms").then((m) => m.RunVoteRoom)),
  {
    ssr: false,
    loading: () => <p className="text-sm text-sub">Loading the room…</p>,
  }
);
const RunReframe = dynamic(
  part(() => import("./run-reframe").then((m) => m.RunReframe)),
  {
    ssr: false,
    loading: () => <p className="text-xs text-sub">Loading Ask Amr…</p>,
  }
);
const EffortImpactMatrix = dynamic(
  part(() => import("./run-matrix").then((m) => m.EffortImpactMatrix)),
  {
    ssr: false,
    loading: () => <p className="text-xs text-sub">Loading the grid…</p>,
  }
);

/** The labels guides and tests name. */
export const COLLECT_LABEL = "Collect from the room";
export const VOTE_LABEL = "Vote in the room";
export const DONE_LABEL = "Done";
export const REOPEN_LABEL = "Reopen";
export const SEND_NOW_LABEL = "Send the Now ideas to the backlog";
export const TEST_WOW_LABEL = "Test the Wow ideas";
/** Said beside a run that went while a room was held on it. */
const RUN_GONE_ROOM = "Its room stays until you close it, and nothing from it can be saved.";
/** Said when a How-Now-Wow batch finds nothing it hasn't sent. */
const BATCH_ALL_SENT = "Nothing new to send: every one was sent already.";
/** How-Now-Wow's colour rule, said on the page because it is ours. */
export const COLOUR_RULE =
  "An idea voted in the room takes its most-voted colour; a tie goes Now, then Wow, then How.";

const ws = () => useWorkspaceStore.getState();
const nowIso = () => new Date().toISOString();

/** The run as the store holds it now, read. */
const freshRun = (id: string): WorkshopRun | null =>
  readWorkshopRun((ws().workshopRuns ?? []).find((r) => r.id === id));

/** What the panel tells the page about the open run. */
export interface RunReport {
  runId: string;
  title: string;
  markdown: string;
  prompt: RunPromptData;
}

/** The run's lines as the copyable prompt takes them: words only, never an owner. */
function promptOf(run: WorkshopRun): RunPromptData {
  const format = formatOfRun(run);
  return {
    title: run.title,
    structureName: format.name,
    ...(run.invite ? { invite: run.invite } : {}),
    sections: format.sections.map((d) => ({
      label: d.label,
      lines: itemsOf(run, d.id).map((i) => i.text),
    })),
  };
}

/** Force Field's balance: each side's strengths, as a bar and in words. */
function Balance({ run }: { run: WorkshopRun }) {
  const b = forceBalance(run);
  const total = b.push + b.hold;
  const pushShare = total > 0 ? Math.round((b.push / total) * 100) : 50;
  return (
    <div className="space-y-1.5">
      <div className="meter h-3.5" aria-hidden="true">
        <div className="meter-fill bg-success" style={{ width: `${pushShare}%` }} />
        <div className="meter-fill flex-1 bg-danger" />
      </div>
      <p className="text-sm font-medium text-text">{balanceText(b)}</p>
      {b.unrated > 0 && (
        <p className="text-xs text-sub">
          {b.unrated} {b.unrated === 1 ? "force has" : "forces have"} no strength yet.
        </p>
      )}
    </div>
  );
}

export function RunPanel({
  runId,
  headingRef,
  onClose,
  onRoomChange,
  onReport,
  askFirst,
}: {
  runId: string;
  /** The run's heading: the page moves focus here when a run opens. */
  headingRef?: React.Ref<HTMLSpanElement>;
  onClose: () => void;
  /** The live room on this run: open, or ended with something unsaved; null once it closes. */
  onRoomChange: (room: RunRoomState | null) => void;
  /** The run's Markdown and copyable prompt for the page's Export and AI prompts; null once it goes. */
  onReport: (report: RunReport | null) => void;
  /** Ask first while a room is open (the page's guard), then run `go`. */
  askFirst: (go: () => void, what: string) => void;
}) {
  const stored = useWorkspaceStore((s) => (s.workshopRuns ?? []).find((r) => r.id === runId));
  /** The run as the store holds it: null once it is gone. */
  const saved = useMemo(() => readWorkshopRun(stored), [stored]);
  const { log } = useHistoryLogger("liberating-structures");
  const announce = useAnnounce();
  const [roomTarget, setRoomTarget] = useState<{ kind: LsRoom; sectionId: string } | null>(null);
  const [room, setRoom] = useState<RunRoomState | null>(null);
  // An ended room with nothing unsaved is over: its buttons come back, and nothing asks.
  const roomOpen = roomHolds(room);
  /** The run as last read, for a room still held on it once the run goes. */
  const lastRun = useRef(saved);
  if (saved) lastRun.current = saved;
  /**
   * The run shown. Deleted elsewhere (Amr's verb, another tab) while a room
   * is held on it, the room stays mounted on the run as last read, whose
   * writes are refused, until the host ends it through the page's ask.
   */
  const run = saved ?? (roomOpen ? lastRun.current : null);
  const gone = saved === null;
  const [batchNote, setBatchNote] = useState<string | null>(null);
  const endRoomRef: EndLiveRoomRef = useRef(null);
  const doneRef = useRef<HTMLButtonElement>(null);
  const reopenRef = useRef<HTMLButtonElement>(null);
  const focusAfter = useRef<"done" | "reopen" | `room:${string}` | null>(null);
  const panelRef = useRef<HTMLElement>(null);
  const roomChange = useRef(onRoomChange);
  roomChange.current = onRoomChange;
  const report = useRef(onReport);
  report.current = onReport;

  useEffect(() => {
    roomChange.current(room);
  }, [room]);
  useEffect(() => () => roomChange.current(null), []);

  useEffect(() => {
    if (!saved) {
      report.current(null);
      return;
    }
    report.current({
      runId: saved.id,
      title: saved.title,
      markdown: runToMarkdown(saved, { today: nowIso() }),
      prompt: promptOf(saved),
    });
  }, [saved]);
  useEffect(() => () => report.current(null), []);

  useEffect(() => {
    const want = focusAfter.current;
    if (!want) return;
    focusAfter.current = null;
    if (want === "done") doneRef.current?.focus();
    else if (want === "reopen") reopenRef.current?.focus();
    // The room card went: back to the button that opened it (or the section's first).
    else
      panelRef.current
        // Section ids are lower case letters, digits and dashes: safe in a selector.
        ?.querySelector<HTMLElement>(`[data-room-for="${want.slice(5)}"]`)
        ?.focus();
  });

  const example = isExampleId(runId);
  const handle: RunHandle | null = useMemo(() => {
    if (!run) return null;
    return {
      run,
      structureName: formatOfRun(run).name,
      example,
      done: run.status === "done",
      read: () => freshRun(runId),
      write: (fn): RunWrite => {
        const cur = freshRun(runId);
        if (!cur) return { ok: false, message: RUN_GONE };
        const next = fn(cur, nowIso());
        if (!next || next === cur) return { ok: false, message: null };
        if (!writeFits(cur, next)) return { ok: false, message: RUN_TOO_BIG };
        ws().upsertWorkshopRun(next);
        return { ok: true, run: next };
      },
      log: (action, payload) => {
        if (!example) log(action, payload);
      },
    };
  }, [run, runId, example, log]);

  if (!run || !handle) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-sub">{RUN_GONE}</p>
        <Button type="button" size="sm" variant="outline" onClick={onClose}>
          Close
        </Button>
      </div>
    );
  }

  const format = formatOfRun(run);
  const done = handle.done;
  const gaps = runGaps(run);
  const ideasOfRun = itemsOf(run, "ideas");
  const collectIds = new Set(collectSections(format).map((d) => d.id));

  /**
   * Take the room card away (after the page's ask-first end, or before any
   * room opened): the room is over for this panel, whatever its last signal.
   */
  const dropRoom = () => {
    setRoomTarget(null);
    setRoom(null);
  };

  const markDone = () => {
    const w = handle.write((cur, now) => withStatus(cur, "done", now));
    if (!w.ok) return;
    dropRoom();
    handle.log(LIBERATING_STRUCTURES_ACTIONS.RUN_DONE, {
      structureId: run.structureId,
      items: runItemCount(w.run),
    });
    cheer("liberating-structures", "done");
    announce(`Marked “${run.title}” done.`);
    focusAfter.current = "reopen";
  };
  const reopen = () => {
    const w = handle.write((cur, now) => withStatus(cur, "open", now));
    if (!w.ok) return;
    announce(`Opened “${run.title}” again.`);
    focusAfter.current = "done";
  };

  /** Close the room card, focus back on its section; a live room (or unsaved results) asks first. */
  const closeRoom = () => {
    const go = () => {
      if (roomTarget) focusAfter.current = `room:${roomTarget.sectionId}`;
      dropRoom();
    };
    if (roomOpen) askFirst(go, "close-room");
    else go();
  };

  /** How-Now-Wow: send every idea of a colour on one route, one Undo. */
  const sendColour = async (colour: "now" | "wow", button: HTMLButtonElement) => {
    const route = colour === "now" ? "backlog-story" : "hypothesis";
    const def = format.sections.find((d) => d.id === "ideas");
    if (!def) return;
    const cur = freshRun(run.id) ?? run;
    const ofColour = itemsOf(cur, "ideas").filter((i) => i.colour === colour && i.text.trim());
    const ready = ofColour.filter((i) => sendProblem(cur, i) === null);
    if (ready.length === 0) {
      // Nothing can go: say why (a [placeholder] still to fill, or all sent), and load nothing.
      const held = ofColour.find((i) => !sentOn(i.sentTo, route));
      setBatchNote((held && sendProblem(cur, held)) || BATCH_ALL_SENT);
      return;
    }
    const items: RunBatchItem[] = ready.map((i) => ({
      src: lineSource(cur, def, i, format.name),
      getLinks: () => freshRun(run.id)?.sections.ideas?.find((x) => x.id === i.id)?.sentTo,
      setLinks: (change: (links: readonly HandoffLink[] | undefined) => HandoffLink[]) => {
        handle.write((c, now) =>
          withItemPatch(
            c,
            i.id,
            (x) => {
              const sentTo = change(x.sentTo);
              const { sentTo: _old, ...rest } = x;
              void _old;
              return sentTo.length > 0 ? { ...rest, sentTo } : rest;
            },
            now,
            { stamp: false }
          )
        );
      },
    }));
    const label =
      colour === "now" ? "Sent the Now ideas to the backlog" : "Added the Wow ideas as hypotheses";
    const out = await sendRunBatch(route, items, label).catch(cantLoad("what sends these ideas"));
    if (!out) return;
    if (out.sent > 0) {
      handle.log(LIBERATING_STRUCTURES_ACTIONS.ITEM_SENT, {
        structureId: run.structureId,
        section: "ideas",
        route,
      });
      setBatchNote(null);
      // All sent, the button greys out: on to the other batch, else to the last idea's own menu.
      focusSoon(() => {
        if (!button.disabled) return null;
        const own = button
          .closest("section")
          ?.querySelectorAll<HTMLElement>('li button[aria-label^="Send to"]:enabled');
        return (
          button.parentElement?.querySelector<HTMLElement>("button:enabled") ??
          own?.[own.length - 1]
        );
      });
    } else {
      setBatchNote(out.problem ?? BATCH_ALL_SENT);
    }
  };

  /** The room buttons beside a section's title, hidden while a room is open. */
  const roomButtons = (def: LsCaptureSectionDef): ReactNode => {
    if (done || roomOpen) return undefined;
    const buttons: ReactNode[] = [];
    if (collectIds.has(def.id)) {
      buttons.push(
        <Button
          key="collect"
          type="button"
          size="sm"
          variant="outline"
          data-room-for={def.id}
          aria-label={`${COLLECT_LABEL} into “${def.label}”`}
          aria-pressed={roomTarget?.kind === "collect" && roomTarget.sectionId === def.id}
          onClick={() => setRoomTarget({ kind: "collect", sectionId: def.id })}
        >
          {COLLECT_LABEL}
        </Button>
      );
    }
    const vote = voteRooms(def)[0];
    if (vote) {
      buttons.push(
        <Button
          key="vote"
          type="button"
          size="sm"
          variant="outline"
          data-room-for={def.id}
          aria-label={`${VOTE_LABEL}: ${VOTE_ROOM_NAME[vote]} on “${def.label}”`}
          aria-pressed={roomTarget?.kind === vote && roomTarget.sectionId === def.id}
          onClick={() => setRoomTarget({ kind: vote, sectionId: def.id })}
        >
          {VOTE_LABEL}
        </Button>
      );
    }
    return buttons.length > 0 ? <span className="flex flex-wrap gap-2">{buttons}</span> : undefined;
  };

  /** How-Now-Wow: an idea's number on the map, beside its words in the list. */
  const colourMark = (item: WorkshopRunItem): ReactNode =>
    item.colour && item.text.trim() ? (
      <ColourDot colour={item.colour} n={ideasOfRun.indexOf(item) + 1} />
    ) : null;

  /** A section's extras under its lines. */
  const sectionExtras = (def: LsCaptureSectionDef): ReactNode => {
    const parts: ReactNode[] = [];
    if (def.id === "ratings" && run.structureId === STAR_ID) {
      parts.push(<StarPicture key="star" ratings={itemsOf(run, "ratings")} />);
    }
    if (def.id === "hmw" && !done) parts.push(<RunReframe key="reframe" handle={handle} />);
    if (def.id === "ideas" && run.structureId === HOW_NOW_WOW_ID) {
      /**
       * What a batch would send, by the send's own test (a [placeholder]
       * holds a line back), and whether it is held only by placeholders. An
       * example run sends nothing: its buttons are off, counting what it holds.
       */
      const batch = (colour: "now" | "wow", route: string) => {
        const left = itemsOf(run, "ideas").filter(
          (i: WorkshopRunItem) => i.colour === colour && i.text.trim() && !sentOn(i.sentTo, route)
        );
        const ready = left.filter((i) => sendProblem(run, i) === null).length;
        return {
          count: example ? left.length : ready,
          held: !example && ready === 0 && left.length > 0,
        };
      };
      const now = batch("now", "backlog-story");
      const wow = batch("wow", "hypothesis");
      const heldId = `${run.id}-batch-held`;
      parts.push(
        <div key="batch" className="space-y-2">
          <p className="text-xs text-sub">{COLOUR_RULE}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={example || now.count === 0}
              aria-describedby={now.held ? heldId : undefined}
              onClick={(e) => void sendColour("now", e.currentTarget)}
            >
              {SEND_NOW_LABEL} ({now.count})
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={example || wow.count === 0}
              aria-describedby={wow.held ? heldId : undefined}
              onClick={(e) => void sendColour("wow", e.currentTarget)}
            >
              {TEST_WOW_LABEL} ({wow.count})
            </Button>
          </div>
          {(now.held || wow.held) && (
            // Why a batch with ideas left is off: they still hold [brackets].
            <p id={heldId} className="text-xs text-sub">
              {RUN_PLACEHOLDER_NO_SEND}
            </p>
          )}
          <p className="text-xs text-sub">How ideas stay here, marked to keep an eye on.</p>
          {batchNote && (
            <p role="status" className="text-xs text-warning">
              {batchNote}
            </p>
          )}
        </div>
      );
    }
    if (def.id === "ideas" && def.marks?.includes("effort-impact") && !done) {
      const ideas = itemsOf(run, "ideas").filter((i) => i.text.trim());
      if (ideas.length > 0) {
        parts.push(
          <EffortImpactMatrix
            key="matrix"
            ideas={ideas}
            onPlace={(itemId, at) =>
              handle.write(
                (c, now) =>
                  withMarks(
                    c,
                    [{ itemId, effort: Math.round(at.x), impact: Math.round(at.y) }],
                    now
                  ).run
              )
            }
          />
        );
      }
    }
    return parts.length > 0 ? <div className="space-y-3">{parts}</div> : undefined;
  };

  const target = roomTarget ? format.sections.find((d) => d.id === roomTarget.sectionId) : null;

  return (
    <section ref={panelRef} aria-labelledby={`${run.id}-heading`} className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2
          id={`${run.id}-heading`}
          className="flex min-w-0 items-start gap-2 text-lg font-semibold text-text"
        >
          <Hammer className="mt-1 h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
          <span
            ref={headingRef}
            tabIndex={-1}
            className="min-w-0 break-words rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {run.title}
          </span>
        </h2>
        <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={onClose}>
          <X className="h-4 w-4" aria-hidden="true" />
          Close the run
        </Button>
      </div>
      {/* Each part below keeps its own slot, gone or not, so the room card never remounts. */}
      {gone ? (
        <p role="status" className="text-sm text-text">
          {RUN_GONE} {RUN_GONE_ROOM}
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-sub">
          <span>{format.name}</span>
          {done ? (
            <span className="ink-stamp text-success">Done</span>
          ) : (
            <Badge variant="outline" className="text-xs">
              Open
            </Badge>
          )}
          {example && (
            <Badge variant="outline" className="text-xs">
              Example
            </Badge>
          )}
        </div>
      )}

      {!gone && <RunHeader handle={handle} />}
      {!gone && format.note && <p className="text-sm text-sub">{format.note}</p>}

      {!gone && gaps.length > 0 && !done && (
        <SectionCard title="What's still open" contentClassName="space-y-1">
          <ul className="list-disc space-y-0.5 pl-4 text-sm text-text">
            {gaps.slice(0, 12).map((g) => (
              <li
                key={`${g.kind}-${g.sectionId}-${g.itemId ?? ""}`}
                className="min-w-0 break-words"
              >
                {g.text}
              </li>
            ))}
          </ul>
          {gaps.length > 12 && <p className="text-xs text-sub">And {gaps.length - 12} more.</p>}
        </SectionCard>
      )}

      {!gone && run.structureId === FORCE_FIELD_ID && (
        <div className="space-y-3">
          <ForceFieldPicture run={run} />
          <Balance run={run} />
        </div>
      )}
      {!gone && run.structureId === HOW_NOW_WOW_ID && <HowNowWowMap ideas={ideasOfRun} />}

      {/* A room open on the run stays mounted, even if the run is marked done or deleted
          elsewhere (Amr, another tab): it is only ever taken away by the page's ask-first end. */}
      {roomTarget && target && (!done || roomOpen) && (
        <SectionCard
          title={
            roomTarget.kind === "collect"
              ? `${COLLECT_LABEL}: ${target.label}`
              : `${VOTE_LABEL}: ${VOTE_ROOM_NAME[roomTarget.kind]}`
          }
          actions={
            <Button type="button" size="sm" variant="ghost" onClick={closeRoom}>
              Close the room
            </Button>
          }
          contentClassName="space-y-3"
        >
          {roomTarget.kind === "collect" ? (
            <RunCollectRoom
              key={`collect-${roomTarget.sectionId}`}
              handle={handle}
              sectionId={roomTarget.sectionId}
              onRoomChange={setRoom}
            />
          ) : (
            <RunVoteRoom
              key={`${roomTarget.kind}-${roomTarget.sectionId}`}
              handle={handle}
              sectionId={roomTarget.sectionId}
              kind={roomTarget.kind}
              onRoomChange={setRoom}
              endRoomRef={endRoomRef}
              onTypeVotes={() => {
                // Back to the section, whose Votes boxes take the counted dots.
                focusAfter.current = `room:${roomTarget.sectionId}`;
                dropRoom();
              }}
            />
          )}
        </SectionCard>
      )}

      {!gone && (
        <div className="space-y-4">
          {format.sections.map((def) => (
            <RunSection
              key={`${run.id}-${def.id}`}
              handle={handle}
              def={def}
              actions={roomButtons(def)}
              itemLabel={
                def.id === "ideas" && run.structureId === HOW_NOW_WOW_ID ? colourMark : undefined
              }
            >
              {sectionExtras(def)}
            </RunSection>
          ))}
        </div>
      )}

      {!gone && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
          <SectionCreditLine credit={format.credit} className="min-w-0 flex-1 basis-48" />
          {done ? (
            <Button
              ref={reopenRef}
              type="button"
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={reopen}
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              {REOPEN_LABEL}
            </Button>
          ) : (
            <Button
              ref={doneRef}
              type="button"
              size="sm"
              className="gap-1.5"
              onClick={() => (roomOpen ? askFirst(markDone, "done") : markDone())}
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              {DONE_LABEL}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
