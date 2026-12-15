"use client";

import { useEffect, useState, type RefObject } from "react";
import { worldToScreen, type Camera } from "@/lib/geometry/bbox";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { personName } from "../lib/board-people";
import { BOARD_Z } from "../lib/layers";

/** How long a mouse rests on a sticky before it says who wrote it, ms. */
export const AUTHOR_HOVER_MS = 600;

/**
 * Who wrote `o`, as the board names them: the name its maker stamped on
 * it, else the room's name for its maker's id (lib/board-people), else
 * null.
 */
export function authorOf(o: WhiteboardObject): string | null {
  const stamped = o.createdByName?.trim();
  if (stamped) return stamped;
  return o.createdBy ? personName(o.createdBy) : null;
}

/** The sticky under a pointer event, by id. */
function stickyUnder(e: Event): string | null {
  const t = e.target;
  if (!(t instanceof Element)) return null;
  const el = t.closest<HTMLElement>('[data-canvas-object-kind="sticky"]');
  return el?.dataset.canvasObjectId ?? null;
}

/**
 * Who wrote a sticky, with a mouse: rest on one for AUTHOR_HOVER_MS and a
 * tag over its top edge says "by Sam". One tag for the board, in screen
 * space, listening on the viewport: no object gets a prop or a handler of
 * its own (render-isolation), and the board doesn't re-render as the
 * mouse moves. A press, a drag or the wheel takes it away. A phone says
 * it in the selection's status instead (lib/pick-status).
 *
 * Off (`enabled` false) where the board hides authors (the owner's "Show
 * who wrote stickies", private writing: the board session's
 * authorsShown), while presenting, and for the sticky being edited.
 */
export function AuthorTag(props: {
  viewportRef: RefObject<HTMLDivElement | null>;
  camera: Camera;
  objectsById: ReadonlyMap<string, WhiteboardObject>;
  enabled: boolean;
  editingObjectId: string | null;
}) {
  const { viewportRef, camera, objectsById, enabled, editingObjectId } = props;
  const [hoverId, setHoverId] = useState<string | null>(null);

  useEffect(() => {
    const el = viewportRef.current;
    setHoverId(null);
    if (!el || !enabled) return;
    let over: string | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const stop = () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    };
    const drop = () => {
      stop();
      over = null;
      setHoverId(null);
    };
    const onMove = (e: PointerEvent) => {
      // A mouse resting, no button down: a finger or a pen has no hover.
      if (e.pointerType !== "mouse" || e.buttons !== 0) {
        drop();
        return;
      }
      const id = stickyUnder(e);
      if (id === over) return;
      drop();
      over = id;
      if (id !== null) timer = setTimeout(() => setHoverId(id), AUTHOR_HOVER_MS);
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", drop);
    el.addEventListener("pointerdown", drop);
    el.addEventListener("wheel", drop, { passive: true });
    return () => {
      stop();
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", drop);
      el.removeEventListener("pointerdown", drop);
      el.removeEventListener("wheel", drop);
    };
  }, [viewportRef, enabled]);

  if (!enabled || hoverId === null || hoverId === editingObjectId) return null;
  const o = objectsById.get(hoverId);
  if (!o || o.type !== "sticky") return null;
  const name = authorOf(o);
  if (!name) return null;
  const at = worldToScreen({ x: o.x, y: o.y }, camera);
  return (
    <div
      data-testid="author-tag"
      data-canvas-export-ignore="true"
      className="pointer-events-none absolute max-w-[16rem] -translate-y-full truncate rounded-full border border-border bg-card/95 px-2 py-0.5 text-xs text-text shadow-lg backdrop-blur-sm"
      style={{ left: at.x, top: at.y - 4, zIndex: BOARD_Z.authorTag }}
    >
      by {name}
    </div>
  );
}
