"use client";

import { memo, useMemo, type ReactElement } from "react";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { objectWords } from "@/lib/whiteboard/object-words";
import { templateBounds } from "@/lib/whiteboard/templates";
import { isShapeVariant, shapePath } from "@/lib/whiteboard/shape-kinds";
import { onPaper, type BoardPaper } from "@/lib/whiteboard/paper-ink";
import { cn } from "@/lib/utils";
import { useBoardPaper } from "../hooks/use-board-paper";

/**
 * A template's gallery thumbnail: its objects drawn as plain boxes in an
 * SVG, as the board would show them, scaled to fit. Frames are dashed
 * outlines with their tint and name tab, stickies their colour, text a
 * line of its ink, and widgets a dark box. Decorative: the card's name
 * says what the template is.
 *
 * It sits on the board's own ground (`board-stage`), dark or light as this
 * person has their board (hooks/use-board-paper), and the ink on it follows.
 * The centred dialog on wider screens opens outside the board.
 *
 * Drawn from the objects once and kept (a WeakMap on the array), so the
 * gallery opening again, or re-rendering, redraws nothing; the built-in
 * templates' arrays are themselves kept (templatePreview).
 */

const LINE = "var(--wb-line, #475569)";
const WIDGET = "var(--wb-card, #1e293b)";

interface Drawn {
  viewBox: string;
  items: ReactElement[];
}

const drawnCache: Record<BoardPaper, WeakMap<readonly WhiteboardObject[], Drawn | null>> = {
  dark: new WeakMap(),
  light: new WeakMap(),
};

/** One object as its plain box. */
export function drawObject(o: WhiteboardObject, i: number): ReactElement | null {
  const key = `${o.id}-${i}`;
  switch (o.type) {
    case "frame":
      return (
        <g key={key}>
          <rect
            x={o.x}
            y={o.y}
            width={o.w}
            height={o.h}
            rx={8}
            fill={o.fill ?? "none"}
            stroke={LINE}
            strokeWidth={3}
            strokeDasharray="12 8"
          />
          {/* The name tab above the frame, as the board draws it. */}
          <rect
            x={o.x + 6}
            y={o.y - 24}
            width={Math.min(140, o.w * 0.5)}
            height={18}
            rx={4}
            fill={WIDGET}
          />
        </g>
      );
    case "sticky":
      return <rect key={key} x={o.x} y={o.y} width={o.w} height={o.h} rx={4} fill={o.color} />;
    case "text": {
      // One line of its ink, as long as its words would run.
      const w = Math.min(o.w, Math.max(o.fontSize, plainLength(o.content) * o.fontSize * 0.55));
      const x =
        o.align === "center" ? o.x + (o.w - w) / 2 : o.align === "right" ? o.x + o.w - w : o.x;
      const h = Math.max(4, o.fontSize * 0.6);
      return (
        <rect
          key={key}
          x={x}
          y={o.y + (Math.min(o.h, o.fontSize * 1.4) - h) / 2}
          width={w}
          height={h}
          rx={h / 2}
          fill={o.color}
          opacity={0.75}
        />
      );
    }
    case "rect":
    case "diamond":
    case "triangle":
    case "ellipse": {
      const paint = {
        fill: o.fill ?? "none",
        stroke: o.stroke ?? LINE,
        strokeWidth: Math.max(2, o.strokeWidth ?? 1),
      };
      if (o.type === "ellipse") {
        return (
          <ellipse
            key={key}
            cx={o.x + o.w / 2}
            cy={o.y + o.h / 2}
            rx={o.w / 2}
            ry={o.h / 2}
            {...paint}
          />
        );
      }
      if (isShapeVariant(o.variant) && o.type === "rect") {
        return <path key={key} d={shapePath(o.variant, o.x, o.y, o.w, o.h)} {...paint} />;
      }
      if (o.type === "rect")
        return <rect key={key} x={o.x} y={o.y} width={o.w} height={o.h} {...paint} />;
      const points =
        o.type === "diamond"
          ? [
              [o.x + o.w / 2, o.y],
              [o.x + o.w, o.y + o.h / 2],
              [o.x + o.w / 2, o.y + o.h],
              [o.x, o.y + o.h / 2],
            ]
          : [
              [o.x + o.w / 2, o.y],
              [o.x + o.w, o.y + o.h],
              [o.x, o.y + o.h],
            ];
      return <polygon key={key} points={points.map((p) => p.join(",")).join(" ")} {...paint} />;
    }
    case "table": {
      const rows = o.rows.length;
      const cols = o.rows[0]?.length ?? 0;
      return (
        <g key={key} stroke={LINE} strokeWidth={2}>
          <rect x={o.x} y={o.y} width={o.w} height={o.h} fill={WIDGET} />
          {Array.from({ length: Math.max(0, rows - 1) }, (_, r) => {
            const y = o.y + ((r + 1) * o.h) / rows;
            return <line key={`r${r}`} x1={o.x} y1={y} x2={o.x + o.w} y2={y} />;
          })}
          {Array.from({ length: Math.max(0, cols - 1) }, (_, c) => {
            const x = o.x + ((c + 1) * o.w) / cols;
            return <line key={`c${c}`} x1={x} y1={o.y} x2={x} y2={o.y + o.h} />;
          })}
        </g>
      );
    }
    case "timer":
      return (
        <g key={key}>
          <rect
            x={o.x}
            y={o.y}
            width={o.w}
            height={o.h}
            rx={12}
            fill={WIDGET}
            stroke={LINE}
            strokeWidth={2}
          />
          <circle
            cx={o.x + o.w / 2}
            cy={o.y + o.h / 2}
            r={Math.min(o.w, o.h) * 0.28}
            fill="none"
            stroke="var(--wb-ink, #e5e7eb)"
            strokeWidth={4}
          />
        </g>
      );
    case "card":
      return (
        <g key={key}>
          <rect
            x={o.x}
            y={o.y}
            width={o.w}
            height={o.h}
            rx={8}
            fill={WIDGET}
            stroke={LINE}
            strokeWidth={2}
          />
          <rect x={o.x} y={o.y} width={8} height={o.h} rx={4} fill={o.color ?? "#00f0ff"} />
        </g>
      );
    case "line":
    case "arrow":
      return (
        <line
          key={key}
          x1={o.x}
          y1={o.y}
          x2={o.x + o.w}
          y2={o.y + o.h}
          stroke={o.stroke}
          strokeWidth={Math.max(2, o.strokeWidth)}
        />
      );
    case "freehand":
      return (
        <polyline
          key={key}
          points={o.points.join(" ")}
          fill="none"
          stroke={o.stroke}
          strokeWidth={Math.max(2, o.strokeWidth)}
          // A pen's dot is a line of no length: its round ends are all of it.
          strokeLinecap="round"
        />
      );
    case "connector":
      return null;
    default:
      // A vote, kanban, mind map node, image, embed or diagram shape: a widget's box.
      return (
        <rect
          key={key}
          x={o.x}
          y={o.y}
          width={o.w}
          height={o.h}
          rx={8}
          fill={WIDGET}
          stroke={LINE}
          strokeWidth={2}
        />
      );
  }
}

