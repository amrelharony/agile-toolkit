"use client";

/**
 * The agenda: the cell board (components/boards) with the spaces as its
 * columns, the time slots as its rows and one session a cell; the tray is
 * "Not placed yet". Every card has the board's "Move to…" menu (drag is
 * extra), and a full cell is refused under the card ("This cell is full.").
 * Each move has Undo. Above it, what to look at (`agendaProblems`), and
 * Suggest a layout: a preview of where the unplaced sessions could go
 * (`suggestLayout`), applied with Use this layout, one Undo for it all.
 *
 * Loaded with the Agenda tab (next/dynamic), so the board and its drag
 * kit stay out of the page until then.
 */

import { useId, useMemo, useRef, useState } from "react";
import { Wand2 } from "lucide-react";
import { CellBoard, type BoardArt } from "@/components/boards/cell-board";
import { ClockFace } from "@/components/ink/day-clock";
import { paintedIn } from "@/components/ink/heading-icon";
import { Meter } from "@/components/ink/meter";
import { PersonBadge } from "@/components/ink/person-badge";
import { AmrStill } from "@/components/shared/amr-still";
import { Button } from "@/components/ui/button";
import { TRAY_CELL, cardCell, cellKey, moveCard, type BoardCell } from "@/lib/boards/model";
import { OPEN_SPACE_ACTIONS } from "@/lib/history/event-actions";
import { AMR_CLEAR_ROAD } from "@/lib/mascot/pictures/clear-road";
import {
  agendaProblems,
  agendaReady,
  applyLayout,
  goingOf,
  layoutOf,
  minutesOf,
  oneLine,
  quoted,
  seatsText,
  sessionsText,
  spaceOf,
  suggestLayout,
  type LayoutSuggestion,
} from "@/lib/open-space/model";
import type { OpenSpaceSession } from "@/lib/stores/workspace-types";
import { undoable } from "@/lib/utils/undoable";
import type { OpenSpaceHandle } from "./event-handle";
import { RoomDoor, roomPaints } from "./room-art";

