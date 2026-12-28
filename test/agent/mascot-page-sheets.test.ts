/**
 * The sheets on which Amr and his friends use the page's own buttons and cards (B001 to
 * B250): the spec, the files built from it, the table of what plays when, and the list the
 * Scenes tab shows.
 */
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { beats } from "@/components/agent/mascot/engine/album-script";
import { FRIEND_IDS } from "@/components/agent/mascot/engine/company/scripts";
import { ACT_BY_CODE, PAGE_ACTS } from "@/components/agent/mascot/engine/outing/acts";
import { onCell, reelOf } from "@/components/agent/mascot/engine/outing/reel";
import {
  PAGE_COLUMNS,
  PAGE_SCALE,
  PAGE_SHEETS,
  type PageSheet,
  type PageSheetId,
} from "@/components/agent/mascot/engine/outing/sheets";
import { PAGE_LIST, PAGE_THUMBS } from "@/components/agent/mascot/engine/outing/thumbs";

interface Spec {
  id: string;
  title: string;
  who: string[];
  at: string;
  floor?: number;
  still: number;
  sha256: string;
}
const root = process.cwd();
const spec = (
  JSON.parse(readFileSync(path.join(root, "docs/mascot/page-sheets.json"), "utf8")) as {
    sheets: Spec[];
  }
).sheets;
const onDisk = (url: string) => readFileSync(path.join(root, "public", url));
const hashOf = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex").slice(0, 8);
/** A transparent WebP has a VP8X header: canvas size minus one, 24-bit LE. */
const canvas = (bytes: Buffer) => [bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1];
const codes = Object.keys(PAGE_SHEETS) as PageSheetId[];
const sheetOf = (code: PageSheetId): PageSheet => PAGE_SHEETS[code];

describe("the files", () => {
  it("are one a sheet, named after their bytes, eight cells each, and nothing besides", () => {
    expect(codes).toEqual(spec.map((s) => s.id.toLowerCase()));
    for (const code of codes) {
      const sheet = sheetOf(code);
      const bytes = onDisk(sheet.src);
      expect(sheet.src, code).toBe(`/mascot/amr-${code}.${hashOf(bytes)}.webp`);
      expect(bytes.length, code).toBe(sheet.bytes);
      expect(bytes.length, code).toBeLessThan(320 * 1024);
      expect(canvas(bytes), code).toEqual([sheet.w * PAGE_COLUMNS, sheet.h * 2]);
      expect(sheet.box).toHaveLength(8);
    }
    const there = readdirSync(path.join(root, "public/mascot")).filter((f) =>
      /^amr-b\d{3}\./.test(f)
    );
    expect(there.sort()).toEqual(codes.map((c) => sheetOf(c).src.split("/").pop()).sort());
  });

  it("have a small picture each, in one atlas", () => {
    const bytes = onDisk(PAGE_THUMBS.src);
    expect(PAGE_THUMBS.src).toContain(`.${hashOf(bytes)}.webp`);
    expect(bytes.length).toBe(PAGE_THUMBS.bytes);
    expect(bytes.length).toBeLessThan(600 * 1024);
    expect(canvas(bytes)).toEqual([
      PAGE_THUMBS.columns * PAGE_THUMBS.cell.w,
      PAGE_THUMBS.rows * PAGE_THUMBS.cell.h,
    ]);
    expect(PAGE_LIST.length).toBeLessThanOrEqual(PAGE_THUMBS.columns * PAGE_THUMBS.rows);
  });
});

describe("the scenes", () => {
  it("are one a sheet, by the same name everywhere", () => {
    expect(PAGE_ACTS.map((a) => [a.code, a.title, a.who.join(" ")])).toEqual(
      spec.map((s) => [s.id.toLowerCase(), s.title, s.who.join(" ")])
    );
    expect(PAGE_LIST).toEqual(PAGE_ACTS.map((a) => [a.code, a.title, a.who.join(" ")]));
    expect(new Set(PAGE_ACTS.map((a) => a.title)).size).toBe(PAGE_ACTS.length);
    expect(ACT_BY_CODE.size).toBe(PAGE_ACTS.length);
  });

  it("are built and played with the same idea of how the page is used", () => {
    for (const s of spec) {
      const act = ACT_BY_CODE.get(s.id.toLowerCase() as PageSheetId)!;
      expect(act.use, s.id).toBe(s.at);
      expect(act.ground, s.id).toBe(s.floor);
      expect(act.still, s.id).toBe(s.still);
    }
  });

  it.each(PAGE_ACTS.map((a) => [a.code, a] as const))("%s can be played", (code, act) => {
    const sheet = sheetOf(code);
    act.who.forEach((id) => expect(["amr", ...FRIEND_IDS]).toContain(id));
    // What's narrower than any part of a page brings a card of its own.
    expect(act.parts.length > 0).toBe(act.use !== "through");
    expect(act.on.length).toBeGreaterThan(0);
    const slots = new Set<number>();
    for (const film of act.films) {
      const line = beats(film.line);
      expect(line.length).toBeGreaterThan(1);
      for (const [slot, ms] of line) {
        expect(slot).toBeGreaterThanOrEqual(1);
        expect(slot).toBeLessThanOrEqual(8);
        expect(ms).toBeGreaterThanOrEqual(70);
        slots.add(slot);
      }
      for (const by of [film.dx, film.dy]) if (by) expect(by).toHaveLength(8);
      if (act.use === "side" || act.use === "beside") expect(film.wall).toBeDefined();
      const reel = reelOf(act, film);
      expect(reel.ms).toBe(line.reduce((sum, [, ms]) => sum + ms, 0));
      // Every number is one, and the figure is about the size it's drawn at.
      for (const v of [reel.shape.on, reel.shape.boxes.flatMap((b) => Object.values(b))].flat())
        expect(Number.isFinite(v)).toBe(true);
    }
    expect(slots.has(act.still)).toBe(true);
    // The drawing's own corner and scale find its places again.
    const [x, y] = onCell(sheet, 192, 256);
    expect(x).toBeGreaterThan(-60);
    expect(x).toBeLessThan(sheet.w / PAGE_SCALE + 60);
    expect(y).toBeGreaterThan(-120);
    expect(y).toBeLessThan(sheet.h / PAGE_SCALE + 60);
  });
});
