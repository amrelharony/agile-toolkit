"use client";

/**
 * Activity stream panel (Phase 32).
 *
 * Reads `whiteboardActivityLog` from the workspace store, filtered to
 * the active board. Displays a reverse-chronological list with author
 * + summary + relative timestamp. Click an entry to highlight any
 * referenced object on the canvas (future — currently just dismissed).
 *
 * The log is a rolling 200-event ring per board (see workspace-store
 * `appendWhiteboardActivity`). Persisted to localStorage.
 */

import { memo, useEffect, useMemo, useState } from "react";

// R10-deferred: render in chunks of 50 instead of mounting up to 200
// rows at once.
const ACTIVITY_INITIAL_RENDER = 50;
const ACTIVITY_RENDER_CHUNK = 50;
import { Activity } from "lucide-react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { BoardPersonBadge } from "./board-person-badge";
import { CanvasSheet } from "./canvas-sheet";

interface Props {
  boardId: string;
  onClose: () => void;
}

function ActivityStreamImpl({ boardId, onClose }: Props) {
  const log = useWorkspaceStore((s) => s.whiteboardActivityLog ?? []);
  const events = useMemo(() => {
    // Filter to this board, sort by `at` descending.
    return log
      .filter((e) => e.boardId === boardId)
      .slice()
      .sort((a, b) => b.at - a.at);
  }, [log, boardId]);
  const [renderLimit, setRenderLimit] = useState(ACTIVITY_INITIAL_RENDER);
  // R11-fix: reset only when the oldest event id changes — proxy for
  // "filter / board switched", NOT for "a new event arrived". The
  // previous reset-on-`events`-identity fired on every peer move, drag,
  // or text edit, bouncing the user back to the first 50 mid-scroll
  // and making "Load more" unreachable on a busy board.
  const oldestId = events.length > 0 ? events[events.length - 1].id : null;
  useEffect(() => {
    setRenderLimit(ACTIVITY_INITIAL_RENDER);
  }, [oldestId, boardId]);

  return (
    // The panel beside the board on wider screens; a half sheet on a phone.
    // Escape (from anywhere, as it always did), Back and the close button
    // close it (CanvasSheet), and the board keeps its selection.
    <CanvasSheet
      open
      escapeAnywhere
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      size="half"
      title={
        <>
          <Activity className="w-4 h-4 text-accent" aria-hidden="true" />
          Activity
          <span className="text-xs font-mono text-sub">{events.length}</span>
        </>
      }
      label="Board activity"
      closeLabel="Close activity stream"
      panelClassName="w-[min(18.75rem,calc(100vw-1.5rem))]"
      data-testid="activity-stream"
    >
      {events.length === 0 ? (
        <div className="p-4 text-xs text-sub italic">
          No activity yet. Drag, edit, or import to see events here.
        </div>
      ) : (
        <>
          <ul className="ink-thread px-3 py-1" aria-label="Activity events">
            {/* R10-deferred: chunk-render. The activity log can reach
                  ~200 events per board; mounting them all on every
                  open burns CPU for items the user won't scroll to.
                  Default to the most recent N + Load More. */}
            {events.slice(0, renderLimit).map((e) => (
              <li key={e.id} className="py-2.5 pl-9 text-xs [--knot:1.2rem]">
                {/* In place of the knot, which hides behind it: who it was strings these together. */}
                <span className="absolute -left-[3px] top-2 flex rounded-full bg-surface">
                  <BoardPersonBadge name={e.author} id={e.by} />
                </span>
                <div className="mb-1 flex items-baseline justify-between gap-2">
                  <span className="min-w-0 font-semibold text-text">{e.author}</span>
                  <span className="shrink-0 font-mono text-xs text-sub">{relativeTime(e.at)}</span>
                </div>
                <div className="flex items-center gap-1.5 text-sub">
                  <span className="shrink-0 rounded-[6px_4px_7px_4px/4px_7px_4px_6px] border border-sub bg-card px-1.5 font-semibold text-text first-letter:uppercase">
                    {e.kind}
                  </span>
                  <span className="min-w-0 text-text">{e.summary}</span>
                </div>
              </li>
            ))}
          </ul>
          {events.length > renderLimit && (
            <div className="p-3 text-center border-t border-border">
              <button
                type="button"
                onClick={() => setRenderLimit((n) => n + ACTIVITY_RENDER_CHUNK)}
                className="text-xs text-accent hover:text-accent underline-offset-2 hover:underline"
              >
                Load {Math.min(ACTIVITY_RENDER_CHUNK, events.length - renderLimit)} more
              </button>
              <div className="text-xs text-sub mt-1">
                Showing {renderLimit} of {events.length}
              </div>
            </div>
          )}
        </>
      )}
    </CanvasSheet>
  );
}

function relativeTime(at: number): string {
  const now = Date.now();
  const sec = Math.floor((now - at) / 1000);
  if (sec < 5) return "just now";
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const d = Math.floor(hr / 24);
  if (d < 7) return `${d}d ago`;
  // For older events, show ISO date only.
  return new Date(at).toLocaleDateString();
}

export const ActivityStream = memo(ActivityStreamImpl);
