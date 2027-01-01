import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AMR_PASS_ATTR,
  HOME,
  MIN_SHARE,
  chooseNudge,
  controlsUnder,
  otherSideLeft,
  placeRect,
  shownControl,
  type NudgeInput,
  type Rect,
} from "@/components/agent/mascot/mascot-nudge";

/**
 * Amr steps aside for the page's controls (mobile audit, 8 November 2026): at
 * 360x640 his hit box [283,547,42x89] sat on the retro timer's Start, and a tap
 * there opened his chat instead of starting the timer. The page is mocked as
 * boxes; elementsFromPoint returns what's under a point, topmost first.
 */

const VIEWPORT = { width: 360, height: 640, minTop: 56 };
/** His hit box at home on a 360 px phone. */
const HOME_BOX: Rect = { left: 283, top: 547, width: 42, height: 89 };

let page: { el: Element; box: Rect }[] = [];
let amr: HTMLElement;

function place(el: Element, box: Rect, parent: Element = document.body): Element {
  vi.spyOn(el, "getBoundingClientRect").mockReturnValue({
    ...box,
    x: box.left,
    y: box.top,
    right: box.left + box.width,
    bottom: box.top + box.height,
    toJSON: () => ({}),
  } as DOMRect);
  parent.appendChild(el);
  page.push({ el, box });
  return el;
}

function control(tag: string, box: Rect, attrs: Record<string, string> = {}): Element {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return place(el, box);
}

const elementsFromPoint = vi.fn((x: number, y: number) => {
  const under = page
    .filter(
      ({ box }) =>
        x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height
    )
    .map(({ el }) => el)
    .reverse(); // later boxes paint on top
  // Amr himself is on top of everything at home.
  const inAmr =
    x >= HOME_BOX.left &&
    x <= HOME_BOX.left + HOME_BOX.width &&
    y >= HOME_BOX.top &&
    y <= HOME_BOX.top + HOME_BOX.height;
  return [...(inAmr ? [amr] : []), ...under, document.body, document.documentElement];
});

function input(over: Partial<NudgeInput> = {}): NudgeInput {
  return {
    home: HOME_BOX,
    current: HOME,
    edge: "bottom",
    viewport: VIEWPORT,
    elementsFromPoint,
    ignore: (el) => el === amr || amr.contains(el),
    ...over,
  };
}

function setup() {
  page = [];
  document.body.innerHTML = "";
  amr = document.createElement("span");
  amr.setAttribute("data-mascot-hit", "");
  document.body.appendChild(amr);
}

afterEach(() => {
  vi.restoreAllMocks();
  elementsFromPoint.mockClear();
  document.body.innerHTML = "";
});

describe("placeRect", () => {
  it("lifts him off his edge and mirrors him to the other side", () => {
    expect(placeRect(HOME_BOX, { flip: false, lift: 48 }, "bottom", 360)).toEqual({
      ...HOME_BOX,
      top: 499,
    });
    expect(placeRect(HOME_BOX, { flip: true, lift: 0 }, "bottom", 360)).toEqual({
      ...HOME_BOX,
      left: 35,
    });
    // Parked under the header, a lift moves him down, away from it.
    expect(placeRect({ ...HOME_BOX, top: 70 }, { flip: false, lift: 48 }, "top", 360).top).toBe(
      118
    );
  });

  it("measures the other side past its own safe area, not this one's", () => {
    // An Android phone in landscape with a camera cutout on the left only: his
    // button sits 8 px in on either side, past that side's inset. At home on the
    // right (132 px box, hit box 37 px in, 58 wide) the hit box starts at 709.
    const insets = { left: 80, right: 0 };
    const home: Rect = { left: 812 - 8 - 132 + 37, top: 249, width: 58, height: 122 };
    const flipped = placeRect(home, { flip: true, lift: 0 }, "bottom", 812, insets);
    // On the left: 8 px past the 80 px cutout, then 37 px in.
    expect(flipped.left).toBe(8 + 80 + 37);
    // And back again lands on home (homeHitRect undoes a flip the same way).
    expect(otherSideLeft(flipped.left, flipped.width, 812, insets)).toBe(home.left);
    // Equal insets (an iPhone) are a plain mirror.
    expect(otherSideLeft(home.left, 58, 812, { left: 47, right: 47 })).toBe(812 - home.left - 58);
  });
});

