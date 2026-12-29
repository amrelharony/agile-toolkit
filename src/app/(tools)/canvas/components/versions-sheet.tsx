"use client";

/**
 * Earlier versions of the board (hooks/use-board-versions keeps them): a
 * list by day, each with a small picture and why it was kept. One opened
 * shows large, with what has changed since, and two ways on: put the board
 * back to it (one undo step, and the board as it was is kept first), or
 * open it as a board of its own.
 */

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ArrowLeft, CopyPlus, History, RotateCcw } from "lucide-react";
import { PIGMENT_VAR, type InkTone } from "@/lib/ink/types";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import {
  keepVersion,
  listVersions,
  openVersion,
  versionDiff,
  type BoardVersion,
} from "@/lib/whiteboard/board-versions";
import { objectWords } from "@/lib/whiteboard/object-words";
import { useBoardManagement } from "../hooks/use-board-management";
import { useOpenCanvasActions } from "../hooks/use-canvas-shortcuts";
import { CanvasSheet } from "./canvas-sheet";
import { TemplateThumbnail } from "./template-thumbnail";

const clock = (at: number) =>
  new Date(at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

/** "Today", "Yesterday", "Mon 21 Dec". */
export function dayName(at: number, now: number): string {
  const day = (t: number) => new Date(t).toDateString();
  if (day(at) === day(now)) return "Today";
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (day(at) === yesterday.toDateString()) return "Yesterday";
  return new Date(at).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

/** A version's day in a board's name: the date itself, as "Today" is wrong tomorrow. */
const dateOf = (at: number) =>
  new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short" });

/** Why a version was kept, as the list says it. */
export function reasonLine(v: Pick<BoardVersion, "why" | "gone">): string {
  if (v.why === "opened") return "As you opened it";
  if (v.why === "deleted") return `Before ${v.gone ?? "some"} were deleted`;
  if (v.why === "restored") return "Before you went back";
  return "While you worked";
}

/** A version's knot: kept as work went on, or because something was about to go. */
const WHY_TONE: Partial<Record<BoardVersion["why"], InkTone>> = {
  opened: "info",
  deleted: "danger",
  restored: "warning",
};

/** "Since then: 3 added, 1 deleted.", or that nothing has changed. */
export function sinceLine(diff: { added: number; changed: number; deleted: number }): string {
  const parts = [
    diff.added > 0 && `${diff.added} added`,
    diff.changed > 0 && `${diff.changed} changed`,
    diff.deleted > 0 && `${diff.deleted} deleted`,
  ].filter(Boolean);
  return parts.length > 0 ? `Since then: ${parts.join(", ")}.` : "The board is still like this.";
}

/** How many of the deleted notes a version names. */
const LOST_SHOWN = 6;

/** The board's boxes, drawn small. */
function VersionPicture({ version }: { version: BoardVersion }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const style = getComputedStyle(el);
    const named: Record<string, string> = {
      frame: style.getPropertyValue("--surface").trim() || "#1b2a33",
      photo: "#8b98a5",
      plain: "#8b98a5",
    };
    const line = style.getPropertyValue("--text").trim() || named.plain;
    const { boxes, colors } = version;
    ctx.clearRect(0, 0, el.width, el.height);
    if (boxes.length === 0) return;
    const x0 = Math.min(...boxes.map((b) => b[0]));
    const y0 = Math.min(...boxes.map((b) => b[1]));
    const w = Math.max(...boxes.map((b) => b[0] + b[2])) - x0;
    const h = Math.max(...boxes.map((b) => b[1] + b[3])) - y0;
    const pad = 8;
    const scale = Math.min((el.width - pad * 2) / w, (el.height - pad * 2) / h, 1);
    const left = (el.width - w * scale) / 2;
    const top = (el.height - h * scale) / 2;
    for (const [x, y, bw, bh, color] of boxes) {
      const fill = colors[color] ?? "plain";
      ctx.fillStyle = named[fill] ?? fill;
      const box = [
        left + (x - x0) * scale,
        top + (y - y0) * scale,
        Math.max(2, bw * scale),
        Math.max(2, bh * scale),
      ] as const;
      ctx.fillRect(...box);
      // The pen line round everything on the board, thinner here as all is smaller.
      ctx.globalAlpha = 0.6;
      ctx.strokeStyle = line;
      ctx.strokeRect(...box);
      ctx.globalAlpha = 1;
    }
  }, [version]);
  return (
    <canvas
      ref={ref}
      width={176}
      height={120}
      aria-hidden="true"
      className="board-stage h-[3.75rem] w-[5.5rem] shrink-0 rounded-md border border-border bg-bg"
    />
  );
}

