/**
 * His pen marks (mascot-ink.tsx): each one belongs to a clip that exists, is cued
 * to a beat that clip has, and stays inside his cell. A drawn reaction carries its
 * own mark, placed for its own cells, never today's.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { ACT_CLIPS } from "@/components/agent/mascot/engine/clips";
import { ACT_UPGRADES } from "@/components/agent/mascot/engine/reaction-clips";
import { accents, MascotInk } from "@/components/agent/mascot/mascot-ink";

const clips = new Map(
  [...Object.values(ACT_CLIPS), ...Object.values(ACT_UPGRADES)].map((c) => [c.name, c])
);
const marks = Object.entries(accents).map(([name, mark]) => ({ name, mark: mark! }));
const drawn = marks.filter(({ name }) => name.startsWith("drawn:"));

afterEach(cleanup);

describe("Amr's pen marks", () => {
  it("each sits on a clip that exists, at a beat it has, inside his cell", () => {
    for (const { name, mark } of marks) {
      const clip = clips.get(name);
      expect(clip, name).toBeDefined();
      expect(clip!.steps[mark.step], `${name} has no beat ${mark.step}`).toBeDefined();
      expect(mark.x, name).toBeGreaterThan(12);
      expect(mark.x, name).toBeLessThan(180);
      expect(mark.y, name).toBeGreaterThan(12);
      expect(mark.y, name).toBeLessThan(196);
    }
  });

  it("a reaction with a mark today has one in its drawn version too", () => {
    const names = new Set(drawn.map(({ name }) => name));
    for (const { name } of marks) {
      if (name in ACT_UPGRADES) expect(names, name).toContain(`drawn:${name}`);
    }
  });

  it("starts with the beat it belongs to", () => {
    for (const { name, mark } of drawn) {
      const clip = clips.get(name)!;
      const { container } = render(<MascotInk clip={clip} src="/x.webp" />);
      const svg = container.querySelector<SVGElement>("[data-amr-ink]")!;
      expect(svg.dataset.amrInk, name).toBe(mark.glyph);
      const before = clip.steps.slice(0, mark.step).reduce((sum, s) => sum + s.ms, 0);
      expect(svg.querySelector<SVGElement>("[style]")!.style.animationDelay).toBe(`${before}ms`);
      cleanup();
    }
  });

  it("the wink's painted lid is today's only: the drawn wink closes his own eye", () => {
    const lids = (name: string) =>
      render(<MascotInk clip={clips.get(name)!} src="/x.webp" />).container.querySelectorAll(
        "div[style]"
      ).length;
    expect(lids("wink")).toBe(1);
    cleanup();
    expect(lids("drawn:wink")).toBe(0);
  });
});
