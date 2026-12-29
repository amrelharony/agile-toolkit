/**
 * Canvas export — PNG, JPG, PDF, SVG, JSON.
 *
 * - PNG, JPG and PDF are pictures of the DOM node containing the rendered
 *   canvas (`html-to-image`), or of a part of it: a frame, the selection.
 *   The library loads on the first picture export, so the board's page
 *   doesn't carry it.
 * - SVG export builds a fresh SVG document by walking the object list.
 *   No DOM dependency — runs server-side too. Hand-rolled so it is drawn
 *   with the board's own pen (canvas/lib/object-ink) and embeds text faithfully.
 * - JSON export is straight serialisation of (board, objects, comments).
 */

import { cropWindow, isImageCrop } from "./image-crop";
import { stampsLine } from "./stamps";
import { THEME_COLORS } from "@/lib/theme/boot-script";
import { guardFormula } from "@/lib/utils/csv";
import { drawPicture } from "@/lib/utils/draw-picture";
import { BLANK_IMAGE } from "@/lib/utils/export-skip";
import { wellFormed } from "@/lib/utils/well-formed";
import { objectText } from "./search";
import type {
  Whiteboard,
  WhiteboardMindMapNode,
  WhiteboardObject,
  WhiteboardText,
  WhiteboardCommentThread,
} from "@/lib/stores/workspace-types";
import { normalizedRect, rectUnion, rotateRect, type Rect } from "@/lib/geometry/bbox";
import { pdfOfImages, type PdfPage } from "@/lib/whiteboard/pdf-file";
import { routeConnector } from "@/lib/geometry/path-routing";
import { flatPointsToPath } from "@/lib/whiteboard/freehand";
import { plainLines } from "@/lib/whiteboard/plain-lines";
import { textSide } from "@/lib/whiteboard/text-side";
import { cardStatusLabel } from "@/app/(tools)/canvas/lib/kanban-columns";
import {
  LIMB,
  connectorInk,
  inkMixHex,
  labelTab,
  limbPath,
  lineInk,
  penDashes,
  shapeInk,
  strokeHasTips,
  strokeInk,
} from "@/app/(tools)/canvas/lib/object-ink";
import {
  embedSvg,
  frameSvg,
  kanbanSvg,
  timerSvg,
  votingSvg,
  type WidgetColors,
} from "@/app/(tools)/canvas/lib/svg-widgets";
import {
  LIGHT_PAPER,
  SHAPE_STROKE_DEFAULT,
  inkOnLight,
  onPaper,
  type BoardPaper,
} from "@/lib/whiteboard/paper-ink";
import { paintDrawings } from "@/lib/utils/paint-drawings";
import { isShapeObject, opacityOf, shapeKindOf } from "@/lib/whiteboard/shape-kinds";
import { diagramKind } from "./diagram-kinds";
import { branchColors, hiddenTopics, mindMapEdges } from "./mind-map-layout";
import {
  cardSvg,
  diagramShapeSvg,
  escapeAttr,
  escapeXml,
  noteSvg,
  shapeWordsSvg,
  tableSvg,
  topicSvg,
  widthOf,
  type BoxColors,
} from "./svg-boxes";

/**
 * Starts fetching the image library as an Export menu opens, so a picture
 * format's click (PNG, JPG, PDF, frames as PDF pages) doesn't wait for the
 * download. A library that can't load fails the export itself, not this.
 */
export function preloadImageExport(): void {
  void import("html-to-image").catch(() => undefined);
}

/**
 * Escape a user-controlled string for safe interpolation into HTML markup
 * (NOT XML/SVG — see `escapeXml` for that). Maps the five HTML-significant
 * characters to entity references. Used by `exportPptx`
 * where the board's name flows into `<title>`, `<h1>`, and `alt`
 * attributes; without escaping, a board named `<img onerror=...>` would
 * inject runnable HTML when the exported document is opened in a browser.
 */
function escapeHtml(s: string): string {
  return s.replace(/[<>&"']/g, (c) => {
    switch (c) {
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case "&":
        return "&amp;";
      case '"':
        return "&quot;";
      case "'":
        return "&#39;";
      default:
        return c;
    }
  });
}

/**
 * Choose the canvas background colour for raster exports so the PNG/JPG
 * matches the board on screen: pure black in high contrast, otherwise the dark
 * ground a board keeps in both comic themes (`.board-stage` in globals.css), so
 * the near-white text boards default to stays readable. Safe without `document`.
 */
function bgColor(): string {
  if (typeof document === "undefined") return THEME_COLORS.dark;
  if (paperNow() === "light") return LIGHT_PAPER;
  return document.documentElement.classList.contains("hc") ? THEME_COLORS.hc : THEME_COLORS.dark;
}