export default function VersionsSheet({
  boardId,
  objects,
  onClose,
}: {
  boardId: string;
  objects: readonly WhiteboardObject[];
  onClose: () => void;
}) {
  const edit = useOpenCanvasActions();
  const { board, openAsBoard } = useBoardManagement();
  const [versions, setVersions] = useState<BoardVersion[] | null>(null);
  const [picked, setPicked] = useState<BoardVersion | null>(null);
  /** The picked version's objects: undefined while they load, null when they're gone. */
  const [held, setHeld] = useState<WhiteboardObject[] | null | undefined>(undefined);
  const [now] = useState(() => Date.now());
  const rows = useRef(new Map<string, HTMLButtonElement>());
  const backTo = useRef<string | null>(null);

  useEffect(() => {
    let gone = false;
    void listVersions(boardId).then((all) => {
      if (!gone) setVersions(all);
    });
    return () => {
      gone = true;
    };
  }, [boardId]);

  useEffect(() => {
    if (!picked) {
      // Back on the list: on the row it was opened from.
      if (backTo.current) rows.current.get(backTo.current)?.focus();
      backTo.current = null;
      return;
    }
    let gone = false;
    setHeld(undefined);
    void openVersion(picked.id).then((list) => {
      if (!gone) setHeld(list);
    });
    return () => {
      gone = true;
    };
  }, [picked]);

  const days = useMemo(() => {
    const out: { day: string; list: BoardVersion[] }[] = [];
    for (const v of versions ?? []) {
      const day = dayName(v.at, now);
      const last = out[out.length - 1];
      if (last?.day === day) last.list.push(v);
      else out.push({ day, list: [v] });
    }
    return out;
  }, [versions, now]);
  const diff = useMemo(() => (held ? versionDiff(held, objects) : null), [held, objects]);
  /** The words of what was on it and is gone. */
  const lost = useMemo(() => {
    const here = new Set(objects.map((o) => o.id));
    return (held ?? []).flatMap((o) => {
      if (here.has(o.id)) return [];
      const words = o.type === "connector" ? "" : objectWords(o);
      return words ? [words] : [];
    });
  }, [held, objects]);
  const same = !!diff && diff.added + diff.changed + diff.deleted === 0;
  const when = picked && `${dayName(picked.at, now)}, ${clock(picked.at)}`;

  const goBack = async () => {
    if (!picked || !held || !edit?.putBack) return;
    // What is on the board now stays findable, long after its undo is gone.
    await keepVersion(boardId, objects, "restored");
    edit.putBack(held, `Back to ${clock(picked.at)}`);
    onClose();
  };

  return (
    <CanvasSheet
      open
      escapeAnywhere
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      size="full"
      title={
        picked ? (
          <>
            <button
              type="button"
              // eslint-disable-next-line jsx-a11y/no-autofocus -- the row that was pressed is gone
              autoFocus
              onClick={() => {
                backTo.current = picked.id;
                setPicked(null);
              }}
              aria-label="Back to all versions"
              className="-ml-2 inline-flex h-9 w-9 items-center justify-center rounded-md text-sub hover:bg-surface-deep hover:text-text pointer-coarse:h-11 pointer-coarse:w-11"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            {when}
          </>
        ) : (
          <>
            <History className="h-4 w-4 text-accent" aria-hidden="true" />
            Earlier versions
          </>
        )
      }
      label="Earlier versions of this board"
      closeLabel="Close earlier versions"
      data-testid="versions-sheet"
      bodyClassName="p-2"
      footer={
        picked && held ? (
          <div className="flex flex-wrap gap-2 p-2">
            <button
              type="button"
              disabled={same || !edit?.putBack}
              onClick={() => void goBack()}
              className="flex h-9 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-md bg-accent px-3 text-sm font-semibold text-bg hover:bg-accent/90 disabled:opacity-50 pointer-coarse:h-11"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Go back to this
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                openAsBoard(
                  held,
                  `${board?.name ?? "Board"}, ${dateOf(picked.at)}, ${clock(picked.at)}`
                );
              }}
              className="flex h-9 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-md border border-border px-3 text-sm text-text hover:bg-surface-deep pointer-coarse:h-11"
            >
              <CopyPlus className="h-4 w-4" aria-hidden="true" />
              Open as a new board
            </button>
          </div>
        ) : undefined
      }
    >
      {picked ? (
        <div className="space-y-3 p-1">
          {held ? (
            <TemplateThumbnail
              detailed
              objects={held}
              className="h-[min((100dvh-var(--shell-notice-h,0px))*0.48,26rem)] w-full"
            />
          ) : (
            <div className="flex h-[min((100dvh-var(--shell-notice-h,0px))*0.48,26rem)] w-full items-center justify-center rounded-md border border-border text-sm text-sub">
              {held === null ? "This version can't be opened any more." : "Opening…"}
            </div>
          )}
          <p className="text-sm text-text" role="status">
            {diff ? sinceLine(diff) : ""}
          </p>
          {diff && !same && (
            <p className="text-sm text-sub">
              Going back changes the board for everyone on it. You can undo it, and the board as it
              is now joins this list. Comments stay.
            </p>
          )}
          {lost.length > 0 && (
            <div className="rounded-lg border border-border p-3 text-sm">
              <p className="pb-1 text-sub">Deleted since</p>
              <ul className="space-y-1 text-text">
                {lost.slice(0, LOST_SHOWN).map((words, i) => (
                  <li key={i} className="truncate">
                    {words}
                  </li>
                ))}
              </ul>
              {lost.length > LOST_SHOWN && (
                <p className="pt-1 text-sub">and {lost.length - LOST_SHOWN} more</p>
              )}
            </div>
          )}
        </div>
      ) : versions === null ? null : versions.length === 0 ? (
        <p className="p-3 text-sm text-sub">
          Nothing here yet. This browser keeps the board as you open it, every ten minutes you work
          on it, and before a lot is deleted.
        </p>
      ) : (
        <>
          {days.map(({ day, list }) => (
            <section key={day} aria-label={day}>
              <h3 className="px-2 pb-1 pt-3 text-xs font-medium text-sub">{day}</h3>
              <ol className="ink-thread">
                {list.map((v) => (
                  // The knot is level with the time it was kept at.
                  <li
                    key={v.id}
                    className="pl-6 [--knot:0.95rem]"
                    style={{ "--note": PIGMENT_VAR[WHY_TONE[v.why] ?? "accent"] } as CSSProperties}
                  >
                    <button
                      ref={(el) => {
                        if (el) rows.current.set(v.id, el);
                        else rows.current.delete(v.id);
                      }}
                      type="button"
                      onClick={() => setPicked(v)}
                      className="flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-surface-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      <VersionPicture version={v} />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-text">{clock(v.at)}</span>
                        <span className="block text-sm text-sub">{reasonLine(v)}</span>
                        <span className="block text-xs text-sub">
                          {v.count} {v.count === 1 ? "object" : "objects"}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            </section>
          ))}
          <p className="px-2 pb-1 pt-4 text-xs text-sub">
            Kept in this browser only: the last two hours, then one an hour, then one a day.
          </p>
        </>
      )}
    </CanvasSheet>
  );
}
