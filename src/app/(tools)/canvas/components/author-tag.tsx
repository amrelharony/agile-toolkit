"use client";

import { useEffect, useState, type RefObject } from "react";
import { worldToScreen, type Camera } from "@/lib/geometry/bbox";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { privateAuthor } from "@/lib/whiteboard/private-writing";
import { personName } from "../lib/board-people";
import { BOARD_Z } from "../lib/layers";
import { measureChromeInsets, type ChromeInsets } from "../hooks/use-stage-chrome-insets";
import { BAR_CORNERS, BOARD_PAPER } from "./bar-parts";

/** How long a mouse rests on a sticky before it says who wrote it, ms. */
export const AUTHOR_HOVER_MS = 600;

/** The tag's height (one line of text-xs in its pill), and its gap from the sticky's edge, px. */
const TAG_H = 22;
const TAG_GAP = 4;

/**
 * Where the tag goes for a sticky whose top-left corner is at `at` on
 * screen: over its top edge, or, with no room there under the board's
 * top chrome (the toolbar, the tag row, measured as the tag comes) or the
 * board's own edge, just inside it. Never under the tool rail.
 */
export function authorTagPlace(
  at: { x: number; y: number },
  insets: ChromeInsets
): { left: number; top: number; above: boolean } {
  const left = Math.max(at.x, insets.left + TAG_GAP);
  const above = at.y - TAG_GAP - TAG_H >= insets.top + TAG_GAP;
  return { left, top: above ? at.y - TAG_GAP : Math.max(at.y, insets.top) + TAG_GAP, above };
}

/** How the board names this person as the writer of their own sticky: "by you". */
export const AUTHOR_SELF = "you";

/**
 * Who wrote `o`, as the board names them: AUTHOR_SELF for one made under
 * `me` (this person's room id: their own, whatever their name, so a local
 * visitor's never reads "by Anonymous"), else the name its maker stamped
 * on it, else the room's name for its maker's id (lib/board-people), else
 * null. Never for a private note (private writing): who wrote what stays
 * hidden with its words, until the reveal.
 */
export function authorOf(o: WhiteboardObject, me?: string | null): string | null {
  if (privateAuthor(o) !== undefined) return null;
  if (me && o.createdBy === me) return AUTHOR_SELF;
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
  /** This person's room id: their own stickies say "by you". */
  selfId?: string | null;
}) {
  const { viewportRef, camera, objectsById, enabled, editingObjectId, selfId = null } = props;
  // The sticky rested on, and the board's chrome as the tag came.
  const [hover, setHover] = useState<{ id: string; insets: ChromeInsets } | null>(null);

  useEffect(() => {
    const el = viewportRef.current;
    setHover(null);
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
      setHover(null);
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
      if (id !== null) {
        timer = setTimeout(
          () => setHover({ id, insets: measureChromeInsets(el) }),
          AUTHOR_HOVER_MS
        );
      }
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

  if (!enabled || hover === null || hover.id === editingObjectId) return null;
  const o = objectsById.get(hover.id);
  if (!o || o.type !== "sticky") return null;
  const name = authorOf(o, selfId);
  if (!name) return null;
  const { left, top, above } = authorTagPlace(
    worldToScreen({ x: o.x, y: o.y }, camera),
    hover.insets
  );
  return (
    <div
      data-testid="author-tag"
      data-place={above ? "above" : "inside"}
      data-canvas-export-ignore="true"
      className={`pointer-events-none absolute max-w-[16rem] truncate px-2 text-xs leading-[19px] text-text ${BOARD_PAPER} ${BAR_CORNERS} ${above ? "-translate-y-full" : ""}`}
      style={{ left, top, zIndex: BOARD_Z.authorTag }}
    >
      by {name}
    </div>
  );
}