/** The paper the board shows on now (canvas/hooks/use-board-paper): an export has the same. */
function paperNow(): BoardPaper {
  if (typeof document === "undefined") return "dark";
  return document.documentElement.getAttribute("data-board-paper") === "light" ? "light" : "dark";
}

/** The pen's line round a sheet, as the board mixes it (canvas/components/objects/drawn-parts, `PEN`). */
const penOn = (ink: string, card: string) => inkMixHex(ink, card, 0.72);

/** The drawn SVG's own colours on each paper, as globals.css has them for the board. */
export const SVG_COLORS: Record<BoardPaper, WidgetColors & { page: string }> = {
  dark: {
    page: "#102329",
    card: "#193037",
    ink: "#f7f4eb",
    soft: "#bbcdcc",
    line: "#8ca9a9",
    accent: "#80d7c6",
    amber: "#ecb45f",
    danger: "#f6a3ac",
    groove: "#0a1b20",
    pen: penOn("#f7f4eb", "#193037"),
    shade: "#0a1b20",
    shadeOpacity: 0.72,
  },
  light: {
    page: LIGHT_PAPER,
    card: "#ffffff",
    ink: "#102f35",
    soft: "#43575b",
    line: "#657976",
    accent: "#00594f",
    amber: "#96600f",
    danger: "#9c1c2e",
    groove: "#ecf1ed",
    pen: penOn("#102f35", "#ffffff"),
    shade: "#102f35",
    shadeOpacity: 0.21,
  },
};

/** Each line of a drawing's text reads in its own language's direction, as on the board (globals.css). */
const TEXT_DIRECTION_SVG = "<style>text, tspan, div { unicode-bidi: plaintext }</style>";

/** Which part of the board a picture takes, and how. */
export interface CaptureOptions {
  /** Only this part of `node`, px from its top left; all of it without. */
  crop?: Rect;
  /** Only these objects (by id), and the board under them; all without. */
  only?: ReadonlySet<string>;
  /** Pixels to a px on screen: 2 by default, for a crisp picture on any screen. */
  pixelRatio?: number;
}

/** Whether a picture cut to `crop` of `node` would show only a part of `el`. */
function isCut(el: Element, node: HTMLElement, crop: Rect): boolean {
  const box = el.getBoundingClientRect();
  const from = node.getBoundingClientRect();
  const [x, y] = [box.left - from.left, box.top - from.top];
  return (
    x < crop.x || y < crop.y || x + box.width > crop.x + crop.w || y + box.height > crop.y + crop.h
  );
}

/**
 * `node` (the canvas viewport) as a picture.
 *
 * NOTE: this captures whatever's CURRENTLY rendered: the viewport's
 * camera (pan/zoom) is as it is on screen. Callers that want the whole
 * board, a frame or the selection fit the camera to it first
 * (hooks/use-board-export) and say where it then is (`crop`).
 *
 * `cacheBust` defeats cross-origin image caching that can leave stale
 * frames in screenshots after a hot reload. Anything flagged with the
 * `data-canvas-export-ignore` attribute (toolbars, zoom controls, the
 * minimap, comment pins, etc.) stays out, so the picture is the board and
 * not the whole UI shell.
 */
async function capture(node: HTMLElement, opts: CaptureOptions = {}): Promise<HTMLCanvasElement> {
  const { crop, only, pixelRatio = 2 } = opts;
  // Loaded on the first picture export; one that can't load fails the export.
  const library = await import("html-to-image");
  const unpaint = paintDrawings(node);
  let whole: HTMLCanvasElement;
  try {
    whole = await drawPicture(node, library, {
      cacheBust: true,
      pixelRatio,
      backgroundColor: bgColor(),
      // A picture that can't be fetched is left blank, and the rest is exported.
      imagePlaceholder: BLANK_IMAGE,
      filter: (n: Node) => {
        if (!(n instanceof Element)) return true;
        if (n.hasAttribute("data-canvas-export-ignore")) return false;
        // A frame's own page is cut inside its edge: no halves of its tape, as in Present.
        if (crop && n.hasAttribute("data-frame-tape") && isCut(n, node, crop)) return false;
        const id = only && n.getAttribute("data-canvas-object-id");
        return !id || only.has(id);
      },
    });
  } finally {
    unpaint();
  }
  if (!crop) return whole;
  // As drawn: a very large picture is drawn smaller than asked.
  const k = whole.width / Math.max(1, node.clientWidth);
  const part = document.createElement("canvas");
  part.width = Math.max(1, Math.round(crop.w * k));
  part.height = Math.max(1, Math.round(crop.h * k));
  const ctx = part.getContext("2d");
  if (!ctx) return whole;
  ctx.fillStyle = bgColor();
  ctx.fillRect(0, 0, part.width, part.height);
  ctx.drawImage(whole, -Math.round(crop.x * k), -Math.round(crop.y * k));
  return part;
}

