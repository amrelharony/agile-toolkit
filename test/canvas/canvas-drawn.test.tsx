/**
 * What the board's drawn objects work out from data: a count, a length, a
 * place. Zero, a usual one, and more than there is room for.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ObjectRenderer } from "@/app/(tools)/canvas/components/object-renderer";
import {
  boxPath,
  connectorInk,
  foldSize,
  inkMixHex,
  limbPath,
  lineInk,
  noteCorners,
  penDashes,
  shapeInk,
  strokeInk,
  timerDial,
} from "@/app/(tools)/canvas/lib/object-ink";
import { routeConnector } from "@/lib/geometry/path-routing";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { paintDrawings } from "@/lib/utils/paint-drawings";
import { exportPng, exportSvg } from "@/lib/whiteboard/export";
import { SHAPE_KINDS } from "@/lib/whiteboard/shape-kinds";
import {
  cardFixture,
  diagramShapeFixture,
  stickyFixture,
  tableFixture,
  timerFixture,
  votingFixture,
} from "./object-fixtures";

afterEach(cleanup);

describe("a sticky's stick-on dots", () => {
  const dots = (dotVotes: number) => {
    const { container } = render(
      <ObjectRenderer object={stickyFixture({ dotVotes })} selected={false} />
    );
    const drawn = container.querySelector("[data-dots]")?.getAttribute("data-dots");
    cleanup();
    return drawn;
  };

  it("draws one for each vote up to five, and none with no votes", () => {
    expect(dots(0)).toBeUndefined();
    expect(dots(1)).toBe("1");
    expect(dots(5)).toBe("5");
    // The count beside them says the rest.
    expect(dots(57)).toBe("5");
  });
});

describe("a sticky's paper", () => {
  it("turns its corner by a size that leaves the words their room", () => {
    expect(foldSize(200, 160)).toBe(12);
    expect(foldSize(60, 50)).toBe(10);
    expect(foldSize(10, 10)).toBe(2);
  });

  it("is drawn inside its own box, however small", () => {
    for (const [w, h] of [
      [200, 160],
      [24, 12],
      [4, 2],
    ]) {
      const d = boxPath(10, 20, w, h, noteCorners(foldSize(w, h)));
      // Every pair of numbers after a letter's radii is a place in the box.
      const places = Array.from(d.matchAll(/(?:[ML]|A\S+ \S+ 0 0 1 )(-?[\d.]+) (-?[\d.]+)/g));
      expect(places.length).toBeGreaterThanOrEqual(8);
      for (const [, x, y] of places) {
        expect(Number(x)).toBeGreaterThanOrEqual(10);
        expect(Number(x)).toBeLessThanOrEqual(10 + w);
        expect(Number(y)).toBeGreaterThanOrEqual(20);
        expect(Number(y)).toBeLessThanOrEqual(20 + h);
      }
    }
  });

  it("mixes two hex colours, and leaves one it can't read", () => {
    expect(inkMixHex("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(inkMixHex("#0b0f17", "#fde68a", 1)).toBe("#0b0f17");
    expect(inkMixHex("tomato", "#ffffff", 0.5)).toBe("tomato");
  });
});

/** Every number of a path, two by two: its places, for paths without arcs. */
const placesOf = (d: string) => {
  const v = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  return Array.from({ length: v.length / 2 }, (_, i) => ({ x: v[i * 2], y: v[i * 2 + 1] }));
};

