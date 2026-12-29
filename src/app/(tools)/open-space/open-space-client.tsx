"use client";

/**
 * Open Space (tools plan, phase 3, P3.8b): a big group sets its own
 * agenda. The host sets up the event (a theme as a question, spaces and
 * time slots), people propose sessions (typed here, or posted on a live
 * board from their phones) and say how many are going, and the host places
 * them on the agenda, by hand or with Suggest a layout. On the day, Now and
 * next follows the clock and Present shows the agenda on the shared
 * screen; afterwards each session's notes and actions are kept, the
 * actions sent on to Retro Actions or the backlog, and the proceedings
 * drafted (with Amr, or without AI) and exported.
 *
 * Events live in the workspace (openSpaceEvents), so Amr, the next steps
 * and the hand-off back-links read the same rows. `?event=<id>` opens one.
 * Store writes stamp nothing: every change stamps `updatedAt` here, and a
 * row that would pass its size is refused. Deletes, moves and accepts have
 * Undo. Example events carry example ids: Clear example removes them,
 * nothing from them is sent, and changes to them aren't logged.
 *
 * While the live board is open on the event shown, that event stays
 * shown: showing another, deleting it or the example's buttons ask first,
 * then end the board for every phone. If the event goes from the store
 * anyway (Amr's delete, a sync), its last copy stays shown with the board
 * until the host ends the board or puts the event back.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LayoutGrid, Plus, Trash2 } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { CalendarLeaf } from "@/components/ink/calendar-leaf";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { OnSearchParams, dropSearchParam } from "@/components/shared/on-search-params";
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
import { generateOpenSpacePrompts } from "@/lib/ai-prompts/open-space";
import { OPEN_SPACE_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { AMR_BOARD } from "@/lib/mascot/pictures/board";
import {
  OPEN_SPACE_TOO_BIG,
  blankOpenSpace,
  dayLabel,
  fitsRow,
  newOpenSpaceEventId,
  quoted,
  readOpenSpaceEvent,
  readOpenSpaceEvents,
} from "@/lib/open-space/model";
import { blankSetup, type SetupValues } from "@/lib/open-space/setup";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { OpenSpaceEvent } from "@/lib/stores/workspace-types";
import { useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { cn } from "@/lib/utils";
import { undoable } from "@/lib/utils/undoable";
import { OPEN_SPACE_GONE, type OpenSpaceHandle } from "./event-handle";
import { EventView } from "./event-view";
import type { LiveBoardState } from "./live-board";
import { openSpaceToMarkdown } from "./markdown";
import { SetupForm } from "./setup-form";
import { cantLoad } from "@/lib/utils/cant-load";
import { ListBeside } from "@/components/shared/list-beside";

const TOOL_ID = "open-space";
const NONE: readonly unknown[] = [];

const ws = () => useWorkspaceStore.getState();
const fresh = (id: string) =>
  readOpenSpaceEvent((ws().openSpaceEvents ?? []).find((e) => e.id === id));
const nowIso = () => new Date().toISOString();

/** A file name's part from a title: "Guild day!" → "guild-day". */
export function slugOf(title: string): string {
  const slug = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return slug || "event";
}

/** What a change that would end the live board is, for the question the page asks. */
interface Pending {
  go: () => void;
  /** "Showing another open space", "Deleting this open space"… */
  doing: string;
  confirmLabel: string;
}

