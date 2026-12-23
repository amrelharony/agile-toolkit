import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { fireEvent, render } from "@testing-library/react";

const quiet = vi.hoisted(() => vi.fn(() => false));
vi.mock("@/lib/notify/quiet-now", () => ({ isQuietNow: quiet }));

import { InkArt } from "@/components/ink/ink-art";
import { InkPlay } from "@/components/ink/ink-play";
import { InkScene } from "@/components/ink/ink-scene";
import { JOB_ART } from "@/lib/ink/drawings/jobs";
import { PAGE_ART } from "@/lib/ink/drawings/pages";
import { HOME_HERO } from "@/lib/ink/drawings/scenes/home-hero";
import { InkScribble } from "@/components/ink/ink-scribble";
import { SECTION_ART } from "@/lib/ink/drawings/sections";
import { castsShadow } from "@/lib/ink/press";
import { washPath } from "@/lib/ink/wash";
import { ring } from "@/lib/ink/pen";

const plan = SECTION_ART.plan;

describe("InkArt", () => {
  it("is decorative: hidden from assistive tech, never focusable, tagged for tooling", () => {
    const { container } = render(<InkArt drawing={plan} />);
    const svg = container.querySelector("svg")!;
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.getAttribute("focusable")).toBe("false");
    expect(svg.getAttribute("data-ink")).toBe("plan");
    expect(svg.classList.contains("ink-art")).toBe(true);
  });

  it("draws every stroke along a unit path length, one after another", () => {
    const { container } = render(<InkArt drawing={plan} />);
    const lines = Array.from(container.querySelectorAll("path.ink-line"));
    expect(lines).toHaveLength(plan.strokes.length);
    const delays = lines.map((p) => {
      expect(p.getAttribute("pathLength")).toBe("1");
      return parseInt((p as SVGPathElement).style.getPropertyValue("--ink-delay"), 10);
    });
    for (let i = 1; i < delays.length; i++) expect(delays[i]).toBeGreaterThan(delays[i - 1]);
  });

  it("paints a stroke's fill just before its own outline", () => {
    const { container } = render(<InkArt drawing={plan} />);
    const paths = Array.from(container.querySelectorAll("path"));
    const note = paths.findIndex((p) => p.classList.contains("ink-fill-warning"));
    expect(note).toBeGreaterThan(-1);
    expect(paths[note + 1].classList.contains("ink-line")).toBe(true);
  });

  it("colours with theme tone classes, never a hex value", () => {
    const html = renderToStaticMarkup(<InkArt drawing={plan} />);
    expect(html).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(html).toContain("ink-tone-ink");
    expect(html).toContain("ink-fill-accent2");
  });

  it("boils and stays still only when asked", () => {
    const plain = render(<InkArt drawing={plan} />).container.querySelector("svg")!;
    expect(plain.classList.contains("ink-boil")).toBe(false);
    expect(plain.classList.contains("ink-still")).toBe(false);
    const both = render(<InkArt drawing={plan} boil still />).container.querySelector("svg")!;
    expect(both.classList.contains("ink-boil")).toBe(true);
    expect(both.classList.contains("ink-still")).toBe(true);
  });

  it("renders the same markup every time, so hydration matches the server", () => {
    expect(renderToStaticMarkup(<InkArt drawing={plan} />)).toBe(
      renderToStaticMarkup(<InkArt drawing={plan} />)
    );
    const shape = { cx: 10, cy: 10, rx: 5, ry: 4, seed: 9 };
    expect(washPath(shape)).toBe(washPath(shape));
    expect(washPath(shape)).not.toBe(washPath({ ...shape, seed: 10 }));
  });

  it("closes a ring past its own start, like a pen", () => {
    expect(ring(10, 10, 5)).toMatch(/^M[\d.]+ [\d.]+A5 5 0 0 1 [\d.]+ [\d.]+A5 5 0 1 1 /);
  });

  it("marks the loading scribble so its loop applies", () => {
    const svg = render(<InkScribble />).container.querySelector("svg")!;
    expect(svg.classList.contains("ink-scribble")).toBe(true);
    expect(svg.getAttribute("data-ink")).toBe("scribble");
  });

  it("adds pressure, a glaze and paper shadows only to a rich drawing", () => {
    const plain = render(<InkArt drawing={plan} />).container;
    expect(plain.querySelector("clipPath, .ink-glaze, .ink-shade")).toBeNull();
    const rich = render(<InkArt drawing={plan} rich />).container;
    const lines = Array.from(rich.querySelectorAll("path.ink-line"));
    expect(lines).toHaveLength(plan.strokes.length);
    for (const line of lines) {
      const ref = line.getAttribute("clip-path")!.match(/^url\(#([\w-]+)\)$/)![1];
      expect(rich.querySelector(`clipPath#${ref} path`)?.getAttribute("d")).toMatch(/^M/);
    }
    expect(rich.querySelector(".ink-glaze")).not.toBeNull();
    // Only paper lies on something, so only a paper fill casts a shadow.
    expect(rich.querySelector(".ink-shade")).toBeNull();
    const retro = render(<InkArt drawing={JOB_ART["run-retro"]} rich />).container;
    expect(retro.querySelectorAll(".ink-shade")).toHaveLength(
      JOB_ART["run-retro"].strokes.filter((s) => s.fill === "paper").length
    );
  });

  it("lays no shadow under a figure cut off at the shoulders", () => {
    const squad = PAGE_ART.squad;
    const paper = squad.strokes.filter((s) => s.fill === "paper").length;
    const cast = squad.strokes.filter(castsShadow).length;
    expect(cast).toBeLessThan(paper);
    const { container } = render(<InkArt drawing={squad} rich />);
    expect(container.querySelectorAll(".ink-shade")).toHaveLength(cast);
  });

  it("gives two copies on one page clip ids of their own", () => {
    const { container } = render(
      <>
        <InkArt drawing={plan} rich />
        <InkArt drawing={plan} rich />
      </>
    );
    const ids = Array.from(container.querySelectorAll("clipPath")).map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("groups strokes in a row that name the same part, so they move as one", () => {
    const { container } = render(<InkArt drawing={JOB_ART["run-retro"]} rich />);
    const strokes = JOB_ART["run-retro"].strokes;
    const runs = strokes.filter((s, i) => s.part && s.part !== strokes[i - 1]?.part);
    const parts = Array.from(container.querySelectorAll("g.ink-part"));
    expect(parts.map((g) => g.getAttribute("class"))).toEqual(
      runs.map((s) => `ink-part ink-part-${s.part}`)
    );
    expect(container.querySelectorAll("path.ink-line")).toHaveLength(strokes.length);
  });
});

describe("InkScene", () => {
  it("is one decorative box with a layer per drawing, at its depth", () => {
    const { container } = render(<InkScene scene={HOME_HERO} />);
    const box = container.querySelector('[data-ink-scene="home-hero"]')!;
    expect(box).toHaveAttribute("aria-hidden", "true");
    expect(box).not.toHaveAttribute("role");
    expect(box).not.toHaveAttribute("tabindex");
    const layers = Array.from(box.querySelectorAll<HTMLElement>(".ink-layer"));
    expect(layers.map((l) => Number(l.style.getPropertyValue("--ink-depth")))).toEqual(
      HOME_HERO.layers.map((l) => l.depth)
    );
  });

  it("inks in again when clicked, but not in a quiet context", () => {
    const { container } = render(<InkScene scene={HOME_HERO} />);
    const first = container.querySelector(".ink-layer")!;
    quiet.mockReturnValue(true);
    fireEvent.click(container.querySelector("[data-ink-scene]")!);
    expect(container.querySelector(".ink-layer")).toBe(first);
    quiet.mockReturnValue(false);
    fireEvent.click(container.querySelector("[data-ink-scene]")!);
    expect(container.querySelector(".ink-layer")).not.toBe(first);
  });
});

describe("InkPlay", () => {
  it("inks in again when clicked, but not in a quiet context", () => {
    const { container } = render(<InkPlay drawing={plan} />);
    const box = container.querySelector(".ink-lean")!;
    expect(box).toHaveAttribute("aria-hidden", "true");
    const first = box.querySelector("svg")!;
    quiet.mockReturnValue(true);
    fireEvent.click(box);
    expect(box.querySelector("svg")).toBe(first);
    quiet.mockReturnValue(false);
    fireEvent.click(box);
    expect(box.querySelector("svg")).not.toBe(first);
  });
});