export function AgendaPanel({ handle }: { handle: OpenSpaceHandle }) {
  const e = handle.event;
  const uid = useId();
  const layout = useMemo(() => layoutOf(e), [e]);
  const problems = useMemo(() => agendaProblems(e), [e]);
  const paints = useMemo(() => roomPaints(e.spaces), [e.spaces]);
  const art = useMemo<BoardArt<OpenSpaceSession>>(() => {
    const starts = new Map(e.slots.map((s) => [s.id, s.start]));
    return {
      lane: (lane) => <RoomDoor tone={paints.get(lane.id)} />,
      laneTone: (lane) => paints.get(lane.id),
      row: (row) => {
        const start = starts.get(row.id);
        return start ? <ClockFace minute={minutesOf(start)} /> : null;
      },
      cardTone: (s) => (s.col ? paints.get(s.col) : undefined),
    };
  }, [e.slots, paints]);
  const [preview, setPreview] = useState<LayoutSuggestion | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const suggestRef = useRef<HTMLButtonElement>(null);

  if (!agendaReady(e)) {
    return (
      <p className="text-sm text-sub">
        Add a space and a time slot in Set up first: the agenda is a grid of them.
      </p>
    );
  }

  const titleOf = (id: string) => e.sessions.find((s) => s.id === id)?.text ?? "";

  const onMove = (next: OpenSpaceSession[], { moved }: { moved: string }) => {
    const cur = handle.read();
    const before = cur?.sessions.find((s) => s.id === moved);
    const after = next.find((s) => s.id === moved);
    if (!cur || !before || !after) return;
    const curLayout = layoutOf(cur);
    const from: BoardCell = cardCell(before, curLayout);
    const fromIndex = before.order;
    const to = cardCell(after, curLayout);
    undoable({
      id: `os-move-${e.id}`,
      // The notice names one session: its Undo leaves the ones moved before it in place.
      chain: false,
      label: `Moved ${quoted(before.text)}`,
      apply: () => {
        const w = handle.write((ev) => ({ ...ev, sessions: next }));
        if (!w.ok && w.message) setNote(w.message);
        if (w.ok) {
          handle.log(OPEN_SPACE_ACTIONS.SESSION_MOVED, {
            eventId: e.id,
            placed: to.col !== null,
          });
        }
      },
      revert: () => {
        handle.write((ev) => {
          const back = moveCard(ev.sessions, moved, from, layoutOf(ev), fromIndex);
          return back.refused || back.cards === ev.sessions
            ? null
            : { ...ev, sessions: back.cards };
        });
      },
    });
  };

  const applySuggested = () => {
    const cur = handle.read();
    if (!cur || !preview) return;
    const { sessions, placed } = applyLayout(cur, preview.placements);
    setPreview(null);
    window.setTimeout(() => suggestRef.current?.focus(), 0);
    if (placed === 0) {
      setNote("Nothing was placed: those places were taken since.");
      return;
    }
    const curLayout = layoutOf(cur);
    const moved = preview.placements.filter((p) => {
      const s = sessions.find((x) => x.id === p.sessionId);
      return s && cellKey(cardCell(s, curLayout)) === cellKey({ col: p.space, row: p.slot });
    });
    undoable({
      id: `os-layout-${e.id}`,
      label: `Placed ${sessionsText(placed)} on the agenda`,
      apply: () => {
        handle.write((ev) => ({ ...ev, sessions: applyLayout(ev, preview.placements).sessions }));
        handle.log(OPEN_SPACE_ACTIONS.LAYOUT_APPLIED, { eventId: e.id, placed });
      },
      revert: () => {
        handle.write((ev) => {
          const evLayout = layoutOf(ev);
          let s = ev.sessions;
          for (const p of moved) {
            const card = s.find((x) => x.id === p.sessionId);
            if (!card) continue;
            if (cellKey(cardCell(card, evLayout)) !== cellKey({ col: p.space, row: p.slot }))
              continue;
            s = moveCard(s, p.sessionId, TRAY_CELL, evLayout).cards;
          }
          return s === ev.sessions ? null : { ...ev, sessions: s };
        });
      },
    });
    setNote(null);
  };

  const spaceName = (id: string) => e.spaces.find((s) => s.id === id)?.name ?? id;
  const slotName = (id: string) => e.slots.find((s) => s.id === id)?.label ?? id;

  return (
    <div className="space-y-4">
      <section aria-labelledby={`${uid}-look`} className="space-y-1">
        <h3 id={`${uid}-look`} className="text-sm font-semibold text-text">
          To look at
        </h3>
        {problems.length === 0 ? (
          <div className="flex items-center gap-3">
            {e.sessions.length > 0 && <AmrStill picture={AMR_CLEAR_ROAD} size="sm" decorative />}
            <p className="min-w-0 text-sm text-sub">
              {e.sessions.length === 0
                ? "No sessions yet: add them in the Marketplace."
                : "Every session has a place, with no clashes."}
            </p>
          </div>
        ) : (
          <ul className="ink-points space-y-0.5 text-sm text-text" style={paintedIn("warning")}>
            {problems.map((p) => (
              <li key={`${p.kind}:${p.sessionIds.join(",")}`} className="break-words">
                {p.text}
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="space-y-2">
        <Button
          ref={suggestRef}
          type="button"
          variant="outline"
          className="gap-1.5"
          onClick={() => {
            setNote(null);
            setPreview(suggestLayout(handle.read() ?? e));
          }}
        >
          <Wand2 className="h-4 w-4" aria-hidden="true" />
          Suggest a layout
        </Button>
        {preview && (
          <section
            aria-labelledby={`${uid}-preview`}
            className="space-y-2 rounded-lg border border-border bg-surface-deep p-3"
          >
            <h3 id={`${uid}-preview`} className="text-sm font-semibold text-text">
              Suggested layout
            </h3>
            {preview.placements.length === 0 ? (
              <p className="text-sm text-sub">
                Nothing to place: every session has a place, or no cell is free.
              </p>
            ) : (
              <ul className="space-y-1 text-sm text-text">
                {preview.placements.map((p) => (
                  <li key={p.sessionId} className="flex min-w-0 items-start gap-2">
                    <RoomDoor tone={paints.get(p.space)} className="h-5 w-[1.05rem]" />
                    <span className="min-w-0 break-words">
                      {quoted(titleOf(p.sessionId))}: {spaceName(p.space)}, {slotName(p.slot)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {preview.notes.length > 0 && (
              <ul className="list-disc space-y-0.5 pl-5 text-xs text-sub">
                {preview.notes.map((n) => (
                  <li key={n} className="break-words">
                    {n}
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap gap-2">
              {preview.placements.length > 0 && (
                <Button type="button" size="sm" onClick={applySuggested}>
                  Use this layout
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setPreview(null);
                  suggestRef.current?.focus();
                }}
              >
                Cancel
              </Button>
            </div>
          </section>
        )}
        {note && (
          <p role="status" className="text-sm text-sub">
            {note}
          </p>
        )}
      </div>

      <CellBoard<OpenSpaceSession>
        layout={layout}
        cards={e.sessions}
        label="Agenda"
        onChange={onMove}
        art={art}
        cardLabel={(s) => oneLine(s.text) || "Untitled session"}
        renderCard={(s) => {
          const space = spaceOf(e, s);
          const going = goingOf(s);
          const over = space?.seats !== undefined && going > space.seats;
          return (
            <>
              <p className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-sub">
                {s.owner && (
                  <span className="flex min-w-0 items-center gap-1.5">
                    <PersonBadge name={s.owner} className="h-7 w-7" />
                    <span className="min-w-0 break-words">{s.owner}</span>
                  </span>
                )}
                <span>{going} going</span>
                {space?.seats !== undefined && (
                  <span className={over ? "font-medium text-danger" : undefined}>
                    {`${seatsText(space.seats)}${over ? ", too few" : ""}`}
                  </span>
                )}
              </p>
              {space?.seats !== undefined && (
                <Meter
                  small
                  value={going}
                  max={space.seats}
                  fill={over ? "bg-danger" : undefined}
                  className="mt-1.5"
                />
              )}
            </>
          );
        }}
      />
    </div>
  );
}
