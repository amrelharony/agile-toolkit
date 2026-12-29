"use client";

import { useMemo, useRef } from "react";
import { Copy } from "lucide-react";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import {
  isShapeObject,
  shapeKindDef,
  shapeKindOf,
  type ShapeKindId,
} from "@/lib/whiteboard/shape-kinds";
import type { DropKind } from "../hooks/use-connected-next";
import { BOARD_Z } from "../lib/layers";
import { isFlowBox } from "../lib/next-shape";
import { BAR_CORNERS, BOARD_PAPER } from "./bar-parts";
import { useBoardPortal } from "./board-portal-host";
import { ShapeIcon } from "./shape-icon";
import { ArrowMark, StickyMark } from "./tool-marks";

const KINDS: readonly ShapeKindId[] = ["rect", "rounded", "ellipse", "diamond", "pill"];

const TILE =
  "flex h-9 w-9 items-center justify-center rounded text-text hover:bg-surface-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent pointer-coarse:h-11 pointer-coarse:w-11";

/**
 * What a connector let go on bare board goes to: one like its source
 * first, the usual shapes, a sticky, or nothing: just an arrow to there.
 * A pick puts it there, joined;
 * Escape or a press elsewhere leaves nothing behind.
 */
export function ConnectorDropMenu({
  source,
  at,
  onPick,
  onClose,
}: {
  source: WhiteboardObject | undefined;
  /** Where it was let go, on the page (client px). */
  at: { clientX: number; clientY: number };
  onPick: (kind: DropKind) => void;
  /** Closed with nothing picked. */
  onClose: () => void;
}) {
  const host = useBoardPortal();
  const first = useRef<HTMLButtonElement>(null);
  const anchor = useMemo(
    () => ({
      current: { getBoundingClientRect: () => new DOMRect(at.clientX, at.clientY, 0, 0) },
    }),
    [at.clientX, at.clientY]
  );
  // The shape it comes from is first already, as the same again.
  const own = isShapeObject(source) ? shapeKindOf(source) : null;
  const same = isFlowBox(source)
    ? source.type === "sticky"
      ? "Another sticky"
      : own
        ? `Another ${shapeKindDef(own).label.toLowerCase()}`
        : "Another like it"
    : null;
  return (
    <Popover open onOpenChange={(open) => !open && onClose()}>
      <PopoverAnchor virtualRef={anchor} />
      <PopoverContent
        container={host}
        side="right"
        align="center"
        sideOffset={8}
        collisionPadding={8}
        aria-label="Add what it connects to"
        data-testid="connector-drop-menu"
        data-canvas-export-ignore="true"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          first.current?.focus();
        }}
        // Focus is the new object's editor's, or the board's (its caller's to say).
        onCloseAutoFocus={(e) => e.preventDefault()}
        className={`flex w-auto flex-wrap gap-0.5 p-1 ${BAR_CORNERS} ${BOARD_PAPER}`}
        style={{ zIndex: BOARD_Z.barPopover }}
      >
        {same && (
          <button
            ref={first}
            type="button"
            className={TILE}
            aria-label={same}
            title={same}
            onClick={() => onPick("same")}
          >
            {own ? (
              <ShapeIcon kind={own} className="h-5 w-5 text-accent" />
            ) : source?.type === "sticky" ? (
              <StickyMark className="h-5 w-5 text-accent" aria-hidden="true" />
            ) : (
              <Copy className="h-5 w-5 text-accent" aria-hidden="true" />
            )}
          </button>
        )}
        {KINDS.filter((k) => k !== own).map((k, i) => (
          <button
            key={k}
            ref={!same && i === 0 ? first : undefined}
            type="button"
            className={TILE}
            aria-label={shapeKindDef(k).label}
            title={shapeKindDef(k).label}
            onClick={() => onPick(k)}
          >
            <ShapeIcon kind={k} className="h-5 w-5" />
          </button>
        ))}
        {source?.type !== "sticky" && (
          <button
            type="button"
            className={TILE}
            aria-label="Sticky"
            title="Sticky"
            onClick={() => onPick("sticky")}
          >
            <StickyMark className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          className={TILE}
          aria-label="Just an arrow"
          title="Just an arrow to here"
          onClick={() => onPick("arrow")}
        >
          <ArrowMark className="h-5 w-5" aria-hidden="true" />
        </button>
      </PopoverContent>
    </Popover>
  );
}