export async function exportPng(
  node: HTMLElement,
  filename = "canvas.png",
  opts?: CaptureOptions
): Promise<void> {
  downloadBlob(await blobOf(await capture(node, opts), "image/png"), filename);
}

/**
 * JPG export: the same picture as the PNG but with lossy compression.
 * Smaller file, slightly less crisp text. Good for sharing snapshots over
 * Slack / email.
 */
export async function exportJpg(
  node: HTMLElement,
  filename = "canvas.jpg",
  opts?: CaptureOptions
): Promise<void> {
  downloadBlob(await blobOf(await capture(node, opts), "image/jpeg"), filename);
}

/** One page of a PDF: the picture `opts` takes of `node` (pdf-file). */
export async function capturePdfPage(node: HTMLElement, opts?: CaptureOptions): Promise<PdfPage> {
  const canvas = await capture(node, opts);
  const jpeg = new Uint8Array(await (await blobOf(canvas, "image/jpeg")).arrayBuffer());
  return { jpeg, width: canvas.width, height: canvas.height };
}

/** Saves `pages` as one PDF file. */
export function exportPdf(pages: readonly PdfPage[], filename = "canvas.pdf"): void {
  const file = pdfOfImages(pages, filename.replace(/\.pdf$/, ""));
  downloadBlob(new Blob([file as BlobPart], { type: "application/pdf" }), filename);
}

/** The canvas as a file; it fails, rather than saving nothing, on a picture too large to draw. */
function blobOf(canvas: HTMLCanvasElement, type: "image/png" | "image/jpeg"): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("The picture is too large"))),
      type,
      0.92
    )
  );
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  triggerDownload(url, filename);
  // Once the browser has taken it.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Exports an .html file that PowerPoint can import — NOT a real .pptx.
 *
 * PowerPoint reads SVG natively (since 2016) and we already produce
 * clean SVG via `exportSvg`. The exported HTML embeds the SVG and uses
 * Office's `mso-` prefixed XML mime so opening with `Open With →
 * PowerPoint` is recognised as a single-slide presentation. The user
 * then saves back as .pptx. Not perfect, but avoids shipping
 * `pptxgenjs` (~80 KB) for a feature most users will rarely touch.
 */
export function exportPptx(
  board: import("@/lib/stores/workspace-types").Whiteboard,
  objects: readonly import("@/lib/stores/workspace-types").WhiteboardObject[],
  filename = "canvas.html",
  onBoard = objects
): void {
  // Reuse the SVG export to get the same XSS-safe attribute escaping
  // and full type coverage. The browser saves SVG as base64 inside the
  // anchor, but that breaks Office's HTML reader; we inline the SVG.
  if (objects.length === 0) return;
  // SECURITY: board.name is user-controlled (and interpolated into
  // <title>, <h1>, and the <img alt=…> attribute below). Use the
  // shared `escapeHtml` helper.
  const escName = escapeHtml(board.name || "Canvas");
  const dataUrl = svgDataUrlOf(board, objects, onBoard);
  const colors = SVG_COLORS[paperNow()];
  const html = `<!doctype html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns:m="http://schemas.microsoft.com/office/2004/12/omml"
      xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="utf-8" />
  <meta name="ProgId" content="PowerPoint.Slide" />
  <meta name="Generator" content="agile-toolkit canvas" />
  <title>${escName}</title>
  <style>
    body { margin: 0; background: ${colors.page}; }
    img { max-width: 100%; display: block; margin: 0 auto; }
  </style>
</head>
<body>
  <h1 style="font-family: ui-sans-serif, system-ui, sans-serif; color: ${colors.ink}; padding: 20px;">${escName}</h1>
  <img src="${dataUrl}" alt="${escName}" />
  <p style="font-family: ui-sans-serif, system-ui, sans-serif; color: ${colors.soft}; padding: 20px; font-size: 12px;">
    Open this file with PowerPoint or import via "Insert → Picture" to embed the canvas as a slide.
  </p>
