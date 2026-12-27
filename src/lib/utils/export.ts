import { saveAs } from "file-saver";
import { THEME_COLORS } from "@/lib/theme/boot-script";
import { guardFormula } from "./csv";
import { BLANK_IMAGE, keepInExport } from "./export-skip";
import { openForPicture } from "./open-for-picture";

/**
 * Strip path separators, control characters, and leading dots so a download
 * name supplied by callers can't escape its directory or smuggle in shell
 * sequences. Browsers usually sanitise download names, but custom UAs and
 * automation tooling do not — defend in depth.
 */
function sanitizeFilename(name: string): string {
  // eslint-disable-next-line no-control-regex
  const cleaned = name.replace(/[\/\\:*?"<>|\x00-\x1f\x7f]/g, "_");
  return cleaned.replace(/^\.+/, "").slice(0, 200) || "export";
}

// Forward completed exports into the gamification engine. The engine's
// counter allowlist, xpForEvent, the `export-master` achievement, and the
// d-export daily challenge all key on these names, but no call site ever
// dispatched them — exports were invisible to gamification. Lazy import
// mirrors sonification/emit.ts's forwardToGamification: this module is
// imported by nearly every tool page, and a static import would drag the
// whole engine (plus its zustand store) into each of those chunks — and
// keeps the module graph acyclic.
let gamifyDispatch: ((name: string) => void) | null = null;
function trackExport(format: "png" | "csv" | "json" | "markdown") {
  if (typeof window === "undefined") return;
  void (async () => {
    try {
      if (!gamifyDispatch) {
        const mod = await import("@/lib/gamification/engine");
        gamifyDispatch = (name) => mod.dispatch({ name });
      }
      gamifyDispatch(`export-${format}`);
    } catch {
      /* engine not loadable — exports still work without gamification */
    }
  })();
}

export function exportToCSV(headers: string[], rows: (string | number)[][], filename: string) {
  // Excel opens UTF-8 files incorrectly without a BOM; emoji, accents, and
  // Arabic characters come out as mojibake.  The ﻿ BOM makes it render
  // correctly while staying valid CSV for every other consumer.
  const escapeCell = (cell: unknown): string => {
    // Treat null/undefined as empty — stringifying them writes the literal
    // "null" / "undefined" into the exported file, which then contaminates
    // downstream analysis tools.
    if (cell === null || cell === undefined) return "";
    // CSV formula-injection defence: text starting with a formula-trigger
    // character gets a leading single-quote so Excel/Sheets renders it as
    // literal text. Without this, a user-supplied story title like
    // `=cmd|'/C calc'!A0` becomes RCE when the CSV opens. A number can't be
    // one, and with the quote a spreadsheet leaves it out of sums.
    const str = Number.isFinite(cell) ? String(cell) : guardFormula(String(cell));
    return str.includes(",") ||
      str.includes('"') ||
      str.includes("\n") ||
      str.includes("\r") ||
      str.includes("\t")
      ? `"${str.replace(/"/g, '""')}"`
      : str;
  };

  const csvContent =
    "﻿" +
    [headers.map(escapeCell).join(","), ...rows.map((row) => row.map(escapeCell).join(","))].join(
      "\r\n"
    );

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8" });
  saveAs(blob, `${sanitizeFilename(filename)}.csv`);
  trackExport("csv");
}

/** Save a Markdown document (meeting notes, a decision record) as `<filename>.md`. */
export function exportToMarkdown(markdown: string, filename: string) {
  const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
  saveAs(blob, `${sanitizeFilename(filename)}.md`);
  trackExport("markdown");
}

/**
 * Save an iCalendar file (lib/sprints/ics) as `<filename>.ics`, for the
 * visitor to open in their calendar app. The text arrives with its CRLF line
 * endings and is saved as it is. Not counted as an export: the gamification
 * engine knows the four document formats only.
 */
export function exportToICS(ics: string, filename: string) {
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  saveAs(blob, `${sanitizeFilename(filename)}.ics`);
}

export function exportToJSON(data: unknown, filename: string) {
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: "application/json;charset=utf-8" });
  saveAs(blob, `${sanitizeFilename(filename)}.json`);
  trackExport("json");
}

/**
 * html-to-image, loaded on the first PNG export: nearly every tool page
 * imports this module, and only a click on Export PNG needs the library. An
 * Export menu with a PNG item fetches it as it opens (export-button).
 */
function loadHtmlToImage() {
  return import("html-to-image");
}

/** The paper of the active theme (the class set by the toggle / boot script). */
function exportBackground(): string {
  if (typeof document === "undefined") return THEME_COLORS.light;
  const root = document.documentElement;
  if (root.classList.contains("hc")) return THEME_COLORS.hc;
  if (root.classList.contains("dark")) return THEME_COLORS.dark;
  return THEME_COLORS.light;
}

/** What a class can paint a part of an SVG with. */
const SVG_PAINT = [
  "color",
  "display",
  "fill",
  "fill-opacity",
  "font-family",
  "font-size",
  "font-weight",
  "opacity",
  "stroke",
  "stroke-dasharray",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-opacity",
  "stroke-width",
  "visibility",
];