/** A rich text's characters without its tags, for a line's length. */
function plainLength(html: string): number {
  return html.replace(/<[^>]*>/g, "").trim().length;
}

function draw(objects: readonly WhiteboardObject[], paper: BoardPaper): Drawn | null {
  const cache = drawnCache[paper];
  if (cache.has(objects)) return cache.get(objects) ?? null;
  const box = templateBounds(objects);
  let drawn: Drawn | null = null;
  if (box) {
    // Room around it, and above it for the frames' name tabs.
    const pad = Math.max(box.w, box.h) * 0.04;
    drawn = {
      viewBox: `${box.x - pad} ${box.y - pad - 28} ${box.w + pad * 2} ${box.h + pad * 2 + 28}`,
      items: [...onPaper(objects, paper)]
        .sort((a, b) => a.z - b.z)
        .map(drawObject)
        .filter((x): x is ReactElement => x !== null),
    };
  }
  cache.set(objects, drawn);
  return drawn;
}

/** Most objects whose words a detailed picture shows. */
const MAX_WORDS = 400;

/** What's written on `o`, and a photo's photo, over its box. */
function drawDetail(o: WhiteboardObject): ReactElement | null {
  if (o.type === "image") {
    return o.src ? (
      <image key={`d-${o.id}`} href={o.src} x={o.x} y={o.y} width={o.w} height={o.h} />
    ) : null;
  }
  if (o.type === "connector" || o.type === "frame" || o.type === "line" || o.type === "arrow") {
    return null;
  }
  const words = objectWords(o);
  if (!words) return null;
  const size = Math.max(12, Math.min(28, Math.round(o.w / 10)));
  return (
    <foreignObject key={`d-${o.id}`} x={o.x} y={o.y} width={o.w} height={o.h}>
      <div
        style={{
          padding: 8,
          fontSize: size,
          lineHeight: 1.25,
          maxHeight: "100%",
          overflow: "hidden",
          overflowWrap: "anywhere",
          color: o.type === "sticky" ? "#16202a" : "var(--text)",
        }}
      >
        {words.slice(0, 280)}
      </div>
    </foreignObject>
  );
}

export const TemplateThumbnail = memo(function TemplateThumbnail({
  objects,
  className,
  detailed = false,
}: {
  objects: readonly WhiteboardObject[];
  className?: string;
  /** With the words and the photos on it, for a picture large enough to read. */
  detailed?: boolean;
}) {
  const drawn = draw(objects, useBoardPaper());
  const details = useMemo(
    () =>
      detailed
        ? objects
            .slice(0, MAX_WORDS)
            .sort((a, b) => a.z - b.z)
            .map(drawDetail)
        : null,
    [objects, detailed]
  );
  return (
    <span
      aria-hidden="true"
      data-template-thumbnail=""
      className={cn(
        "board-stage block rounded-md border border-border bg-bg overflow-hidden",
        className
      )}
    >
      {drawn && (
        <svg
          viewBox={drawn.viewBox}
          preserveAspectRatio="xMidYMid meet"
          className="block w-full h-full"
          focusable="false"
        >
          {drawn.items}
          {details}
        </svg>
      )}
    </span>
  );
});
