import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { CanvasPage } from "@/app/(tools)/product-canvas/canvas-page";
import { EvidenceMark, TestFlask } from "@/app/(tools)/product-canvas/canvas-art";
import { fitMarks } from "@/app/(tools)/product-canvas/fit-page";
import { CycleLine, cycleBars } from "@/app/(tools)/product-canvas/panels/cycle-line";
import { FORMAT_ART, VERDICT_ART, boxArt } from "@/lib/ink/drawings/options/product-canvas";
import type { Cycle } from "@/lib/product-canvas/bets";
import { BUILT_FORMATS, PRODUCT_FORMATS } from "@/lib/product-canvas/formats";
import { newCanvas } from "@/lib/product-canvas/model";
import {
  PRODUCT_CASE_VERDICTS,
  type ProductCanvas,
  type ProductCanvasFormat,
  type ProductCanvasItem,
} from "@/lib/stores/workspace-types";

/**
 * What Product Canvas draws: the canvas as one page (which boxes are filled, a line for
 * each line in them), the fit between customer and offer, and the cycles on one line of
 * days. The pictures repeat the page, so none of them adds a word to it.
 */

afterEach(cleanup);

const lines = (prefix: string, n: number, links: (string[] | undefined)[] = []) =>
  Array.from(
    { length: n },
    (_, i): ProductCanvasItem => ({
      id: `${prefix}${i}`,
      text: `${prefix} ${i}`,
      ...(links[i] ? { links: links[i] } : {}),
    })
  );

const canvas = (
  format: ProductCanvasFormat,
  sections: Record<string, ProductCanvasItem[]> = {},
  extra: Partial<ProductCanvas> = {}
): ProductCanvas => ({
  ...newCanvas({ id: "c", format, title: "Tapline", now: "2026-12-01T09:00:00.000Z" }),
  sections,
  ...extra,
});

describe("the canvas as one page", () => {
  it("has a pane for every box of every format, all empty on a new canvas", () => {
    for (const id of BUILT_FORMATS) {
      const { container } = render(<CanvasPage canvas={canvas(id)} />);
      const page = container.querySelector("[data-canvas-page]");
      expect(page, id).toHaveAttribute("aria-hidden", "true");
      expect(container.querySelectorAll("[data-filled]"), id).toHaveLength(0);
      expect(container.querySelectorAll("[data-pane]").length, id).toBeGreaterThan(3);
      cleanup();
    }
  });

  it("fills a pane once its box holds something", () => {
    const { container } = render(
      <CanvasPage canvas={canvas("lean-ux", { users: lines("u", 2), solutions: lines("s", 1) })} />
    );
    const filled = Array.from(container.querySelectorAll("[data-filled]"), (el) =>
      el.getAttribute("data-pane")
    );
    expect(filled.sort()).toEqual(["solutions", "users"]);
  });

  it("adds no words: a front page sets its headline by the stylesheet", () => {
    const { container } = render(
      <CanvasPage
        canvas={canvas("pr-faq", {
          headline: [{ id: "h", text: "Tapline takes cards on a phone" }],
          subheading: [{ id: "s", text: "No card machine to rent" }],
        })}
      />
    );
    expect(container.textContent).toBe("");
    expect(
      Array.from(container.querySelectorAll("[data-text]"), (el) => el.getAttribute("data-text"))
    ).toEqual(
      expect.arrayContaining(["Tapline takes cards on a phone", "No card machine to rent"])
    );
  });

  it("shows a pitch's appetite as a coin a week", () => {
    const { container } = render(
      <CanvasPage canvas={canvas("shape-up", {}, { appetiteWeeks: 6 })} />
    );
    expect(container.querySelector("[data-tally]")).toHaveAttribute("data-tally", "6/6");
  });
});

