// @vitest-environment node
/**
 * The board's stacking order lives in one file, lib/layers.ts (BOARD_Z).
 * Before it, z values from 5 to 10000 were typed in place across the canvas
 * and the guest board, with no scheme to say where a new layer goes. This
 * scan keeps it that way: an arbitrary `z-[NN]` class, an inline zIndex of
 * 100 or more, or the app-wide `z-overlay` / `z-modal` / `z-toast` in those
 * folders fails, and points at BOARD_Z instead. Comment lines are skipped,
 * and lib/layers.ts is the one place the values are written.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BOARD_Z } from "@/app/(tools)/canvas/lib/layers";

const ROOT = path.resolve(__dirname, "../..");
const DIRS = ["src/app/(tools)/canvas", "src/app/(guest)/guest/canvas"];
const LAYERS_FILE = "src/app/(tools)/canvas/lib/layers.ts";

const ARBITRARY_Z = /(?<![\w-])(?:[a-z0-9-]+:)*!?-?z-\[[^\]\s]+\]/g;
const ARBITRARY_PROPERTY_Z = /\[z-index:[^\]\s]+\]/g;
const APP_Z = /(?<![\w-])(?:[a-z0-9-]+:)*!?z-(?:overlay|modal|toast)(?![\w-])/g;
const INLINE_Z = /zIndex["']?\s*[:=]\s*["'`]?(\d+)/g;

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

function isComment(line: string): boolean {
  const t = line.trim();
  return t.startsWith("//") || t.startsWith("/*") || t.startsWith("*") || t.startsWith("{/*");
}

/** Literal z values on one line, as "match" strings. */
function literalLayers(line: string): string[] {
  if (isComment(line)) return [];
  const all = (re: RegExp) => Array.from(line.matchAll(re));
  return [
    ...all(ARBITRARY_Z).map((m) => m[0]),
    ...all(ARBITRARY_PROPERTY_Z).map((m) => m[0]),
    ...all(APP_Z).map((m) => m[0]),
    ...all(INLINE_Z)
      .filter((m) => Number(m[1]) >= 100)
      .map((m) => m[0]),
  ];
}

describe("board layers", () => {
  it("has no literal z values in the canvas or guest board outside lib/layers.ts", () => {
    const findings: string[] = [];
    let scanned = 0;
    for (const dir of DIRS) {
      for (const file of walk(path.join(ROOT, dir))) {
        const rel = path.relative(ROOT, file).split(path.sep).join("/");
        if (rel === LAYERS_FILE) continue;
        scanned += 1;
        readFileSync(file, "utf8")
          .split("\n")
          .forEach((line, i) => {
            for (const match of literalLayers(line)) findings.push(`${rel}:${i + 1} ${match}`);
          });
      }
    }
    // Both folders were read (the parentheses in their names are real).
    expect(scanned).toBeGreaterThan(50);
    expect(findings, "name the layer in BOARD_Z (canvas/lib/layers.ts) and use that").toEqual([]);
  });

  it("catches what it is meant to catch, and skips comments", () => {
    expect(literalLayers('className="absolute z-[60] p-2"')).toEqual(["z-[60]"]);
    expect(literalLayers('className="sm:!z-[5]"')).toEqual(["sm:!z-[5]"]);
    expect(literalLayers('className="[z-index:7]"')).toEqual(["[z-index:7]"]);
    expect(literalLayers('className="fixed inset-0 z-modal"')).toEqual(["z-modal"]);
    expect(literalLayers("        zIndex: 9999,")).toEqual(["zIndex: 9999"]);
    // Under 100 inline is an object's own stacking (a table's header row).
    expect(literalLayers("        zIndex: 2,")).toEqual([]);
    expect(literalLayers("        zIndex: o.z,")).toEqual([]);
    // The ordinary scale (z-10, z-20 …) isn't flagged, nor is a comment.
    expect(literalLayers('className="absolute z-10"')).toEqual([]);
    expect(literalLayers("      // z-[60] lifts the drawer above everything")).toEqual([]);
    expect(literalLayers("   * the menu's z-modal and win only by stylesheet order")).toEqual([]);
  });

  it("writes class layers as whole Tailwind classes, so the content scan emits them", () => {
    for (const [name, value] of Object.entries(BOARD_Z)) {
      if (typeof value === "string") expect(value, name).toMatch(/^z-(?:\d+|\[\d+\]|[a-z]+)$/);
      else expect(Number.isInteger(value), name).toBe(true);
    }
  });

  it("keeps every value the call sites used before (phase 1 names them, moves nothing)", () => {
    // Phase 2 makes the viewport a stacking context and compresses the
    // in-viewport values; update this table with it.
    expect(BOARD_Z).toEqual({
      emptyCard: "z-[5]",
      touchTips: "z-[6]",
      toolRail: "z-10",
      boardToolbar: "z-10",
      tagFilter: "z-10",
      zoomControls: "z-10",
      miniMap: "z-10",
      voiceCorner: "z-20",
      roleBadge: "z-20",
      presenceChips: "z-20",
      connectorBanner: "z-20",
      findBar: "z-30",
      aiPanel: "z-30",
      activityPanel: "z-40",
      presentationEmpty: "z-40",
      commentDrawer: "z-[60]",
      presentation: 40,
      diagramPicker: 60,
      commentPins: 9990,
      spotlight: 9993,
      remoteSelection: 9994,
      chatComposer: 9994,
      remoteCursor: 9995,
      wetInk: 9995,
      reactions: 9996,
      clusters: 9996,
      alignGuides: 9997,
      alignToolbar: 9997,
      propertyPanel: 9997,
      selectMorePill: 9997,
      selectionOutline: 9998,
      marquee: 9999,
      holdRing: 9999,
      rotationStem: 9999,
      handles: 10000,
      lassoFullNote: 10000,
      objectMenu: 10000,
      boardMenu: 10000,
      tagsPopover: "z-[9998]",
      cardDetail: "z-[9999]",
      voiceListening: "z-[9999]",
      modal: "z-modal",
      guestChrome: "z-overlay",
      boardScrim: "z-[39]",
      boardSheet: "z-40",
    });
  });
});