/** Places along a path itself: a curve's controls aren't on it, an arc is taken by its ends. */
const along = (d: string) => {
  const out: { x: number; y: number }[] = [];
  let at = { x: 0, y: 0 };
  for (const [, command, rest] of Array.from(d.matchAll(/([MHVLCQA])([^MHVLCQAZ]*)/g))) {
    const v = (rest.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    if (command === "H") at = { ...at, x: v[0] };
    else if (command === "V") at = { ...at, y: v[0] };
    else {
      const to = { x: v[v.length - 2], y: v[v.length - 1] };
      const steps = command === "C" || command === "Q" ? 12 : 1;
      for (let i = 1; i < steps; i++) {
        const [t, u] = [i / steps, 1 - i / steps];
        const one = (from: number, k: 0 | 1, end: number) =>
          command === "C"
            ? u ** 3 * from + 3 * u * u * t * v[k] + 3 * u * t * t * v[k + 2] + t ** 3 * end
            : u * u * from + 2 * u * t * v[k] + t * t * end;
        out.push({ x: one(at.x, 0, to.x), y: one(at.y, 1, to.y) });
      }
      at = to;
    }
    out.push(at);
  }
  return out;
};

describe("lines and connectors", () => {
  const from = { x: 0, y: 0 };
  const to = { x: 200, y: 0 };

  it("end exactly where they did, and stray by no more than a pixel or two on the way", () => {
    const { shaft, heads } = lineInk(from, to, {
      width: 2,
      headStart: false,
      headEnd: false,
      id: "a",
    });
    const places = placesOf(shaft);
    expect(places[0]).toEqual(from);
    expect(places[places.length - 1]).toEqual(to);
    for (const p of places) expect(Math.abs(p.y)).toBeLessThanOrEqual(2);
    expect(heads).toEqual([]);
  });

  it("put a head's tip on the end, the shaft stopping inside it", () => {
    const { shaft, heads } = lineInk(from, to, {
      width: 2,
      headStart: true,
      headEnd: true,
      id: "a",
    });
    expect(heads.map((points) => points.split(" ")[0])).toEqual(["200,0", "0,0"]);
    const places = placesOf(shaft);
    expect(places[0].x).toBeGreaterThan(0);
    expect(places[0].x).toBeLessThan(8);
    expect(places[places.length - 1].x).toBeLessThan(200);
    expect(places[places.length - 1].x).toBeGreaterThan(192);
  });

  it("a line of no length still draws", () => {
    const { shaft } = lineInk(from, from, { width: 2, headStart: true, headEnd: true, id: "a" });
    expect(shaft).not.toMatch(/NaN|Infinity/);
  });

  it("an elbow's corners are eased, and each end has its head or its dot", () => {
    const path = routeConnector(
      { x: 0, y: 0, w: 100, h: 60 },
      { x: 300, y: 200, w: 100, h: 60 },
      "orthogonal"
    );
    const ink = connectorInk(path, { width: 2, headStart: false, headEnd: true });
    expect(ink.shaft).toContain("Q");
    expect(ink.heads).toHaveLength(1);
    expect(ink.dots).toEqual([path.start]);
    const bare = connectorInk(path, { width: 2, headStart: false, headEnd: false });
    expect(bare.dots).toEqual([path.start, path.end]);
    expect(placesOf(bare.shaft)[0]).toEqual(path.start);
  });

  it("leaves the dots out where the ends are too close for one, and draws nothing for no route", () => {
    const close = routeConnector(
      { x: 0, y: 0, w: 100, h: 60 },
      { x: 106, y: 0, w: 100, h: 60 },
      "straight"
    );
    const none = { headStart: false, headEnd: false };
    expect(connectorInk(close, { width: 2, ...none }).dots).toEqual([]);
    const empty = routeConnector(
      { x: 0, y: 0, w: Number.NaN, h: 60 },
      { x: 106, y: 0, w: 100, h: 60 },
      "straight"
    );
    expect(connectorInk(empty, { width: 2, ...none })).toMatchObject({ shaft: "", dots: [] });
  });

  it("dashes keep the pen's round ends apart, at any width", () => {
    for (const width of [1, 1.5, 2, 4, 8, 20]) {
      const [dash, gap] = penDashes(width).split(" ").map(Number);
      expect(dash).toBeGreaterThan(0);
      // What is left of the gap between two round ends.
      expect(gap - width).toBeGreaterThanOrEqual(4);
    }
  });

  it("a mind map's limb is as thick at its ends as it was told", () => {
    const d = limbPath("M 0 0 C 50 0 50 100 100 100", 8, 2);
    const places = placesOf(d);
    // Down one side and back up the other: the root's end is the first place and the last.
    expect(places[0]).toEqual({ x: 0, y: 4 });
    expect(places[places.length - 1]).toEqual({ x: 0, y: -4 });
    expect(places[3]).toEqual({ x: 100, y: 101 });
    expect(places[4]).toEqual({ x: 100, y: 99 });
  });
});

describe("a pen stroke", () => {
  const straight = Array.from({ length: 21 }, (_, i) => [i * 5, 0]).flat();

  it("is its own width along its middle, its ends drawn out thin where they were", () => {
    const { body, tips } = strokeInk(straight, 3);
    // Five widths in from each end.
    expect(body.startsWith("M15 0L")).toBe(true);
    expect(body.endsWith("L85 0")).toBe(true);
    const places = along(tips);
    const across = (x: number) =>
      Math.max(...places.filter((p) => Math.abs(p.x - x) < 0.1).map((p) => Math.abs(p.y)));
    expect(across(0)).toBeCloseTo(0.51, 1);
    expect(across(15)).toBeCloseTo(1.5, 1);
    expect(across(100)).toBeCloseTo(0.51, 1);
    expect(Math.min(...places.map((p) => p.x))).toBeCloseTo(0, 5);
    expect(Math.max(...places.map((p) => p.x))).toBeCloseTo(100, 5);
  });

  it("goes through every place it was drawn through", () => {
    const zigzag = [0, 0, 30, 40, 60, 0, 90, 40, 120, 0];
    const { body } = strokeInk(zigzag, 4);
    for (const corner of ["30 40", "60 0", "90 40"]) expect(body).toContain(corner);
  });

  it("stays a plain line when it's too short to draw out, and is a dot for a tap", () => {
    expect(strokeInk([0, 0, 3, 0], 4)).toEqual({ body: "M0 0L3 0", tips: "" });
    expect(strokeInk([5, 5, 5, 5], 4)).toEqual({ body: "M5 5L5 5", tips: "" });
  });

  it("a wide one's tips are no longer than a finger's width", () => {
    expect(strokeInk(straight, 16).body.startsWith("M20 0L")).toBe(true);
  });
});

describe("shapes", () => {
  it("every kind stays in its box: its area always, its line but for a corner's crossing", () => {
    const box = { x: 10, y: 20, w: 120, h: 80 };
    for (const { id: kind } of SHAPE_KINDS) {
      for (const width of [1, 2, 8]) {
        for (const dashed of [false, true]) {
          const { area, line } = shapeInk(kind, box, { width, dashed, id: `s-${kind}` });
          expect(area.endsWith("Z")).toBe(true);
          for (const [d, past] of [
            [area, 0.6],
            [line, Math.min(1.5, width) + 0.6],
          ] as const) {
            expect(d).not.toMatch(/NaN|Infinity/);
            for (const p of along(d)) {
              expect(p.x).toBeGreaterThanOrEqual(box.x - past);
              expect(p.x).toBeLessThanOrEqual(box.x + box.w + past);
              expect(p.y).toBeGreaterThanOrEqual(box.y - past);
              expect(p.y).toBeLessThanOrEqual(box.y + box.h + past);
            }
          }
        }
      }
    }
  });

  it("a broad pen closes its outline, and a dashed ring has no second layer", () => {
    const box = { x: 0, y: 0, w: 120, h: 80 };
    expect(shapeInk("rect", box, { width: 8, id: "a" }).line.endsWith("Z")).toBe(true);
    expect(shapeInk("rect", box, { width: 2, id: "a" }).line.endsWith("Z")).toBe(false);
    expect(shapeInk("ellipse", box, { width: 2, dashed: true, id: "a" }).line.endsWith("Z")).toBe(
      true
    );
  });

  it("a shape with no size draws nothing that breaks", () => {
    for (const { id: kind } of SHAPE_KINDS) {
      const { area, line } = shapeInk(kind, { x: 0, y: 0, w: 0, h: 0 }, { width: 2, id: "a" });
      expect(`${area}${line}`).not.toMatch(/NaN|Infinity/);
    }
  });
});

describe("a timer's dial", () => {
  const shares = (seconds: number) =>
    timerDial(200, 100, seconds).tickShares.map((s) => Math.round(s * 1000) / 1000);

  it("has a tick a minute, closer for a short timer and further apart for a long one", () => {
    expect(shares(300)).toEqual([0.2, 0.4, 0.6, 0.8]);
    expect(shares(45)).toEqual([0.222, 0.444, 0.667, 0.889]);
    expect(shares(90 * 60)).toHaveLength(8);
    expect(shares(0)).toEqual([]);
    expect(shares(12 * 3600).length).toBeLessThanOrEqual(15);
  });

  it("fills by the time that is left", () => {
    const left = (durationSec: number, remainingSec: number) => {
      const { container } = render(
        <ObjectRenderer
          object={timerFixture({ durationSec, remainingSec, running: false })}
          selected={false}
        />
      );
      const drawn = container.querySelector("[data-timer-left]");
      cleanup();
      return drawn && Number(drawn.getAttribute("data-timer-left"));
    };
    expect(left(300, 300)).toBe(1);
    expect(left(300, 75)).toBe(0.25);
    expect(left(300, 1)).toBeCloseTo(0.0033, 4);
    // Time's up: nothing left to draw.
    expect(left(300, 0)).toBeNull();
    // One more minute than it was set to is a full dial, no more.
    expect(left(300, 360)).toBe(1);
  });
});

describe("a vote", () => {
  const widget = (extra: Parameters<typeof votingFixture>[0]) =>
    render(<ObjectRenderer object={votingFixture(extra)} selected={false} />).container;

  it("fills each line of a list by its share of the votes, and an unpicked one not at all", () => {
    const list = widget({
      options: ["Cairo office", "Online only", "Alexandria"],
      revealed: true,
      votes: { a: "Cairo office", b: "Alexandria", c: "Alexandria", d: "Alexandria" },
    });
    const filled = Array.from(list.querySelectorAll<HTMLElement>("[data-vote-share]"));
    expect(filled.map((el) => el.dataset.voteShare)).toEqual(["0.25", "0.75"]);
    for (const el of filled) expect(el.style.width).toContain(el.dataset.voteShare);
  });

  it("shows no share before the reveal", () => {
    const list = widget({
      options: ["Cairo office", "Online only"],
      votes: { a: "Cairo office" },
    });
    expect(list.querySelector("[data-vote-share]")).toBeNull();
  });

  it("singles out the one card most people chose", () => {
    const FIB = ["1", "2", "3", "5", "8", "☕"];
    widget({ options: FIB, revealed: true, votes: { a: "5", b: "5", c: "8" } });
    const card = (name: string) => screen.getByRole("button", { name });
    expect(card("Vote 5 (2 votes)")).toHaveAttribute("data-vote-top");
    expect(card("Vote 5 (2 votes)")).toHaveTextContent(/^52$/);
    expect(card("Vote 8 (1 vote)")).not.toHaveAttribute("data-vote-top");
    // The mug is drawn; its card still says what it is.
    expect(card("Vote ☕ (0 votes)")).toHaveTextContent("☕");
  });
});

describe("the board's SVG file", () => {
  /** The file of one object, which starts at 40, 40 in it. */
  const fileOf = (o: WhiteboardObject): string => {
    let href = "";
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      href = this.href;
    });
    exportSvg({ id: "b", name: "Board" } as never, [{ ...o, x: 0, y: 0 }]);
    click.mockRestore();
    return decodeURIComponent(href);
  };

  it("fills a timer's dial by the time that is left, and none of it at zero", () => {
    const filled = (remainingSec: number) => {
      const o = timerFixture({ w: 160, h: 110, durationSec: 300, running: false, remainingSec });
      const drawn = fileOf(o).match(/stroke-dasharray="([\d.]+) /)?.[1];
      return drawn === undefined ? null : Number(drawn) / timerDial(160, 110, 300).length;
    };
    expect(filled(300)).toBeCloseTo(1, 3);
    expect(filled(75)).toBeCloseTo(0.25, 3);
    expect(filled(0)).toBeNull();
    // A minute put on it takes it past its length: full, and no further.
    expect(filled(360)).toBeCloseTo(1, 3);
  });

  it("sets a note's words as large as the board does, or as large as they all fit", () => {
    const size = (extra: Parameters<typeof stickyFixture>[0]) =>
      Number(
        fileOf(stickyFixture({ w: 200, h: 160, ...extra })).match(/<text font-size="([\d.]+)"/)![1]
      );
    expect(size({ content: "Ship it" })).toBe(22);
    expect(size({ content: "Ship it", fontSize: 40 })).toBe(40);
    const long = size({ content: "Every word of a long note. ".repeat(20) });
    expect(long).toBeLessThan(12);
    expect(long).toBeGreaterThanOrEqual(4);
  });

  it("lays a vote's cards out inside it, and names them in a line where there is no room", () => {
    const options = ["0", "½", "1", "2", "3", "5", "8", "13", "20", "40", "100", "?"];
    const vote = (h: number) => fileOf(votingFixture({ w: 280, h, question: "How big?", options }));
    /** The feet of the values written on cards. */
    const cards = (svg: string) =>
      Array.from(svg.matchAll(/font-weight="700"[^>]*><tspan x="[\d.]+" y="([\d.]+)"/g), (m) =>
        Number(m[1])
      );
    expect(cards(vote(180))).toHaveLength(12);
    // Over the count, which is written 10 px from the foot of the box.
    expect(Math.max(...cards(vote(180)))).toBeLessThan(40 + 180 - 28);
    expect(cards(vote(100))).toHaveLength(0);
    expect(vote(100)).toContain("0 · ½ · 1 · 2 · 3");
  });

  it("draws a diagram's kind as large as on the board, or as its words leave room for", () => {
    const size = (h: number, kind = "database") => {
      const o = diagramShapeFixture({ w: 120, h, kind, label: "Orders" });
      return Number(fileOf(o).match(/scale\(([\d.]+)\)/)?.[1] ?? 0) * 48;
    };
    expect(size(88)).toBeCloseTo(35, 0);
    expect(size(400)).toBeCloseTo(48, 0);
    expect(size(56)).toBeLessThan(23);
    expect(size(40)).toBe(0);
    // One from a newer version has its words alone, as on the board.
    expect(size(88, "from-later")).toBe(0);
  });

  it("rules a table off under its names when there are rows to come", () => {
    const rules = (rows: string[][]) =>
      (fileOf(tableFixture({ w: 300, h: 200, rows })).match(/h300v\d/g) ?? []).length;
    expect(rules([["Risk"], ["Late"]])).toBe(2);
    expect(rules([["Risk"]])).toBe(0);
    expect(rules([])).toBe(0);
  });
});

