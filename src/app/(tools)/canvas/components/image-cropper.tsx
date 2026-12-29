"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { rotateRect, type Camera, type Vec2 } from "@/lib/geometry/bbox";
import type { WhiteboardImage } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import {
  cropFrameOf,
  cropPatch,
  keepsAll,
  moveCropEdge,
  movePicture,
  wholePicture,
  type CropEdge,
  type CropFrame,
} from "@/lib/whiteboard/image-crop";
import type { ChromeInsets } from "../hooks/use-stage-chrome-insets";
import { HANDLE_DOT_COARSE, HANDLE_HIT_COARSE } from "../lib/handle-subset";
import { BOARD_Z } from "../lib/layers";
import { safeImageSrc } from "../lib/object-render-utils";
import { BAR_CORNERS, BOARD_PAPER } from "./bar-parts";
import { BAR_EDGE_MARGIN, anchorScreenY, clampBarCenterX, useElementWidth } from "./property-panel";

/** Said when the picture to crop didn't load. */
export const CROP_UNREADABLE_NOTE = "Can't crop it: the picture didn't load.";

/** The edges first and the corners over them: on a small part they overlap. */
const EDGES: { id: CropEdge; name: string; at: Vec2; cursor: string }[] = [
  { id: "n", name: "top edge", at: { x: 0.5, y: 0 }, cursor: "ns-resize" },
  { id: "e", name: "right edge", at: { x: 1, y: 0.5 }, cursor: "ew-resize" },
  { id: "s", name: "bottom edge", at: { x: 0.5, y: 1 }, cursor: "ns-resize" },
  { id: "w", name: "left edge", at: { x: 0, y: 0.5 }, cursor: "ew-resize" },
  { id: "nw", name: "top left corner", at: { x: 0, y: 0 }, cursor: "nwse-resize" },
  { id: "ne", name: "top right corner", at: { x: 1, y: 0 }, cursor: "nesw-resize" },
  { id: "se", name: "bottom right corner", at: { x: 1, y: 1 }, cursor: "nwse-resize" },
  { id: "sw", name: "bottom left corner", at: { x: 0, y: 1 }, cursor: "nesw-resize" },
];

/** A mouse's handle: the mark, and its target round it, px. */
const HANDLE_FINE = { dot: 10, hit: 20 };
const HANDLE_COARSE = { dot: HANDLE_DOT_COARSE, hit: HANDLE_HIT_COARSE };
/** How long the menu or sheet a crop was opened from may take to give focus back, ms. */
const SETTLES_MS = 600;
/** The least of a picture kept, px on screen and board px. */
const LEAST_KEPT = 24;

const ARROWS: Record<string, Vec2> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

/** A press on an edge, or on the picture (null), and where it all was then. */
interface Drag {
  pointerId: number;
  edge: CropEdge | null;
  from: Vec2;
  frame: CropFrame;
}

/**
 * Cropping a picture, over the board: all of it shows, dimmed, and the
 * part that's kept is clear, with a handle on each edge and corner.
 * Dragging the picture moves it behind that part. Enter, Done or a press
 * anywhere else keeps the crop; Esc or Cancel leaves the picture as it was.
 * Nothing is written until then, and that is one undo step.
 *
 * From the keyboard, Tab goes round the handles and the buttons, and the
 * arrow keys move the handle that has focus, or the picture (Shift for 10).
 */
