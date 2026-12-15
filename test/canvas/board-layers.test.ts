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
import { BOARD_Z, IN_VIEWPORT_LAYERS } from "@/app/(tools)/canvas/lib/layers";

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

  it("pins the table: the stage, the viewport's own 1-20, and the portal host", () => {
    // Phase 2 made the viewport a stacking context and compressed the
    // in-viewport values (9990-10000 before) to 1-20, in the same order.
    // The drawers left the viewport for the portal host (boardSheet).
    expect(BOARD_Z).toEqual({
      emptyCard: "z-[5]",
      toolRail: "z-10",
      boardToolbar: "z-10",
      tagFilter: "z-10",
      zoomControls: "z-10",
      bottomRow: "z-10",
      topBar: "z-20",
      roleBadge: "z-20",
      findBar: "z-30",
      diagramPicker: 60,
      modal: "z-modal",
      guestChrome: "z-overlay",
      touchTips: "z-[1]",
      miniMap: "z-[2]",
      presenceChips: "z-[3]",
      connectorBanner: "z-[3]",
      syncState: "z-[3]",
      presentation: 4,
      presentationEmpty: "z-[4]",
      commentPins: 5,
      spotlight: 6,
      remoteSelection: 7,
      chatComposer: 7,
      remoteCursor: 8,
      wetInk: 8,
      laser: 8,
      reactions: 9,
      clusters: 9,
      authorTag: 9,
      sessionTimer: 9,
      alignGuides: 10,
      alignToolbar: 10,
      propertyPanel: 10,
      selectionOutline: 11,
      marquee: 12,
      holdRing: 12,
      rotationStem: 12,
      handles: 13,
      lassoFullNote: 13,
      statusSlot: 14,
      roleCard: 14,
      editAccessoryBar: "z-[15]",
      boardScrim: "z-[39]",
      boardSheet: "z-40",
      cardDetail: "z-40",
      boardDialog: "z-[41]",
      voiceListening: "z-[45]",
      voiceOverAmrSheet: "z-[9999]",
      objectMenu: 10000,
      boardMenu: 10000,
      chromeMenu: 10000,
      barPopover: 10000,
    });
  });

  it("keeps every layer inside the board viewport within 1-20", () => {
    const value = (v: string | number) =>
      typeof v === "number" ? v : Number(/\d+/.exec(v)?.[0] ?? NaN);
    for (const name of IN_VIEWPORT_LAYERS) {
      const z = value(BOARD_Z[name]);
      expect(z, name).toBeGreaterThanOrEqual(1);
      expect(z, name).toBeLessThanOrEqual(20);
    }
    // Under the stage's chrome only because the viewport is isolated.
    const canvas = readFileSync(
      path.join(ROOT, "src/app/(tools)/canvas/components/whiteboard-canvas.tsx"),
      "utf8"
    );
    const viewport = /role="application"[\s\S]*?className="([^"]+)"/.exec(canvas)?.[1] ?? "";
    expect(viewport.split(/\s+/)).toContain("isolate");
  });

  it("puts the board's sheets under Amr (z-50) and the site header, its menus over all", () => {
    for (const name of ["boardScrim", "boardSheet", "cardDetail", "boardDialog"] as const) {
      const z = Number(/\d+/.exec(BOARD_Z[name])?.[0]);
      expect(z, name).toBeLessThan(50);
      expect(z, name).toBeGreaterThan(30);
    }
    expect(Number(/\d+/.exec(BOARD_Z.boardScrim)?.[0])).toBeLessThan(
      Number(/\d+/.exec(BOARD_Z.boardSheet)?.[0])
    );
    // A dialog in the host (Send to…) over a sheet left open (the AI panel).
    expect(Number(/\d+/.exec(BOARD_Z.boardDialog)?.[0])).toBeGreaterThan(
      Number(/\d+/.exec(BOARD_Z.boardSheet)?.[0])
    );
    expect(BOARD_Z.objectMenu).toBeGreaterThanOrEqual(10000);
    expect(BOARD_Z.boardMenu).toBeGreaterThanOrEqual(10000);
  });

  it("puts an open mic's pill over the board's sheets, under Amr, and over his sheet", () => {
    // On a compact board the status slot and the top bar's mic say the mic
    // is open; a sheet covers both, so the pill shows over it instead.
    const z = (v: string) => Number(/\d+/.exec(v)?.[0]);
    const pill = z(BOARD_Z.voiceListening);
    for (const name of ["boardScrim", "boardSheet", "cardDetail", "boardDialog"] as const) {
      expect(pill, name).toBeGreaterThan(z(BOARD_Z[name]));
    }
    expect(pill).toBeLessThan(50);
    // Over Amr's phone sheet: z-50, and the site header's z-header (100)
    // while it's compact.
    expect(z(BOARD_Z.voiceOverAmrSheet)).toBeGreaterThan(100);
  });
});
