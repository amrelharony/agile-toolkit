import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { drawSmall, tabBox } from "@/app/(tools)/canvas/components/small-picture";
import { MiniMap } from "@/app/(tools)/canvas/components/mini-map";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import {
  frameFixture,
  kanbanFixture,
  lineFixture,
  mindMapNodeFixture,
  stickyFixture,
  tableFixture,
  votingFixture,
} from "./object-fixtures";

/** The small picture of a board (template and board thumbnails, slides): what it draws is what is there. */

const picture = (objects: readonly WhiteboardObject[], u = 4) => {
  const { container } = render(<svg>{drawSmall(objects, { paper: "dark", u })}</svg>);
  const svg = container.querySelector("svg")!;
  return {
    svg,
    all: (kind: string) => Array.from(svg.querySelectorAll(`[data-small="${kind}"]`)),
    d: (kind: string) => svg.querySelector(`[data-small="${kind}"]`)?.getAttribute("d") ?? "",
  };
};

const moves = (d: string) => d.match(/M/g)?.length ?? 0;

describe("a board's small picture", () => {
  it("has one element for each object, the lowest first, and none for an empty board", () => {
    const { svg, all } = picture([
      stickyFixture({ id: "over", x: 20, y: 20, z: 9 }),
      frameFixture({ id: "under", x: 0, y: 0, w: 400, h: 300, z: 1, label: "Went well" }),
    ]);
    expect(svg.children).toHaveLength(2);
    expect(svg.children[0]).toContainElement(all("frame")[0] as unknown as SVGElement);
    expect(svg.children[1]).toContainElement(all("sticky")[0] as unknown as SVGElement);
    expect(picture([]).svg.children).toHaveLength(0);
  });

  it("stands a note at its own place, in its own colour and size", () => {
    const { all, d } = picture([
      stickyFixture({ x: 120, y: 80, w: 160, h: 140, color: "#bbf7d0" }),
    ]);
    expect(all("sticky")[0]).toHaveAttribute("fill", "#bbf7d0");
    expect(d("sticky")).toMatch(/^M120 80H280V220/);
  });

  it("gives a frame a tab for its name, and none where it has no name", () => {
    const frame = { x: 0, y: 100, w: 400, h: 300 };
    expect(picture([frameFixture({ ...frame, label: "Went well" })]).all("tab")).toHaveLength(1);
    expect(picture([frameFixture({ ...frame, label: "  " })]).all("tab")).toHaveLength(0);
    // It stands on the frame's edge and never runs past it.
    const long = tabBox({ ...frame, label: "A very long name for a frame, longer than it is" }, 4);
    expect(long.y + long.h).toBe(100);
    expect(long.x + long.w).toBeLessThan(400);
  });

  it("rules as many rows, columns and options as there are", () => {
    const rows = [
      ["a", "b", "c"],
      ["d", "e", "f"],
    ];
    const table = picture([tableFixture({ x: 0, y: 0, w: 300, h: 100, rows })]);
    // One line between two rows, two between three columns.
    expect(moves(table.d("rules"))).toBe(1 + 2);
    const columns = ["To do", "Doing", "Review", "Done"];
    const kanban = picture([kanbanFixture({ x: 0, y: 0, w: 400, h: 300, columns })]);
    // The top edge, the header's foot, and three lines between four columns.
    expect(moves(kanban.d("lanes"))).toBe(2 + 3);
    const vote = votingFixture({ x: 0, y: 0, w: 360, h: 240 });
    expect(moves(picture([vote]).d("options"))).toBe(vote.options.length);
  });

  it("draws a connector only while both its ends are on the board", () => {
    const ends = [
      stickyFixture({ id: "a", x: 0, y: 0, w: 100, h: 100 }),
      stickyFixture({ id: "b", x: 400, y: 0, w: 100, h: 100 }),
    ];
    const join = {
      ...lineFixture("line", { id: "c", x: 0, y: 0, w: 0, h: 0 }),
      type: "connector",
      fromId: "a",
      toId: "b",
    } as unknown as WhiteboardObject;
    expect(picture([...ends, join]).all("connector")).toHaveLength(1);
    expect(picture([ends[0], join]).all("connector")).toHaveLength(0);
  });

  it("shows no words on a note its writer still keeps to themselves", () => {
    const marks = (extra: object) =>
      picture([
        stickyFixture({ w: 200, h: 200, content: "Say it plainly", ...extra }),
      ]).svg.querySelectorAll("path").length;
    expect(marks({ privateBy: "dev-lee" })).toBe(marks({}) - 1);
  });

  it("leaves out the topics folded away under another", () => {
    const topics = [
      mindMapNodeFixture({ id: "root", x: 0, y: 0, collapsed: true }),
      mindMapNodeFixture({ id: "kid", x: 300, y: 0, parentNodeId: "root" }),
    ];
    expect(picture(topics).all("topic")).toHaveLength(1);
    const open = [{ ...topics[0], collapsed: false } as WhiteboardObject, topics[1]];
    expect(picture(open).all("topic")).toHaveLength(2);
  });

  it("draws each of a very full board's notes as one path", () => {
    const many = Array.from({ length: 300 }, (_, i) =>
      stickyFixture({ id: `s${i}`, x: (i % 20) * 220, y: Math.floor(i / 20) * 220 })
    );
    const { svg, all } = picture(many, 40);
    expect(all("sticky")).toHaveLength(300);
    expect(svg.querySelectorAll("path")).toHaveLength(300);
  });
});

describe("the mini-map", () => {
  it("draws an object in its colour or its edge, and the view on top of them all", () => {
    const { container } = render(
      <MiniMap
        objects={[
          stickyFixture({ id: "s", x: 0, y: 0, w: 200, h: 200, color: "#fde68a" }),
          frameFixture({ id: "f", x: 300, y: 0, w: 400, h: 300 }),
        ]}
        camera={{ x: 0, y: 0, zoom: 1 }}
        viewportSize={{ w: 800, h: 600 }}
      />
    );
    const [note, frame, view, ...rest] = Array.from(container.querySelectorAll("rect"));
    expect(rest).toHaveLength(0);
    expect(note).toHaveAttribute("fill", "#fde68a");
    expect(note).not.toHaveAttribute("stroke");
    expect(frame).toHaveAttribute("stroke");
    expect(view).toHaveAttribute("stroke", "var(--accent)");
  });
});