</body>
</html>`;
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  triggerDownload(url, filename);
  // 60s revoke window — slow browsers (Safari iOS) and "Save As…" dialogs
  // can hold the blob URL for tens of seconds before the download
  // actually starts. The earlier 1s timeout occasionally raced the
  // download on slow networks and produced an empty file.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** What the board draws straight, whatever angle was once saved on it. */
const DRAWN_STRAIGHT: ReadonlySet<WhiteboardObject["type"]> = new Set<WhiteboardObject["type"]>([
  "freehand",
  "kanban",
  "voting",
  "embed",
  "line",
  "arrow",
  "connector",
]);

/** The angle `o` is drawn at, degrees. */
const turnOf = (o: WhiteboardObject): number =>
  DRAWN_STRAIGHT.has(o.type) ? 0 : Number(o.rotation) || 0;

/**
 * The box `objects` take on the board, turned ones with their corners,
 * which the drawing is cut to. A connector has none of its own (it's
 * stored at 0,0 with no size): counted as one, it put the board's origin
 * into every drawing, mostly empty space for a board that starts away from
 * there. It counts by its middle, which can be dragged well away from what
 * it joins.
 */
function drawnBox(objects: readonly WhiteboardObject[]): Rect {
  const byId = new Map(objects.map((o) => [o.id, o]));
  const boxes = objects.flatMap((o) => {
    if (o.type !== "connector") return [rotateRect(normalizedRect(o), turnOf(o))];
    const [from, to] = [byId.get(o.fromId), byId.get(o.toId)];
    if (!from || !to) return [];
    const path = routeConnector(from, to, o.routing, o.fromAnchor, o.toAnchor, o.bend);
    return path.d ? [{ ...path.middle, w: 0, h: 0 }] : [];
  });
  return boxes.length > 0 ? boxes.reduce(rectUnion) : { x: 0, y: 0, w: 0, h: 0 };
}

const isTopic = (o: WhiteboardObject): o is WhiteboardMindMapNode => o.type === "mindMapNode";

/** A colour somebody chose, as a line of it is drawn on `paper`. */
const inkOf = (color: string | undefined, paper: BoardPaper): string | undefined =>
  color && paper === "light" ? inkOnLight(color) : color;

/**
 * `taken` drawn as an SVG, as a data URL: the SVG export, and the PowerPoint
 * file's picture. `onBoard` is the whole board, for a selection or a frame of it.
 */
function svgDataUrlOf(
  board: Whiteboard,
  taken: readonly WhiteboardObject[],
  onBoard: readonly WhiteboardObject[]
): string {
  // As the board: a collapsed topic's branch isn't drawn, and it says how many it hides.
  const folded = hiddenTopics(onBoard);
  const objects = taken.filter((o) => !folded.ids.has(o.id));
  const around: Around = {
    objects: onBoard,
    colors: branchColors(onBoard.filter(isTopic)),
    folded: folded.counts,
  };
  const bbox = drawnBox(objects);
  const pad = 40;
  const W = Math.max(800, bbox.w + pad * 2);
  const H = Math.max(600, bbox.h + pad * 2);
  const offX = -bbox.x + pad;
  const offY = -bbox.y + pad;
  const paper = paperNow();
  // A mind map's limbs go under everything, as on the board.
  const elems = mindMapEdges(objects.filter(isTopic)).map((e) => {
    const [from, to] = e.main ? LIMB.main : LIMB.other;
    const ink = escapeAttr(inkOf(around.colors.get(e.id), paper) ?? SVG_COLORS[paper].line);
    return `<path d="${limbPath(e.d, from, to)}" transform="translate(${offX} ${offY})" fill="${ink}" stroke="${ink}" stroke-width="0.6" stroke-linejoin="round" />`;
  });
  const objectById = new Map(objects.map((o) => [o.id, o]));
  // In z-order, back to front.
  const ordered = [...onPaper(objects, paper)].sort((a, b) => a.z - b.z);
  for (const o of ordered) elems.push(svgForObject(o, offX, offY, objectById, paper, around));
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="ui-sans-serif, system-ui, sans-serif">
<rect x="0" y="0" width="${W}" height="${H}" fill="${SVG_COLORS[paper].page}"/>
${TEXT_DIRECTION_SVG}
<title>${escapeXml(board.name)}</title>
${elems.join("\n")}
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * CSV export — one row per text-bearing object. Columns: id, type,
 * frame (the frame or kanban column it's in, by `places`), content, tags,
 * x, y. Useful for analysing brainstorm output offline.
 *
 * The output is prefixed with a UTF-8 BOM (`﻿`) so Excel/LibreOffice
 * detect the encoding instead of defaulting to the OS locale codepage —
 * without the BOM, accented characters (José, Müller, naïve) render as
 * mojibake when the file is double-clicked open in Excel on Windows.
 */
export function exportCsv(
  objects: readonly {
    type: string;
    id: string;
    x: number;
    y: number;
    tags?: string[];
  }[] &
    readonly import("@/lib/stores/workspace-types").WhiteboardObject[],
  /**
   * What each object is in, by its id, worked out from where things are on
   * the whole board (canvas/lib/board-list placeNames): an object's own
   * `frameId` is missing on one a frame was drawn round, and old on others.
   */
  places: ReadonlyMap<string, string>,
  filename = "canvas.csv"
): void {
  // Excel / LibreOffice / Sheets interpret a cell as a formula when its
  // first character is `=`, `+`, `-`, `@`, TAB, or CR. A board exported by
  // one user and opened by another could otherwise be a vector for
  // arbitrary spreadsheet formulae (`=cmd|'/c calc'!A0`, `=HYPERLINK(...)`,
  // exfiltration via `=WEBSERVICE(...)`). Prefixing with a single quote
  // forces literal interpretation — the leading quote is hidden in the
  // cell but the rest of the value displays unchanged.
  // R5: previously checked only the FIRST char. A multi-line cell whose
  // SECOND line starts with `=` is preserved inside `"..."` quoting and
  // Excel reads each line of a quoted cell as a continuation — so the
  // formula on line 2 still executes. Quote-prefix every line that
  // begins with a dangerous char. The first one is judged with the whole
  // cell, at the end: "-5" is a number only when nothing follows it ("-5"
  // over "*cmd|…" is one formula), and a cell is guarded once.
  const escapeCsv = (s: string) => {
    const lines = s
      .split(/(\r\n|\r|\n)/)
      .map((part, i) => {
        // The capturing split keeps the line separators as their own
        // elements. They must pass through untouched — the dangerous-char
        // class includes `\r`, so prefixing here would insert a stray `'`
        // before every CR (e.g. a Windows-pasted "\r\n" cell). Only guard
        // actual content lines.
        if (i === 0 || part === "\r\n" || part === "\r" || part === "\n") return part;
        return guardFormula(part);
      })
      .join("");
    return `"${guardFormula(lines).replace(/"/g, '""')}"`;
  };
  const rows: string[] = ["id,type,frame,content,tags,x,y"];
  for (const o of objects) {
    const text = objectText(o) ?? "";
    if (text.length === 0 && o.type !== "card") continue;
    rows.push(
      [
        escapeCsv(o.id),
        o.type,
        escapeCsv(places.get(o.id) ?? ""),
        escapeCsv(text.replace(/\n/g, " ").trim()),
        escapeCsv((o.tags ?? []).join(",")),
        Math.round(o.x),
        Math.round(o.y),
      ].join(",")
    );
  }
  // U+FEFF BOM — Excel's CSV importer reads this as the UTF-8 sniff
  // marker and treats the rest of the file as UTF-8 instead of cp1252.
  // R5: rows joined with `\r\n` (Windows-style) — Excel-on-Windows
  // expects CRLF between rows; bare `\n` produces a single-line cell
  // in Excel 2007 and some legacy CSV consumers.
  const csvText = "﻿" + rows.join("\r\n");
  // Half an emoji, left where a long text was cut, would stop the whole file.
  const dataUrl = `data:text/csv;charset=utf-8,${encodeURIComponent(wellFormed(csvText))}`;
  triggerDownload(dataUrl, filename);
}