describe("a picture of the board (PNG, JPG, PDF)", () => {
  // jsdom has no stylesheet of the page's: this one stands in for globals.css.
  const setUp = () => {
    document.body.innerHTML = `
      <style>.drawn-line { stroke: rgb(1, 2, 3); stroke-width: 3px } .drawn-paint { fill: rgb(4, 5, 6) }</style>
      <div id="board"><svg>
        <path class="drawn-line"></path>
        <path class="drawn-paint" style="fill: rgb(7, 8, 9); stroke-width: 2px;"></path>
        <path stroke="red"></path>
      </svg></div>`;
    const board = document.getElementById("board")!;
    return { board, parts: Array.from(board.querySelectorAll("path")) };
  };
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("carries the paint a class gives each part of a drawing, and leaves the page as it was", () => {
    const { board, parts } = setUp();
    const was = board.innerHTML;
    const unpaint = paintDrawings(board);
    expect(parts[0].style.getPropertyValue("stroke")).toBe("rgb(1, 2, 3)");
    expect(parts[0].style.getPropertyValue("stroke-width")).toBe("3px");
    // Its own style wins over its class, as on the page.
    expect(parts[1].style.getPropertyValue("fill")).toBe("rgb(7, 8, 9)");
    expect(parts[2].hasAttribute("style")).toBe(false);
    unpaint();
    expect(board.innerHTML).toBe(was);
  });

  it("carries a token a part is painted with by its own attribute", () => {
    document.body.innerHTML = `
      <style>line { stroke: rgb(1, 2, 3) } rect { fill: rgb(4, 5, 6) }</style>
      <div id="board"><svg>
        <line stroke="var(--accent)"></line>
        <rect fill="color-mix(in srgb, var(--text) 20%, var(--card))"></rect>
      </svg></div>`;
    const board = document.getElementById("board")!;
    const line = board.querySelector("line")!;
    const area = board.querySelector("rect")!;
    const was = board.innerHTML;
    const unpaint = paintDrawings(board);
    expect(line.style.getPropertyValue("stroke")).toBe("rgb(1, 2, 3)");
    expect(area.style.getPropertyValue("fill")).toBe("rgb(4, 5, 6)");
    unpaint();
    expect(board.innerHTML).toBe(was);
  });

  it("has a frame's tape whole, or not at all where the picture is cut at the frame's edge", async () => {
    let takes: ((n: Element) => boolean) | undefined;
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Chrome");
    vi.doMock("html-to-image", () => ({
      getFontEmbedCSS: async () => "",
      toSvg: vi.fn(),
      toCanvas: async (_node: HTMLElement, options: { filter: typeof takes }) => {
        takes = options.filter;
        throw new Error("Seen enough");
      },
    }));
    document.body.innerHTML = `<div id="board"><span data-frame-tape=""></span><p></p></div>`;
    const board = document.getElementById("board")!;
    const tape = board.querySelector("span")!;
    board.getBoundingClientRect = () => new DOMRect(10, 10, 800, 600);
    // Over the left edge of a frame at 100, 100 on the board.
    tape.getBoundingClientRect = () => new DOMRect(95, 380, 36, 34);
    const inPicture = async (crop?: { x: number; y: number; w: number; h: number }) => {
      await expect(exportPng(board, "x.png", { crop })).rejects.toThrow("Seen enough");
      return [takes?.(tape), takes?.(board.querySelector("p")!)];
    };
    expect(await inPicture()).toEqual([true, true]);
    expect(await inPicture({ x: 68, y: 68, w: 400, h: 400 })).toEqual([true, true]);
    expect(await inPicture({ x: 103, y: 103, w: 300, h: 280 })).toEqual([false, true]);
    vi.doUnmock("html-to-image");
  });

  it("keeps what was drawn again while the picture was taken", () => {
    const { board, parts } = setUp();
    const unpaint = paintDrawings(board);
    parts[1].style.setProperty("fill", "rgb(10, 11, 12)");
    unpaint();
    expect(parts[1].style.getPropertyValue("fill")).toBe("rgb(10, 11, 12)");
  });
});