describe("controlsUnder", () => {
  it("looks through Amr to the control a tap would have reached", () => {
    setup();
    const start = control("button", { left: 278, top: 547, width: 45, height: 44 });
    const found = controlsUnder(HOME_BOX, input());
    expect(found.map((c) => c.control)).toEqual([start]);
    expect(found[0].centre).toBe(true);
    expect(elementsFromPoint).toHaveBeenCalledTimes(15);
  });

  it("skips disabled controls, plain content and barely-grazed big controls", () => {
    setup();
    control("button", { left: 290, top: 560, width: 30, height: 30 }, { disabled: "" });
    control(
      "div",
      { left: 280, top: 600, width: 60, height: 30 },
      { role: "button", "aria-disabled": "true" }
    );
    control("p", { left: 0, top: 540, width: 360, height: 20 });
    // A full-width field whose last few px reach under his box: under 5% of it.
    control("input", { left: 16, top: 610, width: 271, height: 44 });
    expect(controlsUnder(HOME_BOX, input())).toEqual([]);
  });

  it("finds History between the columns of the wide Ask Amr launcher on a 320px phone", () => {
    setup();
    const history = control("button", { left: 210, top: 502, width: 42, height: 44 });
    const plate = { left: 204, top: 506, width: 108, height: 44 };
    expect(controlsUnder(plate, input()).map((c) => c.control)).toEqual([history]);
    expect(elementsFromPoint).toHaveBeenCalledTimes(15);
  });
  it("keeps the 16 px remove action on Model Migration clear with a mouse", () => {
    setup();
    const remove = control("button", { left: 1201, top: 786, width: 16, height: 16 });
    for (const home of [
      { left: 1164, top: 761, width: 109, height: 46 },
      { left: 1177, top: 684, width: 58, height: 122 },
    ]) {
      const desktop = input({
        home,
        viewport: { width: 1280, height: 810, minTop: 56 },
        finePointer: true,
        allowFlip: false,
      });
      expect(controlsUnder(home, desktop).map((c) => c.control)).toEqual([remove]);
      const move = chooseNudge(desktop);
      expect(move.flip).toBe(false);
      expect(move.lift).toBeGreaterThan(0);
      expect(controlsUnder(placeRect(home, move, "bottom", 1280), desktop)).toEqual([]);
    }
  });

  it("bounds the mouse hit tests even with oversized launcher text", () => {
    setup();
    const large = { left: 0, top: 0, width: 300, height: 180 };
    expect(controlsUnder(large, input({ finePointer: true }))).toEqual([]);
    expect(elementsFromPoint.mock.calls.length).toBeLessThanOrEqual(100);
  });

  it("finds a small focused button that lies between the sampled points", () => {
    setup();
    // An "x" of 14 px, below one row of points and above the next.
    const remove = control("button", { left: 288, top: 572, width: 14, height: 14 });
    expect(controlsUnder(HOME_BOX, input())).toEqual([]);
    const looking = { counts: (el: Element) => el === remove, look: remove };
    const found = controlsUnder(HOME_BOX, input(looking));
    expect(found.map((c) => c.control)).toEqual([remove]);
    expect(found[0].share).toBeCloseTo(1);
    expect(chooseNudge(input(looking))).not.toEqual(HOME);
  });

  it("steps aside for a colour or a pill whose own box is hidden", () => {
    setup();
    const label = control("label", { left: 290, top: 560, width: 28, height: 28 }) as HTMLElement;
    const radio = document.createElement("input");
    radio.type = "radio";
    place(radio, { left: 290, top: 560, width: 1, height: 1 }, label);
    const found = controlsUnder(HOME_BOX, input());
    expect(found.map((c) => c.control)).toEqual([label]);
    expect(shownControl(radio)).toBe(label);
    radio.disabled = true;
    expect(controlsUnder(HOME_BOX, input())).toEqual([]);
  });

  it("leaves the text of a field's label alone when the field itself is drawn", () => {
    setup();
    const label = control("label", { left: 290, top: 560, width: 28, height: 28 }) as HTMLElement;
    const box = document.createElement("input");
    place(box, { left: 20, top: 560, width: 200, height: 40 }, label);
    expect(controlsUnder(HOME_BOX, input())).toEqual([]);
    expect(shownControl(box)).toBe(box);
  });

  it("doesn't look for a focused button that isn't under him", () => {
    setup();
    const far = control("button", { left: 20, top: 100, width: 14, height: 14 });
    elementsFromPoint.mockClear();
    expect(controlsUnder(HOME_BOX, input({ look: far }))).toEqual([]);
    expect(elementsFromPoint).toHaveBeenCalledTimes(15);
  });

  describe("what's stacked above him", () => {
    // A tablet, Amr dragged to the top right: his hit box runs up under the
    // sticky header (z-index 100, over his 50), whose buttons stay tappable.
    const TOP_HOME: Rect = { left: 680, top: 10, width: 58, height: 122 };
    const HEADER: Rect = { left: 0, top: 0, width: 768, height: 56 };
    const inBox = (r: Rect, x: number, y: number) =>
      x >= r.left && x <= r.left + r.width && y >= r.top && y <= r.top + r.height;
    let header: HTMLElement;
    let menu: HTMLElement;

    function setupHeader() {
      setup();
      header = document.createElement("header");
      header.setAttribute("data-chrome", "header");
      menu = document.createElement("button");
      menu.setAttribute("aria-label", "Account");
      header.appendChild(menu);
      document.body.appendChild(header);
      vi.spyOn(menu, "getBoundingClientRect").mockReturnValue({
        left: 660,
        top: 6,
        width: 100,
        height: 44,
        x: 660,
        y: 6,
        right: 760,
        bottom: 50,
        toJSON: () => ({}),
      } as DOMRect);
    }

    /** The page, topmost first, with him standing at `at` (or nowhere). */
    function stackWithAmrAt(at: Rect | null) {
      return (x: number, y: number) => [
        ...(inBox(HEADER, x, y) ? [menu, header] : []),
        ...(at && inBox(at, x, y) ? [amr] : []),
        document.body,
      ];
    }

    it("doesn't count the header's buttons where he stands under it", () => {
      setupHeader();
      const hit = input({ elementsFromPoint: stackWithAmrAt(TOP_HOME) });
      expect(controlsUnder(TOP_HOME, hit)).toEqual([]);
      // So his home under the header is clear: no stepping down for good.
      expect(
        chooseNudge({
          ...hit,
          home: TOP_HOME,
          edge: "top",
          viewport: { width: 768, height: 1024, minTop: 56 },
        })
      ).toEqual(HOME);
    });

    it("comes home under the header once he has stepped away from it", () => {
      setupHeader();
      // He stepped 48 px down earlier; now the header's buttons are all that's at home.
      const stepped = placeRect(TOP_HOME, { flip: false, lift: 48 }, "top", 768);
      const hit = input({
        elementsFromPoint: stackWithAmrAt(stepped),
        above: (el) => !!el.closest("[data-chrome='header']"),
      });
      expect(
        chooseNudge({
          ...hit,
          home: TOP_HOME,
          current: { flip: false, lift: 48 },
          edge: "top",
          viewport: { width: 768, height: 1024, minTop: 56 },
        })
      ).toEqual(HOME);
    });

    it("still counts a page control under him", () => {
      setupHeader();
      const save = control("button", { left: 690, top: 80, width: 40, height: 40 });
      const base = stackWithAmrAt(TOP_HOME);
      const hit = input({
        // The page's button sits under him (he's on top of it).
        elementsFromPoint: (x, y) => {
          const s = base(x, y);
          return inBox({ left: 690, top: 80, width: 40, height: 40 }, x, y)
            ? [...s.slice(0, -1), save, document.body]
            : s;
        },
        above: (el) => !!el.closest("[data-chrome='header']"),
      });
      expect(controlsUnder(TOP_HOME, hit).map((c) => c.control)).toEqual([save]);
    });
  });
});