export function exportJson(
  board: Whiteboard,
  objects: readonly WhiteboardObject[],
  comments: readonly WhiteboardCommentThread[],
  filename = "canvas.json"
): void {
  const payload = {
    schema: "agile-toolkit/canvas/v1",
    board,
    objects,
    comments,
  };
  const dataUrl = `data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(payload, null, 2))}`;
  triggerDownload(dataUrl, filename);
}

/** `onBoard`: the whole board, when `objects` are a selection or a frame of it. */
export function exportSvg(
  board: Whiteboard,
  objects: readonly WhiteboardObject[],
  filename = "canvas.svg",
  onBoard = objects
): void {
  triggerDownload(svgDataUrlOf(board, objects, onBoard), filename);
}

/**
 * What an object's drawing takes from the rest of the board, exported with it
 * or not: a card its column's name, a topic its branch's colour and count
 * (./mind-map-layout).
 */
interface Around {
  objects: readonly WhiteboardObject[];
  colors: ReadonlyMap<string, string>;
  /** How many topics each collapsed one hides. */
  folded: ReadonlyMap<string, number>;
}

function svgForObject(
  o: WhiteboardObject,
  offX: number,
  offY: number,
  byId: Map<string, WhiteboardObject>,
  paper: BoardPaper,
  around: Around
): string {
  const svg = opaqueSvgForObject(o, offX, offY, byId, paper, around);
  const opacity = isShapeObject(o) || o.type === "image" ? opacityOf(o) : 1;
  const drawn = svg && opacity < 1 ? `<g opacity="${opacity}">${svg}</g>` : svg;
  const stamped = drawn + stampsSvg(o, offX, offY, SVG_COLORS[paper].soft);
  const turn = turnOf(o);
  if (turn % 360 === 0 || !stamped) return stamped;
  const middle = `${o.x + offX + o.w / 2} ${o.y + offY + o.h / 2}`;
  return `<g transform="rotate(${turn} ${middle})">${stamped}</g>`;
}