/**
 * Writes the paint of every SVG part that has a class onto the part itself,
 * and returns the way back. html-to-image copies the parts of an SVG as they
 * stand, without their stylesheet, so a box or a line coloured by a class
 * (the dependency map, the hand-inked drawings) came out solid black.
 */
function paintSvgParts(root: HTMLElement): () => void {
  const parts = Array.from(root.querySelectorAll<SVGElement>("svg [class]")).map((part) => {
    const computed = getComputedStyle(part);
    return {
      part,
      before: part.getAttribute("style"),
      paint: SVG_PAINT.map((name) => [name, computed.getPropertyValue(name)] as const),
    };
  });
  // Every part read before any is written: a read after a write lays the page out again.
  for (const { part, paint } of parts) {
    for (const [name, value] of paint) if (value) part.style.setProperty(name, value);
  }
  return () => {
    for (const { part, before } of parts) {
      if (before === null) part.removeAttribute("style");
      else part.setAttribute("style", before);
    }
  };
}

/**
 * Gives every empty field its placeholder's colour as its text fill, and
 * returns the way back. html-to-image writes a field's text fill onto the
 * copy, where it wins over the placeholder's colour, so the examples in empty
 * fields came out as dark as typed text and the fields looked filled in.
 */
function paintPlaceholders(root: HTMLElement): () => void {
  const FILL = "-webkit-text-fill-color";
  const fields = Array.from(
    root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
      "input[placeholder], textarea[placeholder]"
    )
  )
    .filter((field) => field.value === "")
    .map((field) => ({ field, colour: getComputedStyle(field, "::placeholder").color }));
  for (const { field, colour } of fields) field.style.setProperty(FILL, colour);
  // Taken off, not put back as it was: a second export started during the
  // first would read the first one's colour and leave it on the page.
  return () => {
    for (const { field } of fields) field.style.removeProperty(FILL);
  };
}

/**
 * The picture html-to-image gives as a data: address, as a file. file-saver
 * fetches an address before it saves it, which the site's security policy
 * refuses with an error in the console; a file it saves as it is. No fetch
 * here either, for the same reason. A picture too large to draw comes back as
 * an empty address: that fails the export rather than saving a broken file.
 */
function pictureFile(dataUrl: string): Blob {
  const [head, data] = dataUrl.split(";base64,");
  if (!data) throw new Error("The picture is empty");
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: head.replace(/^data:/, "") });
}

export async function exportToPNG(
  element: HTMLElement,
  filename: string,
  options: { pixelRatio?: number; timeoutMs?: number } = {}
): Promise<void> {
  const { pixelRatio = 2, timeoutMs = 15_000 } = options;
  // Defer one frame so any in-flight framer-motion animation on the chart
  // wrapper can settle before the snapshot — avoids capturing a half-faded
  // chart on the first export after navigation. If the tab is backgrounded
  // rAF never fires, so race against a fallback timer.
  await new Promise<void>((resolve) => {
    let done = false;
    const fallback = setTimeout(() => {
      if (!done) {
        done = true;
        resolve();
      }
    }, 250);
    requestAnimationFrame(() => {
      if (!done) {
        done = true;
        clearTimeout(fallback);
        resolve();
      }
    });
  });

  // Bound the whole capture in case toPng hangs (rare in webkit on huge
  // SVG trees); without this the caller's UI sits in "Exporting…" forever.
  // The bound takes in loading the library; a library that can't load fails
  // the export the way a failed capture does.
  const dataUrl = await Promise.race([
    loadHtmlToImage().then(async ({ toPng }) => {
      const undo: ((() => void) | null)[] = [openForPicture(element)];
      try {
        // A part that watches its own size draws itself again in the next frames.
        if (undo[0]) await new Promise((resolve) => setTimeout(resolve, 120));
        undo.push(paintSvgParts(element), paintPlaceholders(element));
        return await toPng(element, {
          backgroundColor: exportBackground(),
          pixelRatio,
          // A picture that can't be fetched (a kudos card's panel offline, say)
          // is left blank instead of failing the whole export, and so is one
          // that came back as an error page (any status but 404), which fails
          // to decode.
          imagePlaceholder: BLANK_IMAGE,
          onImageErrorHandler: () => undefined,
          // A control marked EXPORT_SKIP stays on the page and out of the picture.
          filter: keepInExport,
        });
      } finally {
        // Last change first: opening the picture put back the styles it found.
        for (const back of undo.reverse()) back?.();
      }
    }),
    new Promise<string>((_, reject) =>
      setTimeout(() => reject(new Error("PNG export timed out")), timeoutMs)
    ),
  ]);
  saveAs(pictureFile(dataUrl), `${sanitizeFilename(filename)}.png`);
  trackExport("png");
}

// Lives in its own module so a Copy button needn't load html-to-image and
// file-saver; kept here too for the pages that already import it from export.
export { copyToClipboard } from "./clipboard";
