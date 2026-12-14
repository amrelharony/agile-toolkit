/**
 * Sticky text that fits (Canvas round 2, PR 9; lib/fit-text). An Auto
 * sticky's long text steps down from the auto size until it fits, as far
 * as 12 px; a set size keeps its size and fades out at the foot. The
 * search measures in one shared hidden box, only when the text, the box
 * or the size changes, keeps its answers, and measures once more when the
 * page's fonts have loaded.
 *
 * jsdom lays nothing out, so the measuring box's scrollHeight is a model
 * here: each character is half the font size wide, lines wrap at the
 * box's width, and a line is the font size times the line height.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import {
  FIT_TEXT_MIN,
  fitText,
  largestFitting,
  resetFitTextForTest,
  stickyDrawnFontSize,
  stickyFitBox,
  useFitText,
  type FitBox,
} from "@/app/(tools)/canvas/lib/fit-text";
import { stickyAutoFontSize } from "@/app/(tools)/canvas/lib/sticky-font";
import { ObjectRenderer } from "@/app/(tools)/canvas/components/object-renderer";
import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import { PropertyPanel } from "@/app/(tools)/canvas/components/property-panel";
import { nextFontSize } from "@/app/(tools)/canvas/components/property-sections/shared";
import { stickyFixture } from "./object-fixtures";

/** The modelled height of `text` at `size` in a box `width` wide. */
function modelHeight(text: string, size: number, width: number, lineHeight: number): number {
  const perLine = Math.max(1, Math.floor(width / (size * 0.5)));
  const lines = Math.max(1, Math.ceil(text.length / perLine));
  return Math.ceil(lines * size * lineHeight);
}

let measures = 0;
let restore: () => void;

beforeEach(() => {
  resetFitTextForTest();
  measures = 0;
  const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
  const own = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollHeight");
  Object.defineProperty(HTMLElement.prototype, "scrollHeight", {
    configurable: true,
    get(this: HTMLElement) {
      if (!this.hasAttribute("data-fit-text-measurer")) return 0;
      measures += 1;
      return modelHeight(
        this.textContent ?? "",
        parseFloat(this.style.fontSize),
        parseFloat(this.style.width),
        parseFloat(this.style.lineHeight)
      );
    },
  });
  restore = () => {
    if (own) Object.defineProperty(HTMLElement.prototype, "scrollHeight", own);
    else delete proto.scrollHeight;
  };
});

afterEach(() => {
  restore();
  resetFitTextForTest();
});

const LONG = "We kept missing the review because nobody owned the invite. ".repeat(4);
const VERY_LONG = "A retro note that goes on and on. ".repeat(40);

/** A default 200 x 160 Auto sticky's box with `content`. */
const autoBox = (content: string, extra: Partial<FitBox> = {}): FitBox =>
  stickyFitBox({ content, w: 200, h: 160, ...extra });

describe("largestFitting", () => {
  it("tries the largest first, and stops there when it fits", () => {
    const fits = vi.fn(() => true);
    expect(largestFitting(12, 22, fits)).toBe(22);
    expect(fits).toHaveBeenCalledTimes(1);
  });

  it("finds the largest size that fits by halving", () => {
    const fits = vi.fn((s: number) => s <= 15);
    expect(largestFitting(12, 64, fits)).toBe(15);
    // 64, then a search of 12..63: about log2(52) more.
    expect(fits.mock.calls.length).toBeLessThanOrEqual(8);
  });

  it("is null when even the smallest doesn't fit", () => {
    expect(largestFitting(12, 22, () => false)).toBeNull();
  });
});