/** The stamps people left on `o`, along its foot (the board's stamp-badges). */
function stampsSvg(o: WhiteboardObject, offX: number, offY: number, fill: string): string {
  const line = stampsLine(o);
  if (!line) return "";
  return `<text x="${o.x + offX + 6}" y="${o.y + offY + o.h + 14}" fill="${fill}" font-family="sans-serif" font-size="13" xml:space="preserve">${escapeXml(line)}</text>`;
}

/** An object's SVG before its opacity (a shape's or an image's) goes round it. */
function opaqueSvgForObject(
  o: WhiteboardObject,
  offX: number,
  offY: number,
  byId: Map<string, WhiteboardObject>,
  paper: BoardPaper,
  around: Around
): string {
  const c = SVG_COLORS[paper];
  const x = o.x + offX;
  const y = o.y + offY;
  // SECURITY: every value that lands in an SVG attribute below could be
  // user-controlled (color picker, clipboard paste, cross-tool import,
  // realtime patch from peer). Without escaping, an attacker could break
  // out of an attribute and inject `onload=` / `onmouseover=` event
  // handlers that execute when the SVG is opened in a browser. We pipe
  // EVERY string-typed user input through escapeAttr; numeric inputs
  // (sizes, positions, font weights) are stringified by the template and
  // are safe.
  switch (o.type) {
    case "sticky":
      return `<g>${noteSvg(o, x, y, c)}</g>`;
    case "rect":
    case "ellipse":
    case "diamond":
    case "triangle": {
      const width = o.strokeWidth ?? 1.5;
      const { area, line } = shapeInk(
        shapeKindOf(o),
        { x, y, w: o.w, h: o.h },
        { width, dashed: o.dashed, id: o.id }
      );
      const dash = o.dashed ? ` stroke-dasharray="${penDashes(width)}"` : "";
      return (
        `<path fill="${escapeAttr(o.fill ?? "none")}" d="${area}" />` +
        `<path fill="none" stroke="${escapeAttr(o.stroke ?? SHAPE_STROKE_DEFAULT)}" stroke-width="${width}"${dash} ${ROUND} d="${line}" />` +
        shapeWordsSvg(o, x, y)
      );
    }
    case "table":
      return tableSvg(o, x, y, c);
    case "mindMapNode": {
      const own = o.parentNodeId ? around.colors.get(o.id) : o.color;
      const look = { own, ink: inkOf(own, paper) };
      return topicSvg(o, x, y, c, look, around.folded.get(o.id));
    }
    case "diagramShape": {
      const own = o.stroke ?? diagramKind(o.kind)?.tint ?? "#94a3b8";
      return diagramShapeSvg(o, x, y, c, inkOf(own, paper) ?? own);
    }
    case "line":
    case "arrow": {
      const end = { x: x + o.w, y: y + o.h };
      const ink = lineInk({ x, y }, end, {
        width: o.strokeWidth,
        headStart: !!o.arrowStart,
        headEnd: o.type === "arrow",
        id: o.id,
      });
      const middle = { x: (x + end.x) / 2, y: (y + end.y) / 2 };
      return penLineSvg(ink, o) + lineLabelSvg(o.label, middle, o.stroke, c);
    }
    case "connector": {
      const from = byId.get(o.fromId);
      const to = byId.get(o.toId);
      if (!from || !to) return "";
      const path = routeConnector(
        { x: from.x + offX, y: from.y + offY, w: from.w, h: from.h },
        { x: to.x + offX, y: to.y + offY, w: to.w, h: to.h },
        o.routing,
        o.fromAnchor,
        o.toAnchor,
        o.bend
      );
      const ink = connectorInk(path, {
        width: o.strokeWidth,
        headStart: !!o.arrowStart,
        headEnd: !!o.arrowEnd,
      });
      const dots = ink.dots
        .map(
          (d) => `<circle cx="${d.x}" cy="${d.y}" r="${ink.dot}" fill="${escapeAttr(o.stroke)}" />`
        )
        .join("");
      return penLineSvg(ink, o) + dots + lineLabelSvg(o.label, path.middle, o.stroke, c);
    }
    case "text":
      return textSvg(o, x, y);
    case "freehand": {
      // Translate the freehand points by the offset. `points` is always
      // stride-2; the optional parallel `pressures` array, when present
      // and length-matched, drives a perfect-freehand fill export. Old
      // boards without `pressures` keep the simple polyline export.
      const flat: number[] = [];
      for (let i = 0; i + 1 < o.points.length; i += 2) {
        flat.push(o.points[i] + offX, o.points[i + 1] + offY);
      }
      const hasPressures = Array.isArray(o.pressures) && o.pressures.length === o.points.length / 2;
      // A highlighter's see-through ink, as the board draws it.
      const ink =
        typeof o.opacity === "number" && o.opacity >= 0.1 && o.opacity < 1
          ? ` opacity="${o.opacity}"`
          : "";
      if (hasPressures) {
        // Interleave pressures into stride-3 for perfect-freehand. Same
        // `size = strokeWidth` mapping as the live renderer so exports
        // look identical to what the user saw.
        const tri: number[] = [];
        for (let i = 0, p = 0; i + 1 < flat.length; i += 2, p += 1) {
          tri.push(flat[i], flat[i + 1], o.pressures![p]);
        }
        const d = flatPointsToPath(tri, { size: o.strokeWidth }, true);
        return `<path d="${d}" fill="${escapeAttr(o.stroke)}"${ink} />`;
      }
      const stroke = escapeAttr(o.stroke);
      const look = `fill="none" stroke="${stroke}" stroke-width="${o.strokeWidth}" ${ROUND}${ink}`;
      if (flat.length >= 4 && strokeHasTips(o)) {
        const { body, tips } = strokeInk(flat, o.strokeWidth);
        return `<path ${look} d="${body}" />${tips ? `<path fill="${stroke}" d="${tips}" />` : ""}`;
      }
      const pts = [];
      for (let i = 0; i < flat.length; i += 2) pts.push(`${flat[i]},${flat[i + 1]}`);
      return `<polyline points="${pts.join(" ")}" ${look} />`;
    }
    case "image":
      // SECURITY: o.src is user-controlled (data URL or paste-from-other-canvas)
      // and lands inside an attribute; without escaping, an attacker who can
      // set the src to e.g. `"/><script>...</script><img src="` would break
      // out of the attribute and execute arbitrary SVG/HTML when the exported
      // file is opened in a browser. We also reject javascript:/vbscript: URIs
      // outright — they have no legitimate use in our image src.
      if (o.crop && isImageCrop(o.crop)) {
        // The part shown, as a window on the whole picture: the inner svg
        // is as wide as the picture's own shape, and clips to the part.
        const { crop } = o;
        const win = cropWindow(crop, o.w, o.h);
        return `<svg x="${x + win.x}" y="${y + win.y}" width="${win.w}" height="${win.h}" viewBox="${crop.x * crop.r} ${crop.y} ${crop.w * crop.r} ${crop.h}" preserveAspectRatio="none" overflow="hidden"><image x="0" y="0" width="${crop.r}" height="1" href="${escapeAttr(sanitizeUrl(o.src))}" preserveAspectRatio="none" /></svg>`;
      }
      return `<image x="${x}" y="${y}" width="${o.w}" height="${o.h}" href="${escapeAttr(sanitizeUrl(o.src))}" preserveAspectRatio="${o.fit === "cover" ? "xMidYMid slice" : "xMidYMid meet"}" />`;
    case "frame":
      return frameSvg(o, x, y, c);
    case "embed":
      return embedSvg(o, x, y, c);
    case "timer":
      return timerSvg(o, x, y, c);
    case "voting":
      return votingSvg(o, x, y, c);
    case "card": {
      // Who has it, when it's due, its tags, points and column, along its foot.
      const chips: string[] = [];
      if (o.assignee) chips.push(`@${o.assignee}`);
      if (o.due) chips.push(`due ${o.due.slice(0, 10)}`);
      chips.push(...(o.tags ?? []).slice(0, 3));
      if (typeof o.points === "number") chips.push(`${o.points}pt`);
      const column = cardStatusLabel(o, around.objects);
      if (column) chips.push(column);
      return cardSvg(o, x, y, c, o.color ?? "#00f0ff", chips);
    }
    case "kanban":
      return kanbanSvg(o, x, y, c);
    default:
      return "";
  }
}

