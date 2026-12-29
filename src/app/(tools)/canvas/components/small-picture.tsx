import type { ReactElement, SVGProps } from "react";
import { routeConnector } from "@/lib/geometry/path-routing";
import type { WhiteboardMindMapNode, WhiteboardObject } from "@/lib/stores/workspace-types";
import { diagramKind } from "@/lib/whiteboard/diagram-kinds";
import { hiddenTopics, mindMapEdges } from "@/lib/whiteboard/mind-map-layout";
import { objectWords } from "@/lib/whiteboard/object-words";
import { inkOnLight, onPaper, type BoardPaper } from "@/lib/whiteboard/paper-ink";
import { opacityOf, shapeKindOf, shapePath } from "@/lib/whiteboard/shape-kinds";
import { cellColor, tableFractions } from "@/lib/whiteboard/table-look";
import { KANBAN_HEADER_PX } from "../lib/kanban-columns";
import { diagramArt, embedLook } from "../lib/object-art";
import {
  BUBBLE_CORNERS,
  CARD_CORNERS,
  NOTE_INK,
  SHEET_CORNERS,
  boxPath,
  connectorInk,
  folderPath,
  inkMix,
  limbPath,
  lineInk,
} from "../lib/object-ink";
import { PEN } from "./objects/drawn-parts";

/**
 * A board drawn a few cm wide: each object where it stands and as large as it
 * is, in its own colour, with the pen of the board itself. What makes a kind
 * known at that size (a note's turned corner, a frame's tab, an arrow's head)
 * is drawn larger than its scale, by `u`: the board px one px of the picture is.
 *
 * An object is a handful of nodes at most, and one in a full board, where the
 * marks would be specks.
 */

/** More objects than this, and each is only its outline and its colour. */
const FULL = 250;

const CARD = "var(--card)";
const TEXT = "var(--text)";
const paint = (tone: string, share: number) => inkMix(`var(--pigment-${tone})`, CARD, share);

/** A pen line as wide on the page whatever the scale. */
const pen = (color: string, width = 1.1): SVGProps<SVGPathElement> => ({
  stroke: color,
  strokeWidth: width,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  vectorEffect: "non-scaling-stroke",
});

const n = (v: number) => Math.round(v * 10) / 10;

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * `words` as a hand's strokes in `box`: a stroke to a word, as long as the word
 * is, in lines `size` high, and as many lines as the box holds.
 */
function written(
  words: string,
  box: Box,
  size: number,
  { u, side = "left" }: { u: number; side?: "left" | "center" | "right" }
): string {
  // Lines closer than this would run into one.
  const f = Math.max(size, u * 2);
  const [letter, gap, pitch] = [f * 0.5, f * 0.55, f * 1.45];
  const most = Math.max(1, Math.min(4, Math.floor((box.h + pitch - f) / pitch)));
  if (box.w < f || !words) return "";
  const lines: [from: number, to: number][][] = [[]];
  let at = 0;
  for (const word of words.split(" ", 40)) {
    let len = Math.min(box.w, Math.max(letter, word.length * letter));
    if (at > 0 && at + len > box.w) {
      if (lines.length === most) break;
      lines.push([]);
      at = 0;
    }
    len = Math.min(len, box.w - at);
    lines[lines.length - 1].push([at, at + len]);
    at += len + gap;
  }
  const high = f * 0.24;
  return lines
    .map((line, i) => {
      const end = line[line.length - 1]?.[1] ?? 0;
      const x =
        box.x + (side === "center" ? (box.w - end) / 2 : side === "right" ? box.w - end : 0);
      const y = box.y + f * 0.6 + i * pitch;
      return line
        .map(([from, to]) => {
          const start = `M${n(x + from)} ${n(y)}`;
          const turns = Math.min(12, Math.round((to - from) / (letter * 1.1)));
          // Too small to see a letter in: a stroke.
          if (high < u * 0.9 || turns < 2) return `${start}H${n(x + to)}`;
          const step = (to - from) / turns;
          return `${start}q${n(step / 2)} ${n(-high)} ${n(step)} 0${`t${n(step)} 0`.repeat(turns - 1)}`;
        })
        .join("");
    })
    .join("");
}

