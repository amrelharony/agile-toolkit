/**
 * The link-preview images can't read CSS, so COMIC_PALETTE carries the Comic
 * theme's colours as hex. This keeps it equal to globals.css's `.light` block,
 * so a token change reaches the previews too.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { COMIC_PAGE, COMIC_PALETTE, PIGMENT_PALETTE, TONE_TOKEN } from "@/lib/ink/palette";
import { drawingToSvg } from "@/lib/ink/svg-string";
import { INK_TONES, TONE_VAR } from "@/lib/ink/types";
import { castsShadow } from "@/lib/ink/press";
import { PAGE_ART } from "@/lib/ink/drawings/pages";
import { SECTION_ART } from "@/lib/ink/drawings/sections";

const css = readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
const at = css.indexOf('[data-theme="light"] {');
const light = css.slice(at, css.indexOf("}", at));
const token = (name: string) => light.match(new RegExp(`${name}:\\s*(#[0-9a-f]{6})`, "i"))?.[1];

describe("COMIC_PALETTE", () => {
  it.each(INK_TONES.map((t) => [t] as const))("%s equals its Comic token", (tone) => {
    expect(TONE_VAR[tone]).toBe(`var(${TONE_TOKEN[tone]})`);
    expect(COMIC_PALETTE[tone].toLowerCase()).toBe(token(TONE_TOKEN[tone]));
  });

  it("keeps the page's paper and ink equal to the Comic tokens", () => {
    expect(COMIC_PAGE.bg).toBe(token("--bg"));
    expect(COMIC_PAGE.border).toBe(token("--border"));
  });
});

describe("PIGMENT_PALETTE", () => {
  it.each(INK_TONES.filter((t) => !["ink", "sub", "paper"].includes(t)).map((t) => [t] as const))(
    "%s equals its pigment token, and the drawing's CSS paints with it",
    (tone) => {
      expect(PIGMENT_PALETTE[tone]).toBe(
        css.match(new RegExp(`--pigment-${tone}:\\s*(#[0-9a-f]{6})`))?.[1]
      );
      expect(css).toMatch(
        new RegExp(
          `:is\\(\\.ink-fill, \\.ink-wash, \\.ink-glaze, \\.ink-paint, \\.ink-tint\\)\\.ink-fill-${tone} \\{\\s*fill: var\\(--pigment-${tone}\\)`
        )
      );
    }
  );
});

describe("drawingToSvg", () => {
  it("writes a standalone, still SVG with the palette's ink and the pigments' paint", () => {
    const svg = drawingToSvg(SECTION_ART.plan, COMIC_PALETTE, 200);
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 96 96"/);
    expect(svg).toContain(`fill="${COMIC_PALETTE.ink}" fill-opacity="1"`);
    expect(svg).toContain(`fill="${PIGMENT_PALETTE.warning}" fill-opacity="0.6"`);
    expect(svg).not.toMatch(/var\(|class=|filter|animation/);
  });

  it("casts the same paper shadows as the page: none under a figure cut off at an edge", () => {
    const squad = PAGE_ART.squad;
    const svg = drawingToSvg(squad, COMIC_PALETTE);
    const cast = squad.strokes.filter(castsShadow).length;
    expect(cast).toBeLessThan(squad.strokes.filter((s) => s.fill === "paper").length);
    expect(svg.match(/fill-opacity="0\.09"/g)).toHaveLength(cast);
  });
});