describe("a card from another tool", () => {
  /** The room kept beside the title for the tool's name. */
  const room = (title: string, w = 180) => {
    const { container } = render(
      <ObjectRenderer
        object={cardFixture({ title, w, sourceRef: { tool: "story", entityId: "s1" } })}
        selected={false}
      />
    );
    const width = container.querySelector<HTMLElement>("[style*='float']")?.style.width;
    cleanup();
    return width;
  };

  it("keeps its name clear of the title, whose first word is never cut in two", () => {
    expect(room("Pay with a saved card")).toBe("48px");
    expect(room("")).toBe("48px");
    expect(room("Internationalisation of the shop")).toBe("100%");
    expect(room("Internationalisation of the shop", 400)).toBe("48px");
  });

  it("leaves another card's title its whole line", () => {
    const { container } = render(<ObjectRenderer object={cardFixture()} selected={false} />);
    expect(container.querySelector("[style*='float']")).toBeNull();
  });
});

describe("a diagram shape of a kind this version doesn't know", () => {
  it.each(["from-later", "constructor", "toString"])("says %s in words", (kind) => {
    render(
      <ObjectRenderer object={diagramShapeFixture({ kind, label: "Orders" })} selected={false} />
    );
    expect(screen.getByText(kind)).toBeInTheDocument();
  });
});

describe("a low timer's label", () => {
  const labelOf = (h: number) => {
    render(
      <ObjectRenderer object={timerFixture({ w: 130, h, label: "One minute" })} selected={false} />
    );
    const paper = screen.getByText("One minute").style.background;
    cleanup();
    return paper;
  };

  it("has paper of its own where it reaches into the dial's groove, and none where it doesn't", () => {
    expect(labelOf(76)).toBe("var(--card)");
    expect(labelOf(90)).toBe("var(--card)");
    expect(labelOf(160)).toBe("");
  });
});
