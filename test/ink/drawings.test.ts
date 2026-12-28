/**
 * Ink drawings are data (lib/ink/drawings), drawn by hand in code. These checks
 * keep them honest: every navigation section has its picture, every colour is
 * a theme tone (never a hex), paths are plain path data, and each drawing stays
 * within its size budget, since the section set ships with every tool page.
 */
import { describe, expect, it } from "vitest";
import { SECTIONS } from "@/lib/constants/sections";
import { SECTION_ART, SECTION_TONE } from "@/lib/ink/drawings/sections";
import { PAGE_ART } from "@/lib/ink/drawings/pages";
import { CHART_AXES, CHART_LINE, LOADING_BOARD, MARKS } from "@/lib/ink/drawings/marks";
import { HOME_HERO } from "@/lib/ink/drawings/scenes/home-hero";
import { AHWA } from "@/lib/ink/drawings/scenes/places/ahwa";
import { ROOF } from "@/lib/ink/drawings/scenes/places/roof";
import { THEATRE } from "@/lib/ink/drawings/scenes/places/theatre";
import { WORKSHOP } from "@/lib/ink/drawings/scenes/places/workshop";
import { JOB_ART } from "@/lib/ink/drawings/jobs";
import { JOBS } from "@/lib/constants/jobs";
import { getSectionForTool } from "@/lib/constants/sections";
import { NOT_FOUND_SCENE } from "@/lib/ink/drawings/scenes/not-found";
import { ERROR_SCENE } from "@/lib/ink/drawings/scenes/error";
import { INK_PARTS, INK_TONES, type InkDrawing } from "@/lib/ink/types";

const SPOTS: InkDrawing[] = [...Object.values(SECTION_ART), ...Object.values(PAGE_ART)];
const SCENES: InkDrawing[] = [NOT_FOUND_SCENE, ERROR_SCENE];
/** Home's opening (components/home/opening): the room it comes with, and the other places. */
const PLACES = [HOME_HERO, AHWA, ROOF, THEATRE, WORKSHOP];
const HERO: InkDrawing[] = PLACES.flatMap((p) => p.layers.map((l) => l.drawing));
const JOB_SCENES: InkDrawing[] = Object.values(JOB_ART);
const ALL: InkDrawing[] = [
  ...SPOTS,
  ...SCENES,
  ...HERO,
  ...JOB_SCENES,
  ...Object.values(MARKS),
  CHART_AXES,
  CHART_LINE,
  LOADING_BOARD,
];

const PATH = /^M[\d.\s,MLHVQTCSAZmlhvqtcsaz-]+$/;
const bytes = (d: InkDrawing) =>
  d.strokes.reduce((n, s) => n + s.d.length + (s.fillD?.length ?? 0), 0);

describe("ink drawings", () => {
  it("gives every navigation section a drawing and a tone", () => {
    for (const section of SECTIONS) {
      expect(SECTION_ART[section.id], section.id).toBeDefined();
      expect(SECTION_TONE[section.id], section.id).toBeDefined();
    }
  });

  it("names every drawing uniquely", () => {
    const names = ALL.map((d) => d.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it.each(ALL.map((d) => [d.name, d] as const))(
    "%s uses plain path data and theme tones only",
    (_, d) => {
      expect(d.viewBox).toMatch(/^0 0 \d+ \d+$/);
      for (const s of d.strokes) {
        expect(s.d).toMatch(PATH);
        if (s.fillD) expect(s.fillD).toMatch(PATH);
        for (const tone of [s.tone, s.fill]) {
          if (tone) expect(INK_TONES).toContain(tone);
        }
        if (s.part) expect(INK_PARTS).toContain(s.part);
      }
      for (const w of d.washes ?? []) expect(INK_TONES).toContain(w.tone);
      expect(JSON.stringify(d)).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    }
  );

  it("keeps spot art small: at most 24 strokes and 2 KB of path data each", () => {
    for (const d of SPOTS) {
      expect(d.viewBox, d.name).toBe("0 0 96 96");
      expect(d.strokes.length, d.name).toBeLessThanOrEqual(24);
      expect(bytes(d), d.name).toBeLessThanOrEqual(2048);
    }
  });

  it("keeps the section set, which every tool page downloads, under 16 KB", () => {
    const total = Object.values(SECTION_ART).reduce((n, d) => n + bytes(d), 0);
    expect(total).toBeLessThanOrEqual(16 * 1024);
  });

  it("keeps each scene under 8 KB of path data", () => {
    for (const d of SCENES) {
      expect(d.viewBox, d.name).toBe("0 0 320 200");
      expect(bytes(d), d.name).toBeLessThanOrEqual(8 * 1024);
    }
  });

  it.each(PLACES.map((p) => [p.name, p] as const))(
    "keeps the layers of home's %s on one frame, under 8 KB of path data together",
    (_, place) => {
      expect(place.viewBox).toBe(HOME_HERO.viewBox);
      const drawings = place.layers.map((l) => l.drawing);
      for (const d of drawings) expect(d.viewBox, d.name).toBe(place.viewBox);
      expect(drawings.reduce((n, d) => n + bytes(d), 0)).toBeLessThanOrEqual(8 * 1024);
      // Back to front, so near things pass in front of far ones.
      const depths = place.layers.map((l) => l.depth);
      expect(depths).toEqual([...depths].sort((a, b) => a - b));
      // The figures stand between the two: something behind them, something nearer than they are.
      expect(depths[0]).toBeLessThan(1);
      expect(depths[depths.length - 1]).toBeGreaterThanOrEqual(1);
    }
  );

  it("gives every job a small scene in its tool's section wash, with a part that moves", () => {
    expect(Object.keys(JOB_ART).sort()).toEqual(JOBS.map((j) => j.id).sort());
    for (const job of JOBS) {
      const d = JOB_ART[job.id];
      expect(d.viewBox, job.id).toBe("0 0 160 96");
      expect(bytes(d), job.id).toBeLessThanOrEqual(2048);
      expect(d.washes![0].tone, job.id).toBe(
        SECTION_TONE[getSectionForTool(job.primaryToolId)!.id]
      );
      expect(
        d.strokes.some((s) => s.part),
        job.id
      ).toBe(true);
    }
  });
});