describe("fitText", () => {
  it("leaves text that fits at its auto size, after one measure", () => {
    expect(fitText(autoBox("Ship it"))).toEqual({ fontSize: 22, overflows: false });
    expect(measures).toBe(1);
  });

  it("steps long text down to the largest size that fits", () => {
    const box = autoBox(LONG);
    const { fontSize, overflows } = fitText(box);
    // What the model fits in the 180 x 140 text box.
    const fitsAt = (s: number) => modelHeight(LONG, s, 180, 1.2) <= 140.5;
    expect(fitsAt(22)).toBe(false);
    expect(fontSize).toBeLessThan(22);
    expect(fontSize).toBeGreaterThanOrEqual(FIT_TEXT_MIN);
    expect(fitsAt(fontSize)).toBe(true);
    expect(fitsAt(fontSize + 1)).toBe(false);
    expect(overflows).toBe(false);
  });

  it("stops at 12 px, and fades what still runs over", () => {
    expect(fitText(autoBox(VERY_LONG))).toEqual({ fontSize: FIT_TEXT_MIN, overflows: true });
  });

  it("keeps a set size, and fades its overflow only when there is one", () => {
    const set = (content: string) =>
      fitText(stickyFitBox({ content, w: 200, h: 160, fontSize: 28 }));
    expect(set(LONG)).toEqual({ fontSize: 28, overflows: true });
    expect(set("Short")).toEqual({ fontSize: 28, overflows: false });
  });

  it("measures rich text by what it shows, and leaves nothing in the page", () => {
    const rich = `<p>${LONG}</p>`;
    expect(fitText(autoBox(rich))).toEqual(fitText(autoBox(LONG)));
    const box = document.querySelector("[data-fit-text-measurer]");
    expect(box?.getAttribute("aria-hidden")).toBe("true");
    expect(box?.textContent).toBe("");
  });

  it("measures nothing for a blank note (its placeholder)", () => {
    expect(fitText(autoBox("<p></p>"))).toEqual({ fontSize: 22, overflows: false });
    expect(measures).toBe(0);
  });

  it("keeps its answers: the same note and text measure once", () => {
    fitText(autoBox(LONG));
    const first = measures;
    expect(first).toBeGreaterThan(1);
    fitText(autoBox(LONG));
    expect(measures).toBe(first);
    // Another width is another answer.
    fitText(autoBox(LONG, { w: 260 }));
    expect(measures).toBeGreaterThan(first);
  });
});

describe("useFitText", () => {
  type Props = { content: string; w: number; x: number };
  const hook = (initialProps: Props) =>
    renderHook(({ content, w }: Props) => useFitText(stickyFitBox({ content, w, h: 160 })), {
      initialProps,
    });

  it("measures when the text or the box changes, never for a move", () => {
    const { result, rerender } = hook({ content: LONG, w: 200, x: 0 });
    expect(result.current.fontSize).toBeLessThan(22);
    const first = measures;
    // A drag: the note's place changes, its box and text don't. Even with
    // the kept answers gone, nothing is measured.
    resetFitTextForTest();
    for (let x = 1; x <= 30; x++) rerender({ content: LONG, w: 200, x });
    expect(measures).toBe(first);
    rerender({ content: LONG, w: 320, x: 30 });
    expect(measures).toBeGreaterThan(first);
  });

  it("measures once more when the page's fonts have loaded", async () => {
    let loaded: () => void = () => {};
    const ready = new Promise<void>((resolve) => (loaded = resolve));
    const fonts = { status: "loading", ready };
    Object.defineProperty(document, "fonts", { configurable: true, value: fonts });
    try {
      hook({ content: LONG, w: 200, x: 0 });
      const before = measures;
      await vi.waitFor(() => expect(measures).toBe(before));
      fonts.status = "loaded";
      loaded();
      await vi.waitFor(() => expect(measures).toBeGreaterThan(before));
    } finally {
      Reflect.deleteProperty(document, "fonts");
    }
  });

  it("measures nothing while it's off (a note drawn at low detail)", () => {
    renderHook(() => useFitText(stickyFitBox({ content: LONG, w: 200, h: 160 }), false));
    expect(measures).toBe(0);
  });
});