describe("chooseNudge", () => {
  it("stays home when nothing is under him", () => {
    setup();
    control("p", { left: 0, top: 500, width: 360, height: 140 });
    expect(chooseNudge(input())).toEqual(HOME);
  });

  it("steps up off the retro timer's Start button", () => {
    setup();
    // At 360x640, Vote phase: Start sits under his figure, nothing above it.
    control("button", { left: 278, top: 547, width: 45, height: 44 });
    control("button", { left: 12, top: 600, width: 50, height: 40 }); // Reset, bottom left
    // One step up still covers Start, the other side covers Reset: the other
    // side, one step up, is the smallest clear move.
    expect(chooseNudge(input())).toEqual({ flip: true, lift: 48 });
    // Something there too: two steps up on his own side.
    control("button", { left: 30, top: 500, width: 60, height: 44 });
    expect(chooseNudge(input())).toEqual({ flip: false, lift: 96 });
  });

  it("takes the smallest clear move: one step up before the other side", () => {
    setup();
    control("a", { left: 300, top: 600, width: 30, height: 30 }, { href: "/x" });
    expect(chooseNudge(input())).toEqual({ flip: false, lift: 48 });
  });

  it("goes to the other side when stepping up can't clear the control", () => {
    setup();
    // A tall control down the right edge.
    control("button", { left: 300, top: 300, width: 40, height: 340 });
    expect(chooseNudge(input())).toEqual({ flip: true, lift: 0 });
  });

  it("only steps up or down once the visitor has put him on a side", () => {
    setup();
    control("button", { left: 300, top: 300, width: 40, height: 340 });
    const n = chooseNudge(input({ allowFlip: false }));
    expect(n.flip).toBe(false);
    expect(elementsFromPoint.mock.calls.every(([x]) => x > 200)).toBe(true);
  });

  it("keeps where he stepped to while it's clear, and goes home once home is clear", () => {
    setup();
    control("button", { left: 300, top: 600, width: 30, height: 30 });
    // He's on the other side already, which is clear: no hop to the first clear spot.
    expect(chooseNudge(input({ current: { flip: true, lift: 0 } }))).toEqual({
      flip: true,
      lift: 0,
    });
    // The control scrolled away: back home.
    setup();
    expect(chooseNudge(input({ current: { flip: true, lift: 0 } }))).toEqual(HOME);
  });

  it("never steps above the header, and stays put when every spot is alike", () => {
    setup();
    control("button", { left: 250, top: 450, width: 110, height: 190 });
    control("button", { left: 0, top: 450, width: 110, height: 190 });
    // Only home and the other side fit below a header ending at 500.
    expect(chooseNudge(input({ viewport: { ...VIEWPORT, minTop: 500 } }))).toEqual(HOME);
    const asked = elementsFromPoint.mock.calls.map(([, y]) => y);
    expect(Math.min(...asked)).toBeGreaterThanOrEqual(500);
  });

  it("with a cutout on one side, judges the other side where he'd really land", () => {
    setup();
    // 812x375 landscape, a 80 px cutout on the left. His own side is covered all
    // the way up; on the left, a button sits where he'd really land (125-183),
    // and nothing sits where a plain mirror would put him (45-103).
    const home: Rect = { left: 709, top: 249, width: 58, height: 122 };
    control("button", { left: 700, top: 56, width: 75, height: 319 });
    control("button", { left: 120, top: 240, width: 70, height: 135 });
    const landscape = { width: 812, height: 375, minTop: 56 };
    const ask = (insets?: { left: number; right: number }) =>
      chooseNudge(input({ home, viewport: landscape, insets }));
    // A plain mirror would send him onto the button on the left.
    expect(ask()).toEqual({ flip: true, lift: 0 });
    // Measured past the cutout, the left is covered until he's 144 px up.
    expect(ask({ left: 80, right: 0 })).toEqual({ flip: true, lift: 144 });
  });

  describe("board content ([data-amr-pass])", () => {
    // The canvas board's world layer carries AMR_PASS_ATTR: its objects (a
    // vote's button, a timer's Start) move as the board pans, so he stays
    // in his corner over them. The board's chrome, out of that layer,
    // still counts. (Mobile-first Canvas PR 7; test/canvas/board-amr-pass
    // checks where the board puts it.)
    function board() {
      const world = document.createElement("div");
      world.setAttribute(AMR_PASS_ATTR, "");
      return world;
    }

    it("looks through a button on the board, and stays home", () => {
      setup();
      const viewport = place(board(), { left: 0, top: 56, width: 360, height: 584 });
      place(
        document.createElement("button"),
        { left: 278, top: 547, width: 45, height: 44 },
        viewport
      );
      expect(AMR_PASS_ATTR).toBe("data-amr-pass");
      expect(controlsUnder(HOME_BOX, input())).toEqual([]);
      expect(chooseNudge(input())).toEqual(HOME);
    });

    it("still steps aside for the board's chrome out of the marked layer", () => {
      setup();
      const viewport = place(board(), { left: 0, top: 56, width: 360, height: 584 });
      place(
        document.createElement("button"),
        { left: 278, top: 547, width: 45, height: 44 },
        viewport
      );
      // A stage control beside the viewport, painted over it.
      const fit = control("button", { left: 300, top: 600, width: 30, height: 30 });
      expect(controlsUnder(HOME_BOX, input()).map((c) => c.control)).toEqual([fit]);
      expect(chooseNudge(input())).not.toEqual(HOME);
    });
  });

  it.each([437, 452, 458, 502])(
    "leaves at least 95% of History tappable at y=%i even with actions filling both corners",
    (top) => {
      setup();
      const plate = { left: 204, top: 602, width: 108, height: 44 };
      const ui = input({ home: plate, viewport: { width: 320, height: 650, minTop: 56 } });
      control("button", { left: 29, top, width: 173, height: 44 });
      control("button", { left: 210, top, width: 42, height: 44 });
      control("button", { left: 29, top: top - 52, width: 146, height: 44 });
      control("button", { left: 12, top: top + 77, width: 296, height: 46 });
      control("button", { left: 12, top: top + 139, width: 296, height: 44 });
      control("button", { left: 12, top: top + 191, width: 296, height: 44 });
      const chosen = chooseNudge(ui);
      const at = placeRect(plate, chosen, ui.edge, ui.viewport.width);
      expect(at.top + at.height).toBeLessThan(top + 44 * MIN_SHARE);
      expect(controlsUnder(at, ui)).toEqual([]);
      expect(at.top).toBeGreaterThan(ui.viewport.minTop);
    }
  );
  it("with nowhere clear, moves off the control he'd block most", () => {
    setup();
    // Home sits on a small Delete button's middle; the other side on a corner of a bigger one.
    control("button", { left: 290, top: 560, width: 22, height: 22 });
    control("button", { left: 0, top: 540, width: 60, height: 100 });
    expect(chooseNudge(input({ viewport: { ...VIEWPORT, minTop: 500 } }))).toEqual({
      flip: true,
      lift: 0,
    });
  });
});
