import gsap from "gsap";
import { describe, expect, it } from "vitest";
import { HOLIDAY_IDS, loadTheme } from "@/lib/holiday/themes";
import type { HolidayId, HolidayOverlayContext } from "@/lib/holiday/types";

/**
 * How each theme's artwork is told to move. GSAP measures a `transformOrigin`
 * in px from the element's own box and an `svgOrigin` in the drawing's
 * coordinates, and its x and y take the place of a drawn translate(). Mixed up,
 * the continents leave the globe and the moon leaves its sky.
 */

type Vars = Record<string, unknown>;
type Move = { how: "set" | "to" | "from" | "fromTo"; target: Element; vars: Vars };

/** Run the theme's animation on a gsap that only writes down what it's told. */
async function movesOf(id: HolidayId) {
  const { overlay } = await loadTheme(id);
  const box = document.createElement("div");
  box.innerHTML = overlay!.svg;
  const svg = box.querySelector("svg")!;
  const moves: Move[] = [];
  const note = (how: Move["how"], targets: unknown, ...all: Vars[]) => {
    const list = targets instanceof Element ? [targets] : Array.from(targets as Iterable<Element>);
    for (const target of list) {
      for (const vars of all) moves.push({ how, target, vars });
    }
  };
  const timeline = (): object => {
    const tl = {
      set: (t: unknown, v: Vars) => (note("set", t, v), tl),
      to: (t: unknown, v: Vars) => (note("to", t, v), tl),
      from: (t: unknown, v: Vars) => (note("from", t, v), tl),
      fromTo: (t: unknown, a: Vars, b: Vars) => (note("fromTo", t, a, b), tl),
      add: () => tl,
      kill: () => tl,
    };
    return tl;
  };
  const gsap = { ...timeline(), timeline, killTweensOf: () => {} };
  overlay!.animate!(svg, {
    gsap: gsap as unknown as HolidayOverlayContext["gsap"],
    reducedMotion: false,
    windMultiplier: 1,
  });
  return { svg, moves };
}

describe("the holiday artwork's motion", () => {
  it.each(HOLIDAY_IDS)("turns and grows about points of the drawing on %s", async (id) => {
    const { svg, moves } = await movesOf(id);
    expect(moves.length).toBeGreaterThan(0);
    const [, , width, height] = svg.getAttribute("viewBox")!.split(" ").map(Number);
    for (const { vars } of moves) {
      expect(String(vars.transformOrigin ?? "")).not.toContain("px");
      if (vars.svgOrigin === undefined) continue;
      const [x, y] = String(vars.svgOrigin).split(" ").map(Number);
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(width);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(height);
    }
  });

  it.each(HOLIDAY_IDS)("says where a turning part's entrance ends on %s", async (id) => {
    // from() reads the end off the page, and for a part that already has its
    // svgOrigin that end is a little way off the point it turns about.
    const { moves } = await movesOf(id);
    const anchored = new Set(
      moves.filter((m) => m.how === "set" && "svgOrigin" in m.vars).map((m) => m.target)
    );
    const guessed = moves.filter(
      (m) => m.how === "from" && "scale" in m.vars && anchored.has(m.target)
    );
    expect(guessed).toEqual([]);
  });

  it("keeps the new moon in its sky on Hijri New Year", async () => {
    const { moves } = await movesOf("hijri-new-year");
    // Drawn at 110, 55 of a sky 220 by 110, 24 across from its middle.
    const drift = moves.filter((m) => m.target.matches("[data-hny-moon]") && "x" in m.vars);
    expect(drift).toHaveLength(3);
    for (const { vars } of drift) {
      expect(Math.abs((vars.x as number) - 110)).toBeLessThanOrEqual(20);
      expect(Math.abs((vars.y as number) - 55)).toBeLessThanOrEqual(12);
    }
  });

  it.each(HOLIDAY_IDS)("never fades a part out altogether once %s is up", async (id) => {
    // A pulse that starts while its part is still fading in takes the 0 it
    // finds there for one of its two ends, and the part blinks for ever.
    const { overlay } = await loadTheme(id);
    const box = document.createElement("div");
    box.innerHTML = overlay!.svg;
    document.body.append(box);
    const svg = box.querySelector("svg")!;
    const root = gsap.globalTimeline;
    const start = root.startTime() + root.time();
    const cleanup = overlay!.animate!(svg, { gsap, reducedMotion: false, windMultiplier: 1 });
    const parts = [svg, ...Array.from(svg.querySelectorAll<SVGElement>("*"))];
    const faded = new Set<string>();
    for (let t = 0; t < 12; t += 0.1) {
      gsap.updateRoot(start + t);
      if (t < 2) continue;
      for (const part of parts) {
        if (part.style.opacity !== "" && Number(part.style.opacity) < 0.15) {
          faded.add(part.outerHTML.slice(0, 40));
        }
      }
    }
    if (typeof cleanup === "function") cleanup();
    box.remove();
    expect(Array.from(faded)).toEqual([]);
  });
});