/** The tab a frame's or a kanban's name stands on, standing on its top edge. */
export function tabBox(o: Box & { label?: string }, u: number): Box {
  const h = Math.min(Math.max(24, u * 4.5), Math.max(24, o.h * 0.3));
  const letters = o.label?.trim().length ?? 0;
  const w = Math.min(o.w * 0.7, Math.max(h * 1.8, letters * h * 0.36 + h));
  return { x: o.x + u * 1.5, y: o.y - h, w, h };
}

/** The name on that tab: words are drawn over a large picture, so there it is only the tab. */
const drawTab = (o: Box & { label?: string }, tone: string, s: Scene): ReactElement | null => {
  if (!o.label?.trim()) return null;
  const tab = tabBox(o, s.u);
  return (
    <>
      <path
        data-small="tab"
        d={folderPath(tab.x, tab.y, tab.w, tab.h)}
        fill={paint(tone, 0.36)}
        {...pen(PEN)}
      />
      {s.marks && s.words && (
        <path
          d={`M${n(tab.x + tab.h * 0.45)} ${n(o.y - tab.h * 0.42)}h${n(tab.w - tab.h * 1.1)}`}
          fill="none"
          {...pen(TEXT)}
        />
      )}
    </>
  );
};

/** The words of `o`, unless the note is still private. */
const wordsOf = (o: WhiteboardObject) =>
  o.type === "sticky" && o.privateBy !== undefined ? "" : objectWords(o);

interface Scene {
  u: number;
  paper: BoardPaper;
  /** With the marks inside an object, and the words on it. */
  marks: boolean;
  words: boolean;
  byId: ReadonlyMap<string, WhiteboardObject>;
}