export function OpenSpaceClient() {
  const hydrated = useWorkspaceHydrated();
  const stored = useWorkspaceStore((s) => s.openSpaceEvents) ?? NONE;
  const events = useMemo(() => readOpenSpaceEvents(stored), [stored]);
  const today = useClientToday();
  const { log } = useHistoryLogger(TOOL_ID);
  const announce = useAnnounce();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [board, setBoard] = useState<({ eventId: string } & LiveBoardState) | null>(null);
  const boardRef = useRef(board);
  boardRef.current = board;
  const [pending, setPending] = useState<Pending | null>(null);
  const [amrNote, setAmrNote] = useState<string | null>(null);
  const headingRef = useRef<HTMLSpanElement>(null);
  const listHeadingRef = useRef<HTMLHeadingElement>(null);
  const createRef = useRef<HTMLDivElement>(null);
  const focus = useRef<"shown" | "create" | "list" | null>(null);
  /** Events made on this page: an event that appears any other way while the board is live is Amr's. */
  const madeHere = useRef(new Set<string>());
  /** The event shown last, as it was then: the live board's event if the store loses it. */
  const lastShown = useRef<OpenSpaceEvent | null>(null);
  const known = useRef<Set<string> | null>(null);

  const select = (id: string | null) => {
    focus.current = "shown";
    setSelectedId(id);
  };

  /**
   * Run `go`, or ask first when it would end the live board (or leave its
   * posts unsaved): `targetId` is the event `go` shows, null when it shows
   * none or deletes the board's event.
   */
  const guard = useCallback(
    (targetId: string | null, go: () => void, doing: string, confirmLabel: string) => {
      const live = boardRef.current;
      if (live && (live.live || live.unsaved) && live.eventId !== targetId) {
        setPending({ go, doing, confirmLabel });
      } else go();
    },
    []
  );

  const openFromUrl = useCallback(
    (params: URLSearchParams) => {
      const id = params.get("event");
      if (!id) return;
      dropSearchParam("event");
      guard(
        id,
        () => {
          setSelectedId(id);
          setCreating(false);
          focus.current = "shown";
        },
        "Showing another open space",
        "End it and switch"
      );
    },
    [guard]
  );

  // While the board is live or holds unsaved posts, its event stays shown
  // even when it goes from the store (Amr's delete, a sync from another
  // device): the last copy shown keeps the board mounted until the host
  // ends it or puts the event back, so phones hear the signed end.
  const heldId = board && (board.live || board.unsaved) ? board.eventId : null;
  const boardGone =
    heldId !== null && lastShown.current?.id === heldId && !events.some((e) => e.id === heldId);
  const selected = boardGone
    ? lastShown.current
    : (events.find((e) => e.id === selectedId) ?? events[0] ?? null);
  // Pin what shows: with nothing picked the newest shows, and a new event
  // (Amr's, another tab's) doesn't take its place.
  if (hydrated && selected && selected.id !== selectedId) setSelectedId(selected.id);
  useEffect(() => {
    if (selected && !boardGone) lastShown.current = selected;
  });
  const example = hasExampleItems(events);

  /** Put the board's deleted event back as it was last shown, so its posts can be saved. */
  const putBack = () => {
    const e = lastShown.current;
    if (!e || events.some((x) => x.id === e.id)) return;
    madeHere.current.add(e.id);
    ws().upsertOpenSpaceEvent({ ...e, updatedAt: nowIso() });
    announce(`Put ${quoted(e.title)} back.`);
  };

  // An event that appears while the board is live, and wasn't made here, came from another tab,
  // another device or a connected AI agent.
  useEffect(() => {
    if (!hydrated) return;
    if (!known.current) {
      known.current = new Set(events.map((e) => e.id));
      return;
    }
    for (const e of events) {
      if (known.current.has(e.id)) continue;
      known.current.add(e.id);
      if (!madeHere.current.has(e.id) && boardRef.current?.live) {
        setAmrNote("A new event was added. Open it when the board is closed.");
      }
    }
  }, [events, hydrated]);
  useEffect(() => {
    if (!board?.live) setAmrNote(null);
  }, [board?.live]);

  useEffect(() => {
    const want = focus.current;
    if (!want) return;
    focus.current = null;
    const target =
      want === "create"
        ? createRef.current?.querySelector<HTMLElement>("input")
        : want === "list"
          ? listHeadingRef.current
          : (headingRef.current ?? createRef.current?.querySelector<HTMLElement>("input"));
    target?.focus();
  });

  const handleFor = useCallback(
    (e: OpenSpaceEvent): OpenSpaceHandle => ({
      event: e,
      example: isExampleId(e.id),
      read: () => fresh(e.id),
      write: (fn, opts) => {
        const cur = fresh(e.id);
        if (!cur) return { ok: false, message: OPEN_SPACE_GONE };
        const next = fn(cur);
        if (!next || next === cur) return { ok: false, message: null };
        const stamped = opts?.stamp === false ? next : { ...next, updatedAt: nowIso() };
        if (!fitsRow(stamped)) return { ok: false, message: OPEN_SPACE_TOO_BIG };
        ws().upsertOpenSpaceEvent(stamped);
        return { ok: true, event: stamped };
      },
      log: (action, payload) => {
        if (!isExampleId(e.id)) log(action, payload);
      },
    }),
    [log]
  );

  const create = (v: SetupValues) => {
    const e = blankOpenSpace({ id: newOpenSpaceEventId(), ...v, now: nowIso() });
    madeHere.current.add(e.id);
    ws().upsertOpenSpaceEvent(e);
    log(OPEN_SPACE_ACTIONS.EVENT_CREATED, {
      eventId: e.id,
      spaces: e.spaces.length,
      slots: e.slots.length,
    });
    setCreating(false);
    announce(`Started ${quoted(e.title)}.`);
    // With the board live on the one shown, the new event waits in the list until the host says.
    guard(e.id, () => select(e.id), "Showing the new open space", "End it and switch");
  };

  const removeNow = (e: OpenSpaceEvent) => {
    const at = events.findIndex((x) => x.id === e.id);
    const neighbour = events[at + 1] ?? events[at - 1];
    const saved = (ws().openSpaceEvents ?? []).find((x) => x.id === e.id) ?? e;
    undoable({
      id: `os-event-remove-${e.id}`,
      label: `Deleted ${quoted(e.title)}`,
      apply: () => {
        ws().removeOpenSpaceEvent(e.id);
        if (!isExampleId(e.id)) log(OPEN_SPACE_ACTIONS.EVENT_REMOVED, { eventId: e.id });
      },
      revert: () => {
        if (!(ws().openSpaceEvents ?? []).some((x) => x.id === e.id))
          ws().upsertOpenSpaceEvent(saved);
      },
    });
    if (selected?.id === e.id) setSelectedId(neighbour?.id ?? null);
    // The host chose this, after ending the board: its last copy isn't kept shown.
    if (boardRef.current?.eventId === e.id) setBoard(null);
    // With no event left the list goes and the new event's form shows: focus its first field.
    focus.current = neighbour ? "list" : "create";
    if (neighbour) {
      window.setTimeout(() => {
        document.querySelector<HTMLElement>(`[data-open-event="${neighbour.id}"]`)?.focus();
      }, 0);
    }
  };

  const remove = (e: OpenSpaceEvent) =>
    guard(
      boardRef.current?.eventId === e.id ? null : (boardRef.current?.eventId ?? null),
      () => removeNow(e),
      "Deleting this open space",
      "End it and delete"
    );

  // The example loads on click, so no visit downloads it otherwise.
  const loadExample = () =>
    guard(
      null,
      () =>
        void import("./example").then(({ buildExample }) => {
          const e = buildExample(new Date());
          madeHere.current.add(e.id);
          ws().upsertOpenSpaceEvent(e);
          select(e.id);
        }, cantLoad("the example")),
      "Loading the example",
      "End it and load the example"
    );

  const clearExample = () =>
    guard(
      boardRef.current?.eventId ?? null,
      () => {
        let removed: OpenSpaceEvent[] = [];
        undoable({
          id: "os-clear-example",
          label: "Cleared the example",
          apply: () => {
            removed = (ws().openSpaceEvents ?? []).filter((e) => isExampleId(e.id));
            for (const e of removed) ws().removeOpenSpaceEvent(e.id);
          },
          revert: () => {
            const kept = ws().openSpaceEvents ?? [];
            for (const e of removed) {
              if (!kept.some((x) => x.id === e.id)) ws().upsertOpenSpaceEvent(e);
            }
          },
        });
        focusAfterClearingExample();
      },
      "Clearing the example",
      "End it and clear the example"
    );

  /** The live board on the event shown says when it opens, holds unsaved posts, or goes. */
  const onBoardChange = useCallback(
    (eventId: string) => (state: LiveBoardState | null) =>
      setBoard(state ? { eventId, ...state } : null),
    []
  );

  const markdown = openSpaceToMarkdown(selected, { today });
  const promptConfig = useMemo(
    () => ({ toolName: "Open Space", prompts: generateOpenSpacePrompts(selected) }),
    [selected]
  );

  const createCard = (
    <SectionCard title="New open space" icon={Plus}>
      <div ref={createRef}>
        <SetupForm
          initial={blankSetup()}
          submitLabel="Start the open space"
          onSave={create}
          onCancel={events.length > 0 ? () => setCreating(false) : undefined}
        />
      </div>
    </SectionCard>
  );

  return (
    <ToolPageWrapper
      toolId="open-space"
      title="Open Space"
      description="A big group sets its own agenda in rooms and times, and keeps the notes."
      nextStep={{ preview: example }}
    >
      <OnSearchParams onChange={openFromUrl} />
      {!hydrated ? (
        <WorkspaceLoading>Loading open spaces…</WorkspaceLoading>
      ) : (
        <div className="space-y-5">
          {example && <ExampleNotice onClear={clearExample} />}
          {events.length === 0 && !boardGone ? (
            <>
              <EmptyState
                picture={AMR_BOARD}
                icon={LayoutGrid}
                action={<LoadExampleButton onLoad={loadExample} className="mt-4" />}
              >
                No open space yet. Start one below, or load an example.
              </EmptyState>
              {createCard}
            </>
          ) : (
            <ListBeside>
              <nav aria-labelledby="open-space-events" className="min-w-0 space-y-2">
                <h2
                  id="open-space-events"
                  ref={listHeadingRef}
                  tabIndex={-1}
                  className="text-sm font-semibold text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Events
                </h2>
                <ul className="space-y-1.5">
                  {events.map((e) => {
                    const current = selected?.id === e.id;
                    return (
                      <li key={e.id} className="flex min-w-0 items-stretch gap-1">
                        <button
                          type="button"
                          data-open-event={e.id}
                          aria-current={current ? "true" : undefined}
                          onClick={() =>
                            guard(
                              e.id,
                              () => {
                                setCreating(false);
                                select(e.id);
                              },
                              "Showing another open space",
                              "End it and switch"
                            )
                          }
                          className={cn(
                            "flex min-w-0 flex-1 items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                            current
                              ? "border-accent bg-accent/10 font-semibold"
                              : "border-border bg-card hover:border-accent/40"
                          )}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block break-words text-sm text-text">{e.title}</span>
                            <span className="block text-xs font-normal text-sub">
                              {[
                                e.date ? dayLabel(e.date) : "",
                                e.status === "closed" ? "Closed" : "Open",
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          </span>
                          {/* Last in the row's text, first to the eye. */}
                          {e.date && (
                            <CalendarLeaf
                              small
                              date={e.date}
                              tone={e.status === "closed" ? "sub" : undefined}
                              className="order-first"
                            />
                          )}
                        </button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="shrink-0 self-center text-sub hover:text-danger"
                          aria-label={`Delete ${quoted(e.title)}`}
                          onClick={() => remove(e)}
                        >
                          <Trash2 aria-hidden="true" />
                        </Button>
                      </li>
                    );
                  })}
                </ul>
                {!creating && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-full gap-1.5"
                    onClick={() => {
                      setCreating(true);
                      focus.current = "create";
                    }}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    New open space
                  </Button>
                )}
              </nav>
              <div className="min-w-0 space-y-4">
                {creating && createCard}
                {amrNote && (
                  <p role="status" className="text-sm text-sub">
                    {amrNote}
                  </p>
                )}
                {boardGone && (
                  <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-3">
                    <p role="status" className="min-w-0 flex-1 basis-60 text-sm text-text">
                      {`This open space was deleted, so the board's posts can't be added to it. Press Put it back to keep it, or ${
                        board?.live ? "end the board" : "close the board"
                      } to move on.`}
                    </p>
                    <Button type="button" variant="outline" size="sm" onClick={putBack}>
                      Put it back
                    </Button>
                  </div>
                )}
                {selected && (
                  <EventView
                    key={selected.id}
                    handle={handleFor(selected)}
                    headingRef={headingRef}
                    onBoardChange={onBoardChange(selected.id)}
                  />
                )}
              </div>
            </ListBeside>
          )}

          <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
            <AiPromptGenerator config={promptConfig} />
            <ExportButton
              filename={`open-space-${slugOf(selected?.title ?? "")}`}
              markdown={markdown}
              clipboardText={markdown}
            />
          </div>
          <ConfirmDialog
            open={pending !== null}
            onOpenChange={(open) => {
              if (!open) setPending(null);
            }}
            title={board?.live ? "End the live board?" : "Leave the board's posts unsaved?"}
            description={
              board?.live
                ? `${pending?.doing ?? "This"} ends the live board for everyone on it. Phones will see that the host ended it.${
                    board.unsaved ? " Posts not added to the marketplace yet will be lost." : ""
                  }`
                : "The board has ended and its round isn't saved: its posts would be lost."
            }
            confirmLabel={pending?.confirmLabel ?? "End it"}
            cancelLabel={board?.live ? "Keep the board" : "Stay here"}
            onConfirm={() => {
              const go = pending?.go;
              if (!go) return;
              const live = boardRef.current;
              if (!live?.live) {
                go();
                return;
              }
              // End the board first, so every phone hears "The host ended
              // the room" now; then go on (after 3 s whatever happens).
              let done = false;
              const once = () => {
                if (done) return;
                done = true;
                go();
              };
              void live.end().then(once);
              window.setTimeout(once, 3000);
            }}
          />
        </div>
      )}
    </ToolPageWrapper>
  );
}
