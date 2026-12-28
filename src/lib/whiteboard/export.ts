/**
 * Canvas export — PNG, JPG, PDF, SVG, JSON.
 *
 * - PNG, JPG and PDF are pictures of the DOM node containing the rendered
 *   canvas (`html-to-image`), or of a part of it: a frame, the selection.
 *   The library loads on the first picture export, so the board's page
 *   doesn't carry it.
 * - SVG export builds a fresh SVG document by walking the object list.
 *   No DOM dependency — runs server-side too. Hand-rolled so we can control
 *   the cyberpunk palette and embed text faithfully.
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
import {
  boundingBoxOfFlatPoints,
  normalizedRect,
  rectUnion,
  rotateRect,
  type Rect,
} from "@/lib/geometry/bbox";
import { pdfOfImages, type PdfPage } from "@/lib/whiteboard/pdf-file";
import { routeConnector, arrowheadPoints } from "@/lib/geometry/path-routing";
import { flatPointsToPath } from "@/lib/whiteboard/freehand";
import { plainLines } from "@/lib/whiteboard/plain-lines";
import { textSide } from "@/lib/whiteboard/text-side";
import { cardStatusLabel } from "@/app/(tools)/canvas/lib/kanban-columns";
import { LIGHT_PAPER, inkOnLight, onPaper, type BoardPaper } from "@/lib/whiteboard/paper-ink";
import { isShapeObject, isShapeVariant, opacityOf, shapePath } from "@/lib/whiteboard/shape-kinds";
import { diagramKind } from "./diagram-kinds";
import { embedAddress, embedName } from "./embed-name";
import { branchColors, hiddenTopics, mindMapEdges } from "./mind-map-layout";
import {
  atMost,
  cardWordsSvg,
  diagramShapeSvg,
  escapeAttr,
  escapeXml,
  linesSvg,
  noteWordsSvg,
  oneLine,
  shapeWordsSvg,
  tableSvg,
  topicSvg,
  wrapLines,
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

/** The drawn SVG's own colours on each paper, as globals.css has them for the board. */
const SVG_COLORS = {
  dark: {
    page: "#0b0f17",
    ground: "#0b0f17",
    card: "#1e293b",
    panel: "#0f172a",
    head: "#1a2436",
    line: "#475569",
    ink: "#e5e7eb",
    soft: "#94a3b8",
    blue: "#60a5fa",
  },
  light: {
    page: LIGHT_PAPER,
    ground: "#ffffff",
    card: "#ffffff",
    panel: "#ffffff",
    head: "#e9eeed",
    line: "#7b8a90",
    ink: "#17242a",
    soft: "#52626a",
    blue: "#1d4ed8",
  },
} as const;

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
  const { toCanvas } = await import("html-to-image");
  const look = {
    cacheBust: true,
    pixelRatio,
    backgroundColor: bgColor(),
    // A picture that can't be fetched is left blank, and the rest is exported.
    imagePlaceholder: BLANK_IMAGE,
    filter: (n: Node) => {
      if (!(n instanceof Element)) return true;
      if (n.hasAttribute("data-canvas-export-ignore")) return false;
      const id = only && n.getAttribute("data-canvas-object-id");
      return !id || only.has(id);
    },
  };
  const whole = await drawPicture(node, (options) => toCanvas(node, { ...look, ...options }));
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
  // A mind map's lines go under everything, as on the board.
  const elems = mindMapEdges(objects.filter(isTopic)).map(
    (e) =>
      `<path d="${e.d}" transform="translate(${offX} ${offY})" fill="none" stroke="${escapeAttr(around.colors.get(e.id) ?? "rgba(148, 163, 184, 0.7)")}" stroke-width="${e.main ? 2.5 : 1.75}" stroke-linecap="round" />`
  );
  const objectById = new Map(objects.map((o) => [o.id, o]));
  const paper = paperNow();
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
  const stamped = drawn + stampsSvg(o, offX, offY);
  const turn = turnOf(o);
  if (turn % 360 === 0 || !stamped) return stamped;
  const middle = `${o.x + offX + o.w / 2} ${o.y + offY + o.h / 2}`;
  return `<g transform="rotate(${turn} ${middle})">${stamped}</g>`;
}

