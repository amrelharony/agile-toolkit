"use client";

import { useEffect, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { anchorMidpoint } from "@/lib/geometry/anchors";
import type { Camera, Vec2 } from "@/lib/geometry/bbox";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { objectIdOf } from "../lib/board-hit-test";
import { drawnTurn } from "../lib/turn";
import { screenBox } from "../lib/handle-subset";
import { BOARD_Z } from "../lib/layers";
import type { Side } from "../lib/next-shape";

/** How far out of the object's edge a dot's centre stands, px: a press on the object never hits it. */
const DOT_OUT = 11;
/** A dot's pressable box, px. */
const DOT_SIZE = 18;
/** How far from the object the pointer keeps its dots, px. */
const KEEP = DOT_OUT + DOT_SIZE / 2 + 4;
/** The least an object is on screen, px, to have dots. */
const MIN_SIDE = 40;

const SIDES: readonly Side[] = ["top", "right", "bottom", "left"];
const NORMAL: Readonly<Record<Side, Vec2>> = {
  top: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};

/**
 * The four dots beside the object a mouse is over: pull one to another
 * object to connect the two from that side, with no tool to pick first.
 * A mouse's only (a finger has the Connector tool), out of the Tab order
 * (the keyboard's way is Mod+Arrow), and none for a turned object, whose
 * connectors still join its unturned box.
 *
 * The pointer is followed on the board itself, so only this draws again
 * as it moves.
 */
export function ConnectionDots({
  viewportRef,
  camera,
  objectsById,
  canPull,
  onPull,
}: {
  viewportRef: RefObject<HTMLElement | null>;
  camera: Camera;
  objectsById: ReadonlyMap<string, WhiteboardObject>;
  /** Whether an object gets dots now (the tool, the selection). */
  canPull: (o: WhiteboardObject) => boolean;
  /** A press on a dot: the board's pointer machine takes it from there. */
  onPull: (e: ReactPointerEvent, id: string, side: Side) => void;
}) {
  const [over, setOver] = useState<string | null>(null);
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.buttons !== 0) return;
      if (e.target instanceof Element && e.target.closest("[data-connection-dot]")) return;
      const hit = objectIdOf(e.target);
      const o = hit ? objectsById.get(hit) : undefined;
      if (o && canPull(o)) {
        setOver(o.id);
        return;
      }
      setOver((was) => {
        const kept = was ? objectsById.get(was) : undefined;
        if (!kept) return null;
        const board = el.getBoundingClientRect();
        const b = screenBox(kept, camera);
        const x = e.clientX - board.left;
        const y = e.clientY - board.top;
        const near =
          x >= b.x - KEEP && x <= b.x + b.w + KEEP && y >= b.y - KEEP && y <= b.y + b.h + KEEP;
        return near ? was : null;
      });
    };
    const onLeave = () => setOver(null);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    return () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
    };
  }, [viewportRef, camera, objectsById, canPull]);

  const o = over ? objectsById.get(over) : undefined;
  if (!o || !canPull(o)) return null;
  const box = screenBox(o, camera);
  if (box.w < MIN_SIDE || box.h < MIN_SIDE || drawnTurn(o) % 360 !== 0) return null;
  return (
    <>
      {SIDES.map((side) => {
        const mid = anchorMidpoint(box, side);
        return (
          <div
            key={side}
            role="presentation"
            title="Drag to connect"
            data-connection-dot={side}
            data-canvas-export-ignore="true"
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.stopPropagation();
              onPull(e, o.id, side);
            }}
            className="group absolute flex cursor-crosshair items-center justify-center"
            style={{
              left: mid.x + NORMAL[side].x * DOT_OUT - DOT_SIZE / 2,
              top: mid.y + NORMAL[side].y * DOT_OUT - DOT_SIZE / 2,
              width: DOT_SIZE,
              height: DOT_SIZE,
              zIndex: BOARD_Z.handles,
            }}
          >
            <span className="h-2 w-2 rounded-full border-[1.5px] border-accent bg-surface transition-transform group-hover:scale-150 group-hover:bg-accent motion-reduce:transition-none" />
          </div>
        );
      })}
    </>
  );
}