/** A letter's usual width, in ems: enough to say where a line would wrap. */
const LETTER_EM = 0.52;

/**
 * A text box as SVG text, a line each: SVG wraps nothing itself. A line too
 * long for the box is broken at a space, about where the board breaks it,
 * unless the box is no taller than its lines (then none of them wrapped).
 */
function textSvg(o: WhiteboardText, x: number, y: number): string {
  const lineHeight = o.fontSize * 1.5;
  const lines = plainLines(o.content);
  const wraps = Math.round(o.h / lineHeight) > lines.length;
  const most = Math.max(1, Math.floor(o.w / (o.fontSize * LETTER_EM)));
  const drawn = wraps ? lines.flatMap((line) => wrapLine(line, most)) : lines;
  const align = o.align ?? textSide(o.content);
  const [at, anchor] =
    align === "center"
      ? [x + o.w / 2, "middle"]
      : align === "right"
        ? [x + o.w, "end"]
        : [x, "start"];
  const spans = drawn
    .map(
      (line, i) =>
        `<tspan x="${at}" y="${y + o.fontSize + i * lineHeight}">${escapeXml(line)}</tspan>`
    )
    .join("");
  return `<text font-size="${o.fontSize}" fill="${escapeAttr(o.color)}" font-weight="${o.fontWeight ?? 400}" text-anchor="${anchor}" xml:space="preserve">${spans}</text>`;
}