describe("the fit between customer and offer", () => {
  const fit = canvas("value-proposition", {
    pains: lines("p", 3),
    eases: lines("e", 2, [["p0", "p2"], ["gone"]]),
    gains: lines("g", 1),
    adds: [],
  });

  it("joins an offer line to each pain it eases, and to nothing that is gone", () => {
    const { pains, gains } = fitMarks(fit);
    expect(pains.joins).toHaveLength(2);
    expect(pains.wants.map((m) => m.linked)).toEqual([true, false, true]);
    expect(pains.gives.map((m) => m.linked)).toEqual([true, false]);
    expect(gains.joins).toHaveLength(0);
    expect(gains.wants.map((m) => m.linked)).toEqual([false]);
  });

  it("keeps the marks of a full box apart", () => {
    const { pains } = fitMarks(
      canvas("value-proposition", { pains: lines("p", 10), eases: lines("e", 10) })
    );
    for (const side of [pains.wants, pains.gives]) {
      side.slice(1).forEach((m, i) => {
        const before = side[i];
        expect(Math.hypot(m.x - before.x, m.y - before.y)).toBeGreaterThan(m.r * 2 - 0.3);
      });
    }
  });
});

describe("the cycles on one line", () => {
  const cycle = (number: number, start?: string, weeks?: number, end?: string): Cycle => ({
    number,
    name: `Cycle ${number}`,
    bets: [],
    ...(start ? { start, weeks, end } : {}),
  });

  it("draws each from its first day to its last, oldest first, and today among them", () => {
    // Ten weeks in all: two weeks, two free, six weeks.
    const { bars, lanes, now } = cycleBars(
      [cycle(3), cycle(2, "2026-10-29", 6, "2026-12-09"), cycle(1, "2026-10-01", 2, "2026-10-14")],
      "2026-11-05"
    );
    expect(bars.map((b) => b.number)).toEqual([1, 2]);
    expect(lanes).toBe(1);
    expect(bars[0].from).toBe(0);
    expect(bars[0].to).toBeCloseTo(0.2);
    expect(bars[1].from).toBeCloseTo(0.4);
    expect(bars[1].to).toBe(1);
    expect(now).toBeCloseTo(0.5);
  });

  it("gives cycles that share days a row each", () => {
    const { bars, lanes } = cycleBars(
      [cycle(1, "2026-10-01", 6, "2026-11-11"), cycle(2, "2026-10-15", 6, "2026-11-25")],
      "2030-01-01"
    );
    expect(lanes).toBe(2);
    expect(bars.map((b) => b.lane)).toEqual([0, 1]);
  });

  it("marks no today outside them, and draws nothing with no dates", () => {
    expect(cycleBars([cycle(1, "2026-10-01", 1, "2026-10-07")], "2026-10-08").now).toBeNull();
    const { container } = render(<CycleLine cycles={[cycle(1)]} today="2026-10-08" />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("the small parts", () => {
  it("has a picture for every format, box and verdict", () => {
    for (const id of BUILT_FORMATS) {
      expect(FORMAT_ART[id], id).toBeTruthy();
      for (const def of PRODUCT_FORMATS[id]?.sections ?? []) {
        expect(boxArt(id, def.id), `${id} ${def.id}`).toBeTruthy();
      }
    }
    for (const v of PRODUCT_CASE_VERDICTS) expect(VERDICT_ART[v], v).toBeTruthy();
  });

  it("gives no two boxes of a format's page the same picture", () => {
    // On the page the picture is all that says which box a pane stands for.
    for (const id of BUILT_FORMATS) {
      const names = (PRODUCT_FORMATS[id]?.sections ?? [])
        .filter((def) => !def.id.startsWith("pitch-"))
        .map((def) => boxArt(id, def.id)?.name);
      expect(new Set(names).size, `${id}: ${names.join(", ")}`).toBe(names.length);
    }
  });

  it("paints the chosen one of guess and fact only", () => {
    const painted = (chosen: boolean) => {
      const { container } = render(<EvidenceMark evidence="fact" chosen={chosen} />);
      const n = container.querySelectorAll(".ink-paint:not(.ink-fill-paper)").length;
      cleanup();
      return n;
    };
    expect(painted(false)).toBe(0);
    expect(painted(true)).toBeGreaterThan(0);
  });

  it("keeps a test's flask empty until it runs", () => {
    const { container } = render(<TestFlask state="drafted" />);
    expect(container.querySelectorAll(".ink-paint")).toHaveLength(1);
    cleanup();
    const run = render(<TestFlask state="validated" />);
    expect(run.container.querySelector(".ink-fill-success")).toBeTruthy();
  });
});