/** What stands in `o`'s place: null for a line whose ends are gone. */
function drawOne(o: WhiteboardObject, s: Scene): ReactElement | null {
  const { u } = s;
  const least = Math.min(Math.abs(o.w), Math.abs(o.h));
  const inside = (by: number): Box => ({
    x: o.x + by,
    y: o.y + by,
    w: o.w - by * 2,
    h: o.h - by * 2,
  });
  /** Its words, once they are in sight. */
  const says = (box: Box, size: number, color: string, side: "left" | "center" = "left") => {
    const d = s.marks && s.words ? written(wordsOf(o), box, size, { u, side }) : "";
    return d ? <path d={d} fill="none" {...pen(color)} /> : null;
  };

  switch (o.type) {
    case "frame":
      return (
        <>
          <path
            data-small="frame"
            d={boxPath(o.x, o.y, o.w, o.h, SHEET_CORNERS)}
            fill={o.fill ?? inkMix(TEXT, "transparent", 0.05)}
            {...pen(PEN)}
          />
          {drawTab(o, "warning", s)}
        </>
      );
    case "sticky": {
      const words = o.textColor ?? "#0b0f17";
      const ink = inkMix(words, o.color, NOTE_INK);
      const fold = s.marks ? Math.min(least * 0.3, Math.max(12, u * 3.2)) : 0;
      const [left, foot] = [o.x, o.y + o.h];
      return (
        <>
          <path
            data-small="sticky"
            d={`M${n(left)} ${n(o.y)}H${n(left + o.w)}V${n(foot)}H${n(left + fold)}L${n(left)} ${n(foot - fold)}Z`}
            fill={o.color}
            {...pen(ink, 1)}
          />
          {fold > u && (
            <path
              d={`M${n(left)} ${n(foot - fold)}L${n(left + fold)} ${n(foot - fold)}V${n(foot)}Z`}
              fill={inkMix(ink, o.color, 0.4)}
              {...pen(ink, 0.9)}
            />
          )}
          {says(
            { x: o.x + o.w * 0.12, y: o.y + o.h * 0.14, w: o.w * 0.76, h: o.h * 0.6 },
            Math.min(22, least * 0.14),
            inkMix(words, o.color, 0.8)
          )}
        </>
      );
    }
    case "text": {
      const d = s.words
        ? written(objectWords(o), { ...o, h: Math.max(o.h, 1) }, o.fontSize, {
            u,
            side: o.align,
          })
        : "";
      return d ? (
        <path
          data-small="text"
          d={d}
          fill="none"
          {...pen(o.color, Math.min(2, Math.max(1.1, (o.fontSize * 0.13) / u)))}
        />
      ) : null;
    }
    case "rect":
    case "diamond":
    case "triangle":
    case "ellipse":
      return (
        <g opacity={opacityOf(o)}>
          <path
            d={shapePath(shapeKindOf(o), o.x, o.y, o.w, o.h)}
            fill={o.fill ?? "none"}
            strokeDasharray={o.dashed ? "4 3" : undefined}
            {...pen(
              o.stroke ?? "var(--wb-line, #94a3b8)",
              Math.max(1.1, Math.min(4, (o.strokeWidth ?? 1) / u))
            )}
          />
          {says(
            { x: o.x + o.w * 0.18, y: o.y + o.h * 0.36, w: o.w * 0.64, h: o.h * 0.4 },
            Math.min(18, least * 0.2),
            o.contentColor ?? TEXT,
            "center"
          )}
        </g>
      );
    case "table": {
      const rows = o.rows.length;
      const shares = tableFractions(o);
      const high = o.h / Math.max(1, rows);
      const edges = shares.reduce((at, share) => [...at, at[at.length - 1] + share * o.w], [o.x]);
      const line = o.borderColor ?? PEN;
      const cells = s.marks && rows * shares.length <= 150 ? o.rows : [];
      const strokes = cells
        .flatMap((row, r) =>
          row.map((cell, c) =>
            cell.trim() && s.words && c < shares.length
              ? written(
                  cell.trim(),
                  {
                    x: edges[c] + u * 1.5,
                    y: o.y + r * high + high * 0.5 - Math.max(8, u * 1.2),
                    w: shares[c] * o.w - u * 3,
                    h: 1,
                  },
                  14,
                  { u }
                )
              : ""
          )
        )
        .join("");
      return (
        <>
          <path
            data-small="table"
            d={boxPath(o.x, o.y, o.w, o.h, CARD_CORNERS)}
            fill={CARD}
            {...pen(line)}
          />
          {o.headerRow !== false && rows > 0 && (
            <path
              d={`M${n(o.x)} ${n(o.y)}h${n(o.w)}v${n(high)}h${n(-o.w)}Z`}
              fill={paint("info", 0.3)}
            />
          )}
          {cells.flatMap((row, r) =>
            row.map((_, c) => {
              const color = cellColor(o, { row: r, col: c });
              return color && c < shares.length ? (
                <path
                  key={`${r}-${c}`}
                  d={`M${n(edges[c])} ${n(o.y + r * high)}h${n(shares[c] * o.w)}v${n(high)}h${n(-shares[c] * o.w)}Z`}
                  fill={color}
                />
              ) : null;
            })
          )}
          <path
            data-small="rules"
            d={
              Array.from(
                { length: Math.max(0, rows - 1) },
                (_, r) => `M${n(o.x)} ${n(o.y + (r + 1) * high)}h${n(o.w)}`
              ).join("") +
              edges
                .slice(1, -1)
                .map((x) => `M${n(x)} ${n(o.y)}v${n(o.h)}`)
                .join("")
            }
            fill="none"
            {...pen(line, 0.8)}
          />
          {strokes && <path d={strokes} fill="none" {...pen(TEXT, 0.9)} />}
        </>
      );
    }
    case "timer": {
      const [cx, cy, r] = [o.x + o.w / 2, o.y + o.h / 2, least * 0.32];
      return (
        <>
          <path
            data-small="timer"
            d={
              `M${n(cx - u * 1.6)} ${n(o.y)}v${n(-u * 2)}h${n(u * 3.2)}v${n(u * 2)}` +
              boxPath(o.x, o.y, o.w, o.h, SHEET_CORNERS)
            }
            fill={CARD}
            {...pen(PEN)}
          />
          <circle cx={cx} cy={cy} r={r} fill={paint("accent", 0.4)} {...circlePen(TEXT)} />
          <path
            d={`M${n(cx)} ${n(cy - r * 0.68)}V${n(cy)}L${n(cx + r * 0.5)} ${n(cy + r * 0.22)}`}
            fill="none"
            {...pen(TEXT)}
          />
        </>
      );
    }
    case "card": {
      const strip = Math.min(o.h * 0.25, Math.max(7, u * 1.8));
      return (
        <>
          <path
            data-small="card"
            d={boxPath(o.x, o.y, o.w, o.h, CARD_CORNERS)}
            fill={CARD}
            {...pen(PEN)}
          />
          <path
            d={`M${n(o.x)} ${n(o.y)}h${n(o.w)}v${n(strip)}h${n(-o.w)}Z`}
            fill={o.color ?? "var(--accent)"}
          />
          {says({ x: o.x + u * 1.4, y: o.y + strip + u, w: o.w - u * 3, h: o.h * 0.55 }, 13, TEXT)}
        </>
      );
    }
    case "line":
    case "arrow":
    case "connector": {
      // Never thinner than a pen, so that its heads can be seen.
      const width = Math.max(o.strokeWidth, u * 1.2);
      let ink: { shaft: string; heads: string[] };
      if (o.type === "connector") {
        const [from, to] = [s.byId.get(o.fromId), s.byId.get(o.toId)];
        if (!from || !to) return null;
        ink = connectorInk(routeConnector(from, to, o.routing, o.fromAnchor, o.toAnchor, o.bend), {
          width,
          headStart: !!o.arrowStart,
          headEnd: !!o.arrowEnd,
        });
      } else {
        const end = { x: o.x + o.w, y: o.y + o.h };
        ink = lineInk(o, end, {
          width,
          headStart: !!o.arrowStart,
          headEnd: o.type === "arrow",
          id: o.id,
        });
      }
      return (
        <>
          <path
            data-small={o.type}
            d={ink.shaft}
            fill="none"
            stroke={o.stroke}
            strokeWidth={width}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={o.dashed ? `${n(width * 2)} ${n(width * 2.6)}` : undefined}
          />
          {ink.heads.map((points, i) => (
            <polygon key={i} points={points} fill={o.stroke} />
          ))}
        </>
      );
    }
    case "freehand":
      return (
        <polyline
          points={o.points.join(" ")}
          fill="none"
          stroke={o.stroke}
          strokeWidth={Math.max(u, o.strokeWidth)}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={opacityOf(o)}
        />
      );
    case "kanban": {
      const head = Math.min(o.h * 0.25, Math.max(KANBAN_HEADER_PX, u * 3));
      const lane = o.w / Math.max(1, o.columns.length);
      return (
        <>
          <path
            data-small="kanban"
            d={boxPath(o.x, o.y, o.w, o.h, SHEET_CORNERS)}
            fill={paint("info", 0.08)}
            {...pen(PEN)}
          />
          <path
            d={`M${n(o.x)} ${n(o.y)}h${n(o.w)}v${n(head)}h${n(-o.w)}Z`}
            fill={paint("info", 0.4)}
          />
          {drawTab(o, "info", s)}
          <path
            data-small="lanes"
            d={
              `M${n(o.x)} ${n(o.y)}h${n(o.w)}M${n(o.x)} ${n(o.y + head)}h${n(o.w)}` +
              o.columns
                .slice(1)
                .map((_, i) => `M${n(o.x + (i + 1) * lane)} ${n(o.y)}v${n(o.h)}`)
                .join("")
            }
            fill="none"
            {...pen(PEN)}
          />
        </>
      );
    }
    case "voting": {
      const count = o.options.length;
      const across = Math.max(1, Math.min(count, 6));
      const down = Math.ceil(count / across);
      const area = { x: o.x + o.w * 0.08, y: o.y + o.h * 0.4, w: o.w * 0.84, h: o.h * 0.5 };
      const [w, h] = [area.w / across, area.h / Math.max(1, down)];
      return (
        <>
          <path
            data-small="voting"
            d={boxPath(o.x, o.y, o.w, o.h, SHEET_CORNERS)}
            fill={CARD}
            {...pen(PEN)}
          />
          {s.marks && count > 0 && (
            <path
              data-small="options"
              d={o.options
                .map((_, i) =>
                  boxPath(
                    area.x + (i % across) * w + w * 0.12,
                    area.y + Math.floor(i / across) * h + h * 0.1,
                    w * 0.76,
                    h * 0.8,
                    CARD_CORNERS
                  )
                )
                .join("")}
              fill={paint("plum", 0.5)}
              {...pen(PEN, 0.9)}
            />
          )}
          {says({ x: area.x, y: o.y + o.h * 0.12, w: area.w, h: o.h * 0.2 }, 14, TEXT)}
        </>
      );
    }
    case "mindMapNode": {
      const root = !o.parentNodeId;
      const own = o.color ? (s.paper === "light" ? inkOnLight(o.color) : o.color) : undefined;
      const ink = own ?? (root ? "var(--accent)" : PEN);
      return (
        <>
          <path
            data-small="topic"
            d={boxPath(o.x, o.y, o.w, o.h, root ? BUBBLE_CORNERS : SHEET_CORNERS)}
            fill={own || root ? inkMix(ink, CARD, root ? 0.34 : 0.18) : CARD}
            {...pen(ink, root ? 1.8 : 1.1)}
          />
          {says(
            { x: o.x + o.w * 0.12, y: o.y + o.h * 0.3, w: o.w * 0.76, h: o.h * 0.5 },
            13,
            TEXT,
            "center"
          )}
        </>
      );
    }
    case "image": {
      const { x, y, w, h } = inside(Math.min(least * 0.08, u * 1.4));
      return (
        <g opacity={opacityOf(o)}>
          <path
            data-small="image"
            d={boxPath(o.x, o.y, o.w, o.h, CARD_CORNERS)}
            fill={CARD}
            {...pen(PEN)}
          />
          <path d={`M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}Z`} fill={paint("info", 0.3)} />
          {s.marks && (
            <>
              <circle
                cx={x + w * 0.74}
                cy={y + h * 0.28}
                r={Math.min(w, h) * 0.12}
                fill={paint("warning", 0.85)}
              />
              <path
                d={`M${n(x)} ${n(y + h)}V${n(y + h * 0.74)}L${n(x + w * 0.32)} ${n(y + h * 0.36)}L${n(x + w * 0.56)} ${n(y + h * 0.66)}L${n(x + w * 0.72)} ${n(y + h * 0.52)}L${n(x + w)} ${n(y + h * 0.8)}V${n(y + h)}Z`}
                fill={paint("success", 0.6)}
                {...pen(TEXT, 0.9)}
              />
            </>
          )}
        </g>
      );
    }
    case "embed": {
      const [cx, cy, r] = [o.x + o.w / 2, o.y + o.h / 2, least * 0.24];
      const film = o.kind === "youtube" || o.kind === "loom";
      return (
        <>
          <path
            data-small="embed"
            d={boxPath(o.x, o.y, o.w, o.h, SHEET_CORNERS)}
            fill={CARD}
            {...pen(PEN)}
          />
          <path
            d={
              film
                ? `M${n(cx - r * 0.7)} ${n(cy - r)}L${n(cx + r)} ${n(cy)}L${n(cx - r * 0.7)} ${n(cy + r)}Z`
                : `M${n(cx - r * 1.4)} ${n(cy - r)}H${n(cx + r * 1.4)}V${n(cy + r)}H${n(cx - r * 1.4)}ZM${n(cx - r * 1.4)} ${n(cy - r * 0.4)}H${n(cx + r * 1.4)}`
            }
            fill={paint(embedLook(o.kind).tone, 0.6)}
            {...pen(TEXT)}
          />
        </>
      );
    }
    case "diagramShape": {
      const own = o.stroke ?? diagramKind(o.kind)?.tint ?? "#94a3b8";
      const tint = s.paper === "light" ? inkOnLight(own) : own;
      const art = s.marks && least > u * 11 ? diagramArt(o.kind) : undefined;
      const size = Math.min(o.w * 0.8, o.h * 0.56);
      return (
        <>
          <path
            data-small="diagram"
            d={boxPath(o.x, o.y, o.w, o.h, SHEET_CORNERS)}
            fill={o.fill ?? (art ? CARD : inkMix(tint, CARD, 0.4))}
            {...pen(tint, 1.3)}
          />
          {art && (
            <svg
              x={o.x + (o.w - size) / 2}
              y={o.y + o.h * 0.08}
              width={size}
              height={size}
              viewBox={art.viewBox}
            >
              {art.strokes.map((stroke, i) => (
                <path
                  key={i}
                  d={stroke.fillD ?? stroke.d}
                  fill={stroke.fill ? inkMix(tint, CARD, 0.45) : "none"}
                  {...pen(stroke.fillD ? "none" : TEXT, 0.9)}
                />
              ))}
            </svg>
          )}
          {says(
            { x: o.x + o.w * 0.1, y: o.y + o.h * (art ? 0.72 : 0.4), w: o.w * 0.8, h: o.h * 0.2 },
            12,
            TEXT,
            "center"
          )}
        </>
      );
    }
    default:
      // A kind from a newer version: a sheet of paper.
      return (
        <path
          d={boxPath((o as Box).x, (o as Box).y, (o as Box).w, (o as Box).h, SHEET_CORNERS)}
          fill={CARD}
          {...pen(PEN)}
        />
      );
  }
}