describe("a sticky's text on the board", () => {
  const root = (container: HTMLElement) =>
    container.querySelector<HTMLElement>('[data-canvas-object-kind="sticky"]')!;

  it("looks as before when its text fits: the auto size, no fade", () => {
    const { container } = render(
      <ObjectRenderer object={stickyFixture({ content: "Ship it" })} selected={false} />
    );
    expect(root(container).style.fontSize).toBe(`${stickyAutoFontSize(200, 160)}px`);
    expect(container.querySelector("[data-text-overflow]")).toBeNull();
    expect(root(container).textContent).toBe("Ship it");
  });

  it("Auto: long text is set smaller, so it stays on the note", () => {
    const { container } = render(
      <ObjectRenderer object={stickyFixture({ content: LONG })} selected={false} />
    );
    const size = parseFloat(root(container).style.fontSize);
    expect(size).toBeLessThan(22);
    expect(size).toBe(stickyDrawnFontSize({ content: LONG, w: 200, h: 160 }));
    expect(container.querySelector("[data-text-overflow]")).toBeNull();
  });

  it("a set size keeps its size; the overflow is clipped and fades at the foot", () => {
    const { container } = render(
      <ObjectRenderer object={stickyFixture({ content: LONG, fontSize: 28 })} selected={false} />
    );
    expect(root(container).style.fontSize).toBe("28px");
    const clip = container.querySelector<HTMLElement>("[data-text-overflow]");
    expect(clip).not.toBeNull();
    expect(clip!.style.overflow).toBe("hidden");
    expect(clip!.textContent).toBe(LONG);
  });

  it("Auto at 12 px that still runs over fades too", () => {
    const { container } = render(
      <ObjectRenderer object={stickyFixture({ content: VERY_LONG })} selected={false} />
    );
    expect(root(container).style.fontSize).toBe(`${FIT_TEXT_MIN}px`);
    expect(container.querySelector("[data-text-overflow]")).not.toBeNull();
  });

  it("stickyDrawnFontSize is the size it draws at, or the size Auto would", () => {
    // Auto would draw it smaller than the auto size, and does.
    const o = { content: LONG, w: 200, h: 160 };
    expect(stickyDrawnFontSize(o)).toBeLessThan(stickyAutoFontSize(200, 160));
    // With a set size it draws at that size; Auto would still fit it.
    expect(stickyDrawnFontSize({ ...o, fontSize: 28 })).toBe(28);
    expect(stickyDrawnFontSize({ ...o, fontSize: 28 }, true)).toBe(stickyDrawnFontSize(o));
  });
});

describe("the bar's Size, on an Auto note set smaller to fit", () => {
  afterEach(() => cleanup());

  // Fits the 180 x 140 text box at 16 px in the model, not at 17.
  const MEDIUM = "A note of medium length. ".repeat(6);

  it("reads the size the note draws at: Auto's tooltip, the stepper and its Larger", () => {
    const note = stickyFixture({ content: MEDIUM });
    const fitted = stickyDrawnFontSize(note);
    expect(fitted).toBeLessThan(stickyAutoFontSize(200, 160));
    expect(fitted).toBeGreaterThan(FIT_TEXT_MIN);
    const onPatch = vi.fn();
    render(
      <BoardPortalHost>
        <PropertyPanel
          selection={[note]}
          selectionBbox={{ x: 100, y: 200, w: 200, h: 160 }}
          camera={{ x: 0, y: 0, zoom: 1 }}
          viewportHeight={600}
          onPatch={onPatch}
        />
      </BoardPortalHost>
    );
    const auto = screen.getByRole("radio", { name: "Auto" });
    expect(auto).toHaveAttribute("aria-checked", "true");
    expect(auto).toHaveAttribute("title", `Auto · ${fitted} px`);
    fireEvent.click(screen.getByRole("button", { name: "Custom size" }));
    expect(screen.getByRole("spinbutton", { name: "Font size in px" })).toHaveValue(fitted);
    // One rung up from what it shows, not from the auto size it's fitted down from.
    fireEvent.click(screen.getByRole("button", { name: "Larger" }));
    expect(onPatch).toHaveBeenLastCalledWith([
      { id: note.id, patch: { fontSize: nextFontSize(fitted, 1) } },
    ]);
  });
});
