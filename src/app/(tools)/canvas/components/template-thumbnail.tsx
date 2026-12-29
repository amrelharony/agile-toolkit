"use client";

import { memo, useMemo, type ReactElement } from "react";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { objectWords } from "@/lib/whiteboard/object-words";
import { templateBounds } from "@/lib/whiteboard/templates";
import { hiddenTopics } from "@/lib/whiteboard/mind-map-layout";
import { onPaper, type BoardPaper } from "@/lib/whiteboard/paper-ink";
import { tableFractions } from "@/lib/whiteboard/table-look";
import { cn } from "@/lib/utils";
import { useBoardPaper } from "../hooks/use-board-paper";
import { drawSmall, tabBox, type Box } from "./small-picture";

/**
 * A template's gallery thumbnail, and a board's in the list of boards: its
 * objects as the board shows them, scaled to fit (small-picture). Decorative:
 * the card's name says what the template is.
 *
 * It sits on the board's own ground (`board-stage`), dark or light as this
 * person has their board (hooks/use-board-paper), and the ink on it follows.
 * The centred dialog on wider screens opens outside the board.
 *
 * Drawn from the objects once and kept (a WeakMap on the array), so the
 * gallery opening again, or re-rendering, redraws nothing; the built-in
 * templates' arrays are themselves kept (templatePreview).
 */

interface Drawn {
  viewBox: string;
  items: ReactElement[];
  /** The board px that one px of the picture is. */
  u: number;
}

type Kept = WeakMap<readonly WhiteboardObject[], Drawn | null>;
const drawnCache: Record<`${BoardPaper}-${"small" | "large"}`, Kept> = {
  "dark-small": new WeakMap(),
  "dark-large": new WeakMap(),
  "light-small": new WeakMap(),
  "light-large": new WeakMap(),
};

/** The picture's size each is drawn for, px: a card's in the gallery, and a version's. */
const SIZES = { small: [150, 92], large: [480, 300] } as const;

function draw(
  objects: readonly WhiteboardObject[],
  paper: BoardPaper,
  size: keyof typeof SIZES
): Drawn | null {
  const cache = drawnCache[`${paper}-${size}`];
  if (cache.has(objects)) return cache.get(objects) ?? null;
  const box = templateBounds(objects);
  let drawn: Drawn | null = null;
  if (box) {
    // Room around it, and above it for the frames' name tabs.
    const pad = Math.max(box.w, box.h) * 0.04;
    const u = Math.max((box.w + pad * 2) / SIZES[size][0], (box.h + pad * 2) / SIZES[size][1]);
    const above = Math.max(28, u * 4);
    drawn = {
      viewBox: `${box.x - pad} ${box.y - pad - above} ${box.w + pad * 2} ${box.h + pad * 2 + above}`,
      // A large one has the words themselves (drawDetail).
      items: drawSmall(objects, { paper, u, words: size === "small" }),
      u,
    };
  }
  cache.set(objects, drawn);
  return drawn;
}

/** Most objects whose words a detailed picture shows, and most cells of one table. */
const MAX_WORDS = 400;
const MAX_CELLS = 80;

interface Words {
  text: string;
  box: Box;
  size: number;
  color?: string;
  /** In the middle of its box, or from its top left corner. */
  middle?: boolean;
}

/** What's written on `o`, where the board writes it; a table's by the cell. */
function wordsOn(o: WhiteboardObject, u: number): Words[] {
  const text = objectWords(o);
  if (o.type === "table") {
    const shares = tableFractions(o);
    const h = o.h / Math.max(1, o.rows.length);
    if (o.rows.length * shares.length > MAX_CELLS) return [];
    let x = o.x;
    return shares.flatMap((share, c) => {
      const w = share * o.w;
      const cells = o.rows.map((row, r) => ({
        text: row[c]?.trim() ?? "",
        box: { x, y: o.y + r * h, w, h },
        size: 13,
      }));
      x += w;
      return cells.filter((cell) => cell.text);
    });
  }
  if (!text) return [];
  const size = Math.max(12, Math.min(28, Math.round(o.w / 10)));
  const part = (from: number, share: number): Box => ({
    ...o,
    y: o.y + o.h * from,
    h: o.h * share,
  });
  switch (o.type) {
    case "connector":
    case "line":
    case "arrow":
      return [];
    case "frame":
    case "kanban": {
      const tab = tabBox(o, u);
      return [{ text, box: tab, size: Math.round(tab.h * 0.5), middle: true }];
    }
    case "sticky":
      return [{ text, box: o, size, color: o.textColor ?? "#0b0f17" }];
    case "text":
      return [{ text, box: o, size: o.fontSize, color: o.color }];
    case "diagramShape":
      return [{ text, box: part(0.64, 0.36), size: 12, middle: true }];
    // Under the clock's face, which ends at 0.82 of its height (small-picture).
    case "timer":
      return [{ text, box: part(0.82, 0.18), size: 12, middle: true }];
    case "voting":
      return [{ text, box: part(0, 0.4), size: Math.min(size, 16) }];
    case "card":
      return [{ text, box: { ...o, y: o.y + 8, h: o.h - 8 }, size: Math.min(size, 16) }];
    case "mindMapNode":
      return [{ text, box: o, size: 13, middle: true }];
    default:
      return [
        {
          text,
          box: o,
          size: Math.min(size, 18),
          color: "contentColor" in o ? o.contentColor : undefined,
          middle: true,
        },
      ];
  }
}

/** What's written on `o`, and a photo's photo, over its drawing. */
function drawDetail(o: WhiteboardObject, u: number): ReactElement | null {
  if (o.type === "image") {
    return o.src ? (
      <image key={`d-${o.id}`} href={o.src} x={o.x} y={o.y} width={o.w} height={o.h} />
    ) : null;
  }
  const words = wordsOn(o, u);
  if (words.length === 0) return null;
  return (
    <g
      key={`d-${o.id}`}
      transform={o.rotation ? `rotate(${o.rotation} ${o.x + o.w / 2} ${o.y + o.h / 2})` : undefined}
    >
      {words.map(({ text, box, size, color, middle }, i) => (
        <foreignObject key={i} x={box.x} y={box.y} width={box.w} height={box.h}>
          <div
            style={{
              padding: middle ? "0 6px" : o.type === "text" ? 0 : 8,
              height: middle ? "100%" : undefined,
              display: middle ? "flex" : undefined,
              alignItems: "center",
              justifyContent: "center",
              textAlign: middle ? "center" : undefined,
              fontSize: size,
              lineHeight: 1.25,
              maxHeight: "100%",
              overflow: "hidden",
              overflowWrap: "anywhere",
              color: color ?? "var(--text)",
            }}
          >
            {text.slice(0, 280)}
          </div>
        </foreignObject>
      ))}
    </g>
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
  const paper = useBoardPaper();
  const drawn = draw(objects, paper, detailed ? "large" : "small");
  const u = drawn?.u ?? 1;
  const details = useMemo(() => {
    if (!detailed) return null;
    const folded = hiddenTopics(objects).ids;
    return [...onPaper(objects.slice(0, MAX_WORDS), paper)]
      .filter((o) => !folded.has(o.id))
      .sort((a, b) => a.z - b.z)
      .map((o) => drawDetail(o, u));
  }, [objects, detailed, paper, u]);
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