/** The stamps people left on `o`, along its foot (the board's stamp-badges). */
function stampsSvg(o: WhiteboardObject, offX: number, offY: number): string {
  const line = stampsLine(o);
  if (!line) return "";
  return `<text x="${o.x + offX + 6}" y="${o.y + offY + o.h + 14}" fill="#64748b" font-family="sans-serif" font-size="13" xml:space="preserve">${escapeXml(line)}</text>`;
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
      // One that came without a colour is see-through, as on the board: an empty fill draws black.
      return `<g><rect x="${x}" y="${y}" width="${o.w}" height="${o.h}" fill="${escapeAttr(o.color || "none")}" rx="6" />${noteWordsSvg(o, x, y)}</g>`;
    case "rect":
    case "ellipse":
    case "diamond":
    case "triangle": {
      const look = `fill="${escapeAttr(o.fill ?? "none")}" stroke="${escapeAttr(o.stroke ?? c.line)}" stroke-width="${o.strokeWidth ?? 1}"${o.dashed ? ` stroke-dasharray="6 4"` : ""}`;
      let outline: string;
      if (o.type === "rect" && isShapeVariant(o.variant)) {
        outline = `<path d="${shapePath(o.variant, x, y, o.w, o.h)}" ${look} />`;
      } else if (o.type === "rect") {
        outline = `<rect x="${x}" y="${y}" width="${o.w}" height="${o.h}" ${look} />`;
      } else if (o.type === "ellipse") {
        outline = `<ellipse cx="${x + o.w / 2}" cy="${y + o.h / 2}" rx="${o.w / 2}" ry="${o.h / 2}" ${look} />`;
      } else if (o.type === "diamond") {
        outline = `<polygon points="${x + o.w / 2},${y} ${x + o.w},${y + o.h / 2} ${x + o.w / 2},${y + o.h} ${x},${y + o.h / 2}" ${look} />`;
      } else {
        outline = `<polygon points="${x + o.w / 2},${y} ${x + o.w},${y + o.h} ${x},${y + o.h}" ${look} />`;
      }
      return outline + shapeWordsSvg(o, x, y);
    }
    case "table":
      return tableSvg(o, x, y, c);
    case "mindMapNode":
      return topicSvg(o, x, y, c, around.colors.get(o.id), around.folded.get(o.id));
    case "diagramShape": {
      const own = o.stroke ?? diagramKind(o.kind)?.tint ?? "#94a3b8";
      return diagramShapeSvg(o, x, y, c, paper === "light" ? inkOnLight(own) : own);
    }
    case "line":
    case "arrow": {
      const x2 = x + o.w;
      const y2 = y + o.h;
      const dash = o.dashed ? `stroke-dasharray="6 4"` : "";
      const stroke = escapeAttr(o.stroke);
      let s = `<line x1="${x}" y1="${y}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${o.strokeWidth}" ${dash} />`;
      const way = unitVec(x2 - x, y2 - y);
      const size = Math.max(8, o.strokeWidth * 3);
      if (o.type === "arrow") {
        s += `<polygon points="${arrowheadPoints({ x: x2, y: y2 }, way, size)}" fill="${stroke}" />`;
      }
      if (o.arrowStart) {
        const back = { x: -way.x, y: -way.y };
        s += `<polygon points="${arrowheadPoints({ x, y }, back, size)}" fill="${stroke}" />`;
      }
      return s + lineLabelSvg(o.label, { x: (x + x2) / 2, y: (y + y2) / 2 }, stroke, c.ground);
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
      const dash = o.dashed ? `stroke-dasharray="6 4"` : "";
      const stroke = escapeAttr(o.stroke);
      let s = `<path d="${path.d}" fill="none" stroke="${stroke}" stroke-width="${o.strokeWidth}" ${dash} />`;
      if (o.arrowEnd) {
        const pts = arrowheadPoints(path.end, path.endTangent, Math.max(8, o.strokeWidth * 3));
        s += `<polygon points="${pts}" fill="${stroke}" />`;
      }
      if (o.arrowStart) {
        const pts = arrowheadPoints(path.start, path.startTangent, Math.max(8, o.strokeWidth * 3));
        s += `<polygon points="${pts}" fill="${stroke}" />`;
      }
      return s + lineLabelSvg(o.label, path.middle, stroke, c.ground);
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
        const bb = boundingBoxOfFlatPoints(flat);
        void bb;
        return `<path d="${d}" fill="${escapeAttr(o.stroke)}"${ink} />`;
      }
      const pts = [];
      for (let i = 0; i < flat.length; i += 2) pts.push(`${flat[i]},${flat[i + 1]}`);
      const bb = boundingBoxOfFlatPoints(flat); // ensure import is used
      void bb;
      return `<polyline points="${pts.join(" ")}" fill="none" stroke="${escapeAttr(o.stroke)}" stroke-width="${o.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"${ink} />`;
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
      // Its name over it, as on the board: inside, the notes there hid it.
      return `<g><rect x="${x}" y="${y}" width="${o.w}" height="${o.h}" fill="${escapeAttr(o.fill ?? "none")}" stroke="${c.line}" stroke-dasharray="4 4" rx="8" />
<text x="${x + 12}" y="${y - 8}" font-size="14" fill="${c.soft}">${escapeXml(oneLine(o.label, o.w - 24, 14))}</text></g>`;
    case "embed": {
      // Its name with its address under it, as on the board, but on as many
      // lines as fit: a drawing has no link to open, so the address is all there is.
      const column = { x: x + 8, w: Math.max(1, o.w - 16) };
      // A box too flat for both has the address alone.
      const name = o.h < 42 ? [] : atMost(wrapLines(embedName(o.kind), column.w, 14), 1);
      const under = name.length * 24;
      const address = atMost(
        wrapLines(embedAddress(o.src), column.w, 12),
        Math.max(1, Math.floor((o.h - under - 16) / 18))
      );
      const top = y + (o.h - under - address.length * 18) / 2;
      const words =
        linesSvg(name, column, top, { size: 14, lineHeight: 1.4, fill: c.ink, weight: 500 }, true) +
        linesSvg(address, column, top + under, { size: 12, lineHeight: 1.5, fill: c.soft }, true);
      return `<g><rect x="${x}" y="${y}" width="${o.w}" height="${o.h}" fill="${c.card}" stroke="${c.line}" />
${words}</g>`;
    }
    case "timer": {
      // Static snapshot of the timer's current remaining seconds. The
      // exported SVG won't tick — exports are point-in-time.
      const remaining =
        o.running && o.startedAt
          ? Math.max(0, o.durationSec - (Date.now() - o.startedAt) / 1000)
          : (o.remainingSec ?? o.durationSec);
      const m = Math.floor(remaining / 60);
      const s = Math.floor(remaining % 60);
      const label = `${m}:${s.toString().padStart(2, "0")}`;
      return `<g><rect x="${x}" y="${y}" width="${o.w}" height="${o.h}" fill="${c.ground}" stroke="${c.line}" stroke-width="2" rx="10" />
<text x="${x + o.w / 2}" y="${y + o.h / 2 + 6}" font-size="${Math.min(36, o.h * 0.45)}" fill="${c.ink}" text-anchor="middle" font-family="ui-monospace, monospace" font-weight="700">${label}</text>
${o.label ? `<text x="${x + o.w / 2}" y="${y + 14}" font-size="11" fill="${c.soft}" text-anchor="middle">${escapeXml(oneLine(o.label, o.w - 16, 11))}</text>` : ""}</g>`;
    }
    case "voting": {
      // Render the question + option list. Tallies only shown if revealed.
      const total = Object.keys(o.votes).length;
      const column = { x: x + 10, w: o.w - 20 };
      // What fits over the count at its foot.
      const room = o.h - 34;
      const question = wrapLines(o.question || "Untitled vote", column.w, 13);
      const asked = atMost(question, Math.max(1, Math.floor(room / 17)));
      const offered = atMost(
        wrapLines(o.options.join(" · "), column.w, 11),
        Math.max(0, Math.floor((room - asked.length * 17) / 15))
      );
      const words =
        linesSvg(asked, column, y + 7, { size: 13, lineHeight: 1.3, fill: c.ink, weight: 600 }) +
        linesSvg(offered, column, y + 12 + asked.length * 17, {
          size: 11,
          lineHeight: 1.35,
          fill: c.soft,
        });
      return `<g><rect x="${x}" y="${y}" width="${o.w}" height="${o.h}" fill="${c.ground}" stroke="${c.line}" stroke-width="2" rx="10" />
${words}
<text x="${x + 10}" y="${y + o.h - 10}" font-size="10" fill="${c.soft}">${total} vote${total === 1 ? "" : "s"}${o.revealed ? "" : " (hidden)"}</text></g>`;
    }
    case "card": {
      // Static card snapshot: title + chips for assignee/due/points.
      const cardColor = escapeAttr(o.color ?? "#00f0ff");
      const chips: string[] = [];
      if (o.assignee) chips.push(`@${o.assignee}`);
      if (o.due) chips.push(`due ${o.due.slice(0, 10)}`);
      chips.push(...(o.tags ?? []).slice(0, 3));
      if (typeof o.points === "number") chips.push(`${o.points}pt`);
      const column = cardStatusLabel(o, around.objects);
      if (column) chips.push(column);
      return `<g><rect x="${x}" y="${y}" width="${o.w}" height="${o.h}" fill="${c.card}" stroke="${c.line}" stroke-width="1" rx="6" />
<rect x="${x}" y="${y}" width="4" height="${o.h}" fill="${cardColor}" />
${cardWordsSvg(o, x, y, c, chips)}</g>`;
    }
    case "kanban": {
      // Render the frame outline + column dividers + headers.
      const cols = o.columns;
      const colWidth = o.w / cols.length;
      let segments = `<g><rect x="${x}" y="${y}" width="${o.w}" height="${o.h}" fill="rgba(96, 165, 250, 0.05)" stroke="#60a5fa" stroke-width="1.5" stroke-dasharray="6 4" rx="8" />
<text x="${x + 12}" y="${y - 6}" font-size="14" fill="${c.blue}">▣ ${escapeXml(oneLine(o.label, o.w - 40, 14))}</text>`;
      for (let i = 0; i < cols.length; i++) {
        if (i > 0) {
          segments += `<line x1="${x + i * colWidth}" y1="${y}" x2="${x + i * colWidth}" y2="${y + o.h}" stroke="rgba(96, 165, 250, 0.3)" />`;
        }
        const label = (o.columnLabels?.[i] ?? cols[i]).replace(/_/g, " ").toUpperCase();
        segments += `<text x="${x + i * colWidth + 8}" y="${y + 18}" font-size="10" fill="${c.blue}" letter-spacing="0.5">${escapeXml(oneLine(label, colWidth - 16, 11))}</text>`;
      }
      return segments + "</g>";
    }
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

/** A line's or a connector's label over the middle of it, as the board draws it. */
function lineLabelSvg(
  label: string | undefined,
  at: { x: number; y: number },
  color: string,
  ground: string
): string {
  if (!label) return "";
  return `<text x="${at.x}" y="${at.y - 4}" font-size="12" font-family="sans-serif" fill="${color}" text-anchor="middle" stroke="${ground}" stroke-width="3" paint-order="stroke">${escapeXml(label)}</text>`;
}

function unitVec(dx: number, dy: number): { x: number; y: number } {
  const len = Math.hypot(dx, dy);
  return len === 0 ? { x: 1, y: 0 } : { x: dx / len, y: dy / len };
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