const circlePen = (color: string) => pen(color) as SVGProps<SVGCircleElement>;

/** The limbs of the board's mind maps, under their topics. */
function drawLimbs(nodes: readonly WhiteboardMindMapNode[], s: Scene): ReactElement | null {
  const limbs = mindMapEdges(nodes).map((e) => {
    const [from, to] = e.main ? [2.6, 1.2] : [1.7, 0.9];
    const own = e.color && s.paper === "light" ? inkOnLight(e.color) : e.color;
    return <path key={e.id} d={limbPath(e.d, from * s.u, to * s.u)} fill={own ?? PEN} />;
  });
  return limbs.length > 0 ? (
    <g key="limbs" data-small="limbs">
      {limbs}
    </g>
  ) : null;
}

/** `objects` as they lie, the lowest first: one element for each that can be seen. */
export function drawSmall(
  objects: readonly WhiteboardObject[],
  {
    paper,
    u,
    words = true,
    ground,
  }: {
    paper: BoardPaper;
    u: number;
    words?: boolean;
    /** A filled frame under them that isn't drawn here: ink on it keeps its colours. */
    ground?: WhiteboardObject;
  }
): ReactElement[] {
  const folded = hiddenTopics(objects).ids;
  const seen = (
    ground ? onPaper([ground, ...objects], paper).slice(1) : [...onPaper(objects, paper)]
  )
    .filter((o) => !folded.has(o.id))
    .sort((a, b) => a.z - b.z);
  const scene: Scene = {
    u,
    paper,
    words,
    marks: objects.length <= FULL,
    byId: new Map(objects.map((o) => [o.id, o])),
  };
  const out: ReactElement[] = [];
  let limbs = false;
  seen.forEach((o, i) => {
    if (o.type === "mindMapNode" && !limbs) {
      limbs = true;
      const drawn = drawLimbs(
        objects.filter((x): x is WhiteboardMindMapNode => x.type === "mindMapNode"),
        scene
      );
      if (drawn) out.push(drawn);
    }
    const drawn = drawOne(o, scene);
    if (!drawn) return;
    const turned = o.type !== "connector" && o.rotation;
    out.push(
      <g
        key={`${o.id}-${i}`}
        transform={turned ? `rotate(${turned} ${n(o.x + o.w / 2)} ${n(o.y + o.h / 2)})` : undefined}
      >
        {drawn}
      </g>
    );
  });
  return out;
}
