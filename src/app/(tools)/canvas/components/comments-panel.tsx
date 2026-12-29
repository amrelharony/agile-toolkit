"use client";

/**
 * The board's comments as a list: what is still open, newest first, and
 * what has been resolved. A pick goes to the pin and opens its thread,
 * whose "All comments" comes back here. "I'm in" keeps the threads this
 * person has written in.
 *
 * Resolved threads' pins are off the board, so it shows what still needs
 * an answer; they show while this list is on Resolved (lib/comment-list).
 */

import { useMemo, useState } from "react";
import { CheckCircle2, MessageCircle, RotateCcw } from "lucide-react";
import { ToggleGroup } from "@/components/ui/toggle-group";
import type { WhiteboardCommentThread, WhiteboardObject } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { pinWorldPoint } from "@/lib/whiteboard/comment-pin";
import { describeObject } from "@/lib/whiteboard/search";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { useBoardViewApi } from "../hooks/use-canvas-shortcuts";
import { useCanvasAuthor } from "../lib/canvas-author";
import {
  isClosed,
  lastSaid,
  setThreadResolved,
  threadsFor,
  type CommentFilter,
} from "../lib/comment-list";
import { useCanvasStore } from "../use-canvas-store";
import { commentTime } from "./comment-drawer";
import { BoardPersonBadge } from "./board-person-badge";
import { CanvasSheet } from "./canvas-sheet";

/** The board kept round a pin a pick goes to, world px. */
const ROUND_PIN = { w: 640, h: 480 };

export function CommentsPanel({
  threads,
  objects,
  canComment,
  onClose,
}: {
  threads: readonly WhiteboardCommentThread[];
  objects: readonly WhiteboardObject[];
  /** An editor or a commenter: may resolve a thread, or reopen it. */
  canComment: boolean;
  onClose: () => void;
}) {
  const filter = useBoardChromeStore((s) => s.commentFilter);
  const setFilter = useBoardChromeStore((s) => s.setCommentFilter);
  const openCommentThread = useBoardChromeStore((s) => s.openCommentThread);
  const setTool = useCanvasStore((s) => s.setTool);
  const view = useBoardViewApi();
  const me = useCanvasAuthor();
  const [mine, setMine] = useState(false);
  const [status, setStatus] = useState("");
  const objectsById = useMemo(() => new Map(objects.map((o) => [o.id, o])), [objects]);
  const said = useMemo(() => threads.filter((t) => t.comments.length > 0), [threads]);
  const open = said.filter((t) => !isClosed(t, objectsById)).length;
  const shown = useMemo(
    () => threadsFor(said, objectsById, filter, mine ? (me?.id ?? null) : undefined),
    [said, objectsById, filter, mine, me]
  );

  return (
    <CanvasSheet
      open
      escapeAnywhere
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      size="half"
      title={
        <>
          <MessageCircle className="h-4 w-4 text-accent" aria-hidden="true" />
          Comments
        </>
      }
      label="Comments on this board"
      closeLabel="Close comments"
      data-testid="comments-panel"
      bodyClassName="p-2"
    >
      <div className="flex flex-wrap items-center gap-1.5 px-1 pb-2">
        <ToggleGroup<CommentFilter>
          label="Which comments"
          size="sm"
          value={filter}
          onValueChange={setFilter}
          options={[
            { value: "open", label: `Open ${open}` },
            { value: "resolved", label: `Resolved ${said.length - open}` },
          ]}
        />
        <button
          type="button"
          aria-pressed={mine}
          title="Only the threads you have written in"
          onClick={() => setMine(!mine)}
          className={cn(
            "ml-auto min-h-8 rounded-md border px-2.5 text-xs font-medium pointer-coarse:min-h-11",
            mine
              ? "border-accent bg-accent/15 text-text"
              : "border-border text-sub hover:border-accent/40 hover:text-text"
          )}
        >
          I’m in
        </button>
      </div>

      {shown.length === 0 ? (
        <div className="space-y-3 p-2 text-sm text-sub">
          <p>
            {mine
              ? "You haven’t written in any of these."
              : filter === "resolved"
                ? "Nothing resolved yet. A thread you resolve comes here, and its pin leaves the board."
                : said.length > 0
                  ? "Nothing open: every comment is resolved."
                  : "No comments yet. Pin one to anything on the board to ask or answer a question."}
          </p>
          {said.length === 0 && canComment && (
            <button
              type="button"
              onClick={() => {
                onClose();
                setTool("comment");
              }}
              className="inline-flex h-9 items-center gap-2 rounded-md border border-border px-3 text-text hover:bg-surface-deep pointer-coarse:h-11"
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              Add a comment
            </button>
          )}
        </div>
      ) : (
        <ul aria-label={filter === "open" ? "Open comments" : "Resolved comments"}>
          {shown.map((t) => {
            const first = t.comments[0];
            const replies = t.comments.length - 1;
            const on = t.objectId ? objectsById.get(t.objectId) : undefined;
            const gone = t.objectId !== undefined && !on;
            return (
              <li key={t.id} className="flex items-start gap-1 rounded-lg hover:bg-surface-deep">
                <button
                  type="button"
                  onClick={() => {
                    const at = pinWorldPoint(t, objectsById);
                    view?.fitRect(
                      { x: at.x - ROUND_PIN.w / 2, y: at.y - ROUND_PIN.h / 2, ...ROUND_PIN },
                      0,
                      1
                    );
                    openCommentThread(t.id);
                  }}
                  className="flex min-w-0 flex-1 items-start gap-2 rounded-lg p-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <BoardPersonBadge name={first.author} id={first.authorId} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="truncate font-semibold text-text">{first.author}</span>
                      <span className="shrink-0 font-mono text-sub">
                        {commentTime(lastSaid(t))}
                      </span>
                    </span>
                    <span className="mt-0.5 line-clamp-2 break-words text-sm text-text">
                      {first.text}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-sub">
                      {replies > 0 && `${replies} ${replies === 1 ? "reply" : "replies"}`}
                      {replies > 0 && (on || gone) && " · "}
                      {on ? describeObject(on) : gone && "On something deleted"}
                    </span>
                  </span>
                </button>
                {canComment && (
                  <button
                    type="button"
                    // Which thread: a list of bare "Resolve"s can't be told apart.
                    aria-label={`${t.resolved ? "Reopen" : "Resolve"}: ${first.text.slice(0, 80)}`}
                    title={t.resolved ? "Reopen" : "Resolve"}
                    onClick={() => {
                      setThreadResolved(t, !t.resolved);
                      setStatus(t.resolved ? "Reopened." : "Resolved. It’s in the Resolved list.");
                    }}
                    className="mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-sub hover:text-success focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent pointer-coarse:h-11 pointer-coarse:w-11"
                  >
                    {t.resolved ? (
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p role="status" className="sr-only">
        {status}
      </p>
    </CanvasSheet>
  );
}