export function ImageCropper({
  image,
  camera,
  size,
  isCoarse,
  chromeInsets,
  onCrop,
  onClose,
  onUnreadable,
}: {
  image: WhiteboardImage;
  camera: Camera;
  /** The board viewport's size. */
  size: { w: number; h: number };
  isCoarse: boolean;
  chromeInsets: ChromeInsets;
  onCrop: (id: string, patch: ReturnType<typeof cropPatch>) => void;
  onClose: () => void;
  /** The picture didn't load, so there's nothing to crop. */
  onUnreadable: () => void;
}) {
  // The picture as it was when its crop opened. A teammate's change to it
  // since then goes under this one, as with any edit.
  const [opened] = useState(image);
  // Its own shape: a cropped one has it, another's comes with the picture.
  const [ratio, setRatio] = useState(opened.crop?.r ?? null);
  const [frame, setFrame] = useState<CropFrame | null>(() =>
    opened.crop ? cropFrameOf(opened, opened.crop.r) : null
  );
  const [barRef, barWidth] = useElementWidth();
  const rootRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  /** Set once the crop is kept or dropped: closing does neither again. */
  const settledRef = useRef(false);

  const keep = useCallback(() => {
    if (settledRef.current) return;
    settledRef.current = true;
    if (!frame || ratio === null) return;
    const was = cropFrameOf(opened, ratio);
    const same = (Object.keys(was.kept) as (keyof typeof was.kept)[]).every(
      (k) =>
        Math.abs(was.kept[k] - frame.kept[k]) < 0.01 &&
        Math.abs(was.picture[k] - frame.picture[k]) < 0.01
    );
    if (!same) onCrop(opened.id, cropPatch(opened, frame, ratio));
  }, [frame, ratio, opened, onCrop]);
  const finish = useCallback(() => {
    keep();
    onClose();
  }, [keep, onClose]);
  const cancel = useCallback(() => {
    settledRef.current = true;
    onClose();
  }, [onClose]);

  // Taken off the board some other way (another tool picked, another
  // object opened): what's framed is kept, as an editor keeps its words.
  const latest = useRef({ keep, finish });
  latest.current = { keep, finish };
  useEffect(() => {
    settledRef.current = false;
    rootRef.current?.focus({ preventScroll: true });
    return () => latest.current.keep();
  }, []);
  // A press anywhere but here, or Tab past the buttons, ends it too; the
  // board's own presses land on the cover below. The menu or the sheet it
  // was opened from gives focus back as it closes, a moment after this
  // took it: that's taken again, or the arrow keys would go to the board.
  useEffect(() => {
    const opensAt = performance.now();
    const settling = () => performance.now() - opensAt < SETTLES_MS;
    const outside = (t: EventTarget | null) =>
      t instanceof Node && !!rootRef.current && !rootRef.current.contains(t);
    const takeFocus = () => rootRef.current?.focus({ preventScroll: true });
    const onPress = (e: PointerEvent) => {
      if (outside(e.target)) latest.current.finish();
    };
    const onFocus = (e: FocusEvent) => {
      if (settledRef.current || !outside(e.target)) return;
      if (settling()) takeFocus();
      else latest.current.finish();
    };
    const timer = window.setTimeout(() => {
      if (!settledRef.current && document.activeElement === document.body) takeFocus();
    }, SETTLES_MS);
    window.addEventListener("pointerdown", onPress, true);
    window.addEventListener("focusin", onFocus);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointerdown", onPress, true);
      window.removeEventListener("focusin", onFocus);
    };
  }, []);

  const least = Math.max(LEAST_KEPT, LEAST_KEPT / camera.zoom);
  const moveBy = (edge: CropEdge | null, from: CropFrame, by: Vec2) =>
    edge ? moveCropEdge(from, edge, by, least) : movePicture(from, by);

  const onPress = (e: React.PointerEvent, edge: CropEdge | null) => {
    e.stopPropagation();
    if (!frame || dragRef.current || (e.pointerType === "mouse" && e.button !== 0)) return;
    dragRef.current = {
      pointerId: e.pointerId,
      edge,
      from: { x: e.clientX, y: e.clientY },
      frame,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    // The pointer's way across the screen, as the picture's own axes see it.
    const rad = (-(opened.rotation ?? 0) * Math.PI) / 180;
    const dx = (e.clientX - drag.from.x) / camera.zoom;
    const dy = (e.clientY - drag.from.y) / camera.zoom;
    const by = {
      x: dx * Math.cos(rad) - dy * Math.sin(rad),
      y: dx * Math.sin(rad) + dy * Math.cos(rad),
    };
    setFrame(moveBy(drag.edge, drag.frame, by));
  };
  const onLift = (e: React.PointerEvent) => {
    if (dragRef.current?.pointerId === e.pointerId) dragRef.current = null;
  };
  const dragging = { onPointerMove: onMove, onPointerUp: onLift, onPointerCancel: onLift };

  const onKeyDown = (e: React.KeyboardEvent) => {
    // The board's keys (Delete, a tool's letter, Ctrl+Z) wait.
    e.stopPropagation();
    const target = e.target as HTMLElement;
    const edge = (target.dataset.cropEdge as CropEdge | undefined) ?? null;
    if (e.key === "Escape") {
      e.preventDefault();
      cancel();
    } else if (e.key === "Enter" && (edge || target === rootRef.current)) {
      e.preventDefault();
      finish();
    } else if (ARROWS[e.key] && frame && !target.closest("[data-board-bar]")) {
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      const by = { x: ARROWS[e.key].x * step, y: ARROWS[e.key].y * step };
      setFrame(moveBy(edge, frame, by));
    }
  };

  // On screen, from the object's middle, which it turns round.
  const zoom = camera.zoom;
  const middle = { x: opened.x + opened.w / 2, y: opened.y + opened.h / 2 };
  const onScreen = (r: { x: number; y: number; w: number; h: number }) => ({
    left: (r.x - middle.x) * zoom,
    top: (r.y - middle.y) * zoom,
    width: r.w * zoom,
    height: r.h * zoom,
  });
  const src = safeImageSrc(opened.src);
  const picture = frame && onScreen(frame.picture);
  const kept = frame && onScreen(frame.kept);
  const handle = isCoarse ? HANDLE_COARSE : HANDLE_FINE;

  // The bar goes where the picture's own was, clear of all of it.
  const around = frame
    ? rotateRect(frame.picture, opened.rotation ?? 0)
    : { x: opened.x, y: opened.y, w: opened.w, h: opened.h };
  const bar = {
    left: clampBarCenterX(
      (around.x + around.w / 2 - camera.x) * zoom,
      barWidth,
      size.w,
      BAR_EDGE_MARGIN,
      chromeInsets.left
    ),
    top: anchorScreenY(around, camera, size.h, isCoarse, chromeInsets.top).top,
  };

  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- the keys and presses of the handles inside it
    <div
      ref={rootRef}
      role="group"
      aria-label="Crop the picture. Arrow keys move it, Enter keeps the crop, Escape cancels."
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- takes focus as the crop opens, for its keys
      tabIndex={0}
      data-image-cropper=""
      data-board-control=""
      data-canvas-export-ignore="true"
      onKeyDown={onKeyDown}
      // The cover: a press beside the picture keeps the crop, and is nothing else's.
      onPointerDown={(e) => {
        e.stopPropagation();
        finish();
      }}
      onDoubleClick={(e) => e.stopPropagation()}
      className="absolute inset-0 overflow-hidden outline-none"
      style={{ zIndex: BOARD_Z.imageCrop }}
    >
      {!frame && (
        // Its own size is all this one is for.
        // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/no-noninteractive-element-interactions
        <img
          src={src}
          alt=""
          className="invisible absolute"
          onLoad={(e) => {
            const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
            if (!(w > 0 && h > 0)) return onUnreadable();
            setRatio(w / h);
            setFrame(cropFrameOf(opened, w / h));
          }}
          onError={onUnreadable}
        />
      )}
      {picture && kept && (
        <div
          className="absolute h-0 w-0"
          style={{
            left: (middle.x - camera.x) * zoom,
            top: (middle.y - camera.y) * zoom,
            transform: opened.rotation ? `rotate(${opened.rotation}deg)` : undefined,
          }}
        >
          {/* The arrow keys move it too, and Enter keeps the crop (the group's keys). */}
          {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
          <div
            data-crop-picture=""
            onPointerDown={(e) => onPress(e, null)}
            onDoubleClick={finish}
            {...dragging}
            className="absolute cursor-move touch-none bg-black"
            style={picture}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              alt=""
              draggable={false}
              className="pointer-events-none block h-full w-full max-w-none opacity-40"
            />
          </div>
          <div
            data-crop-kept=""
            className="pointer-events-none absolute overflow-hidden outline outline-2 outline-accent"
            style={kept}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              alt=""
              draggable={false}
              className="absolute block max-w-none"
              style={{
                left: picture.left - kept.left,
                top: picture.top - kept.top,
                width: picture.width,
                height: picture.height,
              }}
            />
          </div>
          {EDGES.map(({ id, name, at, cursor }) => (
            <button
              key={id}
              type="button"
              data-crop-edge={id}
              aria-label={`Crop: ${name}`}
              title="Drag, or press the arrow keys"
              onPointerDown={(e) => onPress(e, id)}
              {...dragging}
              className="absolute flex touch-none items-center justify-center border-0 bg-transparent p-0"
              style={{
                left: kept.left + kept.width * at.x - handle.hit / 2,
                top: kept.top + kept.height * at.y - handle.hit / 2,
                width: handle.hit,
                height: handle.hit,
                cursor,
              }}
            >
              <span
                aria-hidden="true"
                className="rounded-sm border-2 border-accent bg-white"
                style={{ width: handle.dot, height: handle.dot }}
              />
            </button>
          ))}
        </div>
      )}
      <div
        ref={barRef}
        role="group"
        aria-label="Crop"
        data-board-bar=""
        onPointerDown={(e) => e.stopPropagation()}
        className={cn(
          "absolute flex w-max -translate-x-1/2 items-center gap-0.5 px-1.5 py-0.5",
          BAR_CORNERS,
          BOARD_PAPER
        )}
        style={bar}
      >
        <CropButton
          label="Reset"
          title="Show the whole picture"
          disabled={!frame || keepsAll(frame)}
          onPress={() => frame && setFrame(wholePicture(frame))}
        />
        <CropButton label="Cancel" title="Leave it as it was (Esc)" onPress={cancel} />
        <CropButton label="Done" title="Keep the crop (Enter)" main onPress={finish} />
      </div>
    </div>
  );
}

function CropButton({
  label,
  title,
  main = false,
  disabled = false,
  onPress,
}: {
  label: string;
  title: string;
  main?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onPress}
      className={cn(
        "h-7 shrink-0 rounded px-2.5 text-xs font-medium transition-colors disabled:opacity-40 pointer-coarse:h-11 pointer-coarse:px-4 pointer-coarse:text-sm",
        main
          ? "bg-accent/20 text-accent hover:bg-accent/15"
          : "text-text/85 enabled:hover:bg-surface-deep enabled:hover:text-text"
      )}
    >
      {label}
    </button>
  );
}