/** `line` in pieces of at most `most` letters, broken at spaces (a longer word stays whole). */
function wrapLine(line: string, most: number): string[] {
  const out = [""];
  for (const word of line.split(" ")) {
    const last = out[out.length - 1];
    if (last && last.length + 1 + word.length > most) out.push(word);
    else out[out.length - 1] = last ? `${last} ${word}` : word;
  }
  return out;
}

/** How a pen's line ends and turns. */
const ROUND = `stroke-linecap="round" stroke-linejoin="round"`;

/** A line or a connector: its shaft, and its heads as nibs. */
function penLineSvg(
  { shaft, heads }: { shaft: string; heads: readonly string[] },
  o: { stroke: string; strokeWidth: number; dashed?: boolean }
): string {
  const stroke = escapeAttr(o.stroke);
  const dash = o.dashed ? ` stroke-dasharray="${penDashes(o.strokeWidth)}"` : "";
  return (
    `<path d="${shaft}" fill="none" stroke="${stroke}" stroke-width="${o.strokeWidth}"${dash} ${ROUND} />` +
    heads
      .map(
        (points) =>
          `<polygon points="${points}" fill="${stroke}" stroke="${stroke}" stroke-width="1" stroke-linejoin="round" />`
      )
      .join("")
  );
}

/** A line's or a connector's label on its paper tab, over the middle of it, as the board draws it. */
function lineLabelSvg(
  label: string | undefined,
  at: { x: number; y: number },
  color: string,
  c: BoxColors
): string {
  if (!label) return "";
  const tab = labelTab(at.x, at.y - 4, widthOf(label, 12));
  return (
    `<path fill="${c.card}" stroke="${c.pen}" stroke-width="1.25" d="${tab}" />` +
    `<text x="${at.x}" y="${at.y - 4}" font-size="12" fill="${escapeAttr(color)}" text-anchor="middle">${escapeXml(label)}</text>`
  );
}

/**
 * Reject URLs that would execute script when the exported SVG is opened.
 * Whitelist: http, https, data:image/* (for inline images). Anything else
 * — javascript:, vbscript:, data:text/html, etc. — gets blanked out so the
 * SVG renders a broken image rather than a vector for arbitrary script.
 */
function sanitizeUrl(url: string): string {
  if (typeof url !== "string") return "";
  const trimmed = url.trim();
  if (/^https?:/i.test(trimmed)) return trimmed;
  // SECURITY: narrow to KNOWN raster formats only. The previous
  // `data:image/*` wildcard accepted `data:image/svg+xml` — and SVG
  // can contain inline `<script>` blocks that execute when the
  // exported SVG document is opened in a browser. Mirrors the same
  // allowlist used by `safeImageSrc` (object-renderer.tsx) and
  // `isSafeUrl` (clipboard.ts) so the three URL trust boundaries can't
  // drift apart.
  if (/^data:image\/(?:png|jpe?g|webp|gif|avif);base64,/i.test(trimmed)) return trimmed;
  // Anything else (javascript:, file:, data:text/html, vbscript:,
  // data:image/svg+xml) → blank.
  return "";
}

function triggerDownload(dataUrl: string, filename: string): void {
  if (typeof document === "undefined") return;
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = filename;
  // R8: Firefox < 92 ignored `.click()` on a detached `<a>`, silently
  // failing the download. Append to body, click, then remove — the
  // standard cross-browser-safe pattern.
  document.body.appendChild(a);
  a.click();
  a.remove();
}
