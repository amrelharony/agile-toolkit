import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { Knots, TeamCardArt } from "@/app/(tools)/team-topologies/card-art";
import {
  KeyStroke,
  LinkPicture,
  roundedPath,
} from "@/app/(tools)/team-topologies/components/link-ink";
import { besidePlates, roomForNames } from "@/app/(tools)/team-topologies/components/team-map";
import { LoadMark } from "@/app/(tools)/team-topologies/load-mark";
import { typeArt } from "@/app/(tools)/team-topologies/type-art";
import { instrument } from "@/lib/assessments/instruments/team-load";
import { ORG_TEAM_TYPES } from "@/lib/stores/workspace-types";

describe("Team Types, drawn", () => {
  it("gives every type its own picture and paint, and a team without one the blank tag", () => {
    const arts = ORG_TEAM_TYPES.map((t) => typeArt(t));
    expect(new Set(arts.map((a) => a.drawing.name)).size).toBe(ORG_TEAM_TYPES.length);
    expect(new Set(arts.map((a) => a.paint)).size).toBe(ORG_TEAM_TYPES.length);
    for (const none of [null, undefined, "", "no-type", "toString"]) {
      expect(typeArt(none).paint).toBeUndefined();
      expect(typeArt(none).drawing).toBe(typeArt(null).drawing);
    }
  });

  it("piles up as many boxes as the band's place among the check's bands", () => {
    const boxes = (band: string | null) => {
      const { container, unmount } = render(<LoadMark band={band} inst={instrument} />);
      const n = container.querySelector("[data-load]")?.getAttribute("data-load") ?? null;
      const drawn = container.querySelectorAll("g").length;
      unmount();
      return [n, drawn];
    };
    expect(instrument.bands!.map((b) => boxes(b.label))).toEqual([
      ["1", 1],
      ["2", 2],
      ["3", 3],
    ]);
    expect(boxes("Unknown")).toEqual([null, 0]);
    expect(boxes(null)).toEqual([null, 0]);
  });

  it("draws nothing on a card with neither a size nor a load", () => {
    const { container } = render(<TeamCardArt size={null} band={null} inst={instrument} />);
    expect(container.firstChild).toBeNull();
  });

  it("ties one, two or three knots, and adds no words", () => {
    const { container } = render(
      <>
        <Knots complexity="simple" />
        <Knots complexity="complicated" />
        <Knots complexity="complex" />
      </>
    );
    const tied = Array.from(container.querySelectorAll("[data-knots]"), (k) => [
      k.getAttribute("data-knots"),
      k.querySelectorAll(".border-\\[3px\\]").length,
    ]);
    expect(tied).toEqual([
      ["1", 1],
      ["2", 2],
      ["3", 3],
    ]);
    expect(container.textContent).toBe("");
  });

  it("draws each way of working with the line its key describes", () => {
    const dashes = (mode: "collaboration" | "x-as-a-service" | "facilitating") => {
      const { container, unmount } = render(<KeyStroke mode={mode} />);
      const dash = container.querySelector(".ink-rule")?.getAttribute("stroke-dasharray") ?? null;
      const inked = container.querySelectorAll("path:not(.ink-rule)").length;
      unmount();
      return { dash: dash !== null, inked };
    };
    expect(dashes("collaboration")).toEqual({ dash: false, inked: 1 });
    // The dashes, and the arrowhead.
    expect(dashes("x-as-a-service")).toEqual({ dash: true, inked: 1 });
    expect(dashes("facilitating")).toEqual({ dash: true, inked: 0 });
  });

  it("shows a link's two teams by their types, and a team that is gone as a blank tag", () => {
    const { container } = render(
      <LinkPicture
        link={{ from: "a", to: "gone", mode: "facilitating", status: "active" }}
        teams={[{ id: "a", type: "enabling" }]}
      />
    );
    const drawn = Array.from(container.querySelectorAll("[data-drawn]"), (d) =>
      d.getAttribute("data-drawn")
    );
    expect(drawn).toEqual([typeArt("enabling").drawing.name, typeArt(null).drawing.name]);
  });

  it("keeps a line's two ends where the layout puts them", () => {
    const d = roundedPath([
      [10, 20],
      [40, 20],
      [40, 90],
      [70, 90],
    ]);
    expect(d.startsWith("M10 20L")).toBe(true);
    expect(d.endsWith("L70 90")).toBe(true);
    expect(d.match(/Q/g)).toHaveLength(2);
  });

  it("moves an upright line beside a lane's name, but never off its boxes", () => {
    const map = (label: string) => ({
      lanes: [{ id: "x", label, y: 100, height: 70 }],
      nodes: [
        { id: "a", name: "A", lane: "x", x: 12, y: 50 },
        { id: "b", name: "B", lane: "x", x: 12, y: 126 },
      ],
      nodeW: 140,
    });
    const upright = [
      [82, 90],
      [82, 126],
    ] as const;
    const moved = besidePlates(upright, map("Platform") as never);
    expect(moved[0][0]).toBe(moved[1][0]);
    expect(moved[0][0]).toBeGreaterThan(82);
    expect(moved[0][0]).toBeLessThan(12 + 140);
    expect(moved.map((p) => p[1])).toEqual([90, 126]);
    const wide = { ...map("Complicated subsystem"), nodeW: 100 };
    expect(besidePlates(upright, wide as never)).toBe(upright);
    const slanted = [
      [82, 90],
      [200, 126],
    ] as const;
    expect(besidePlates(slanted, map("Platform") as never)).toBe(slanted);
  });

  it("makes room for a lane's name of two lines, and moves all under it down", () => {
    const map = (label: string) =>
      roomForNames({
        width: 400,
        height: 300,
        nodeW: 140,
        lanes: [
          { id: "x", label, y: 20, height: 70 },
          { id: "y", label: "Platform", y: 120, height: 70 },
        ],
        nodes: [{ id: "a", name: "A", lane: "y", x: 12, y: 146 }],
        edges: [
          {
            points: [
              [82, 20],
              [82, 146],
            ],
          },
        ],
      } as never);
    const at = (m: ReturnType<typeof map>) => [
      ...m.lanes.flatMap((l) => [l.y, l.height]),
      m.nodes[0].y,
      ...m.edges[0].points.map((p) => p[1]),
      m.height,
    ];
    expect(at(map("Enabling"))).toEqual([20, 70, 120, 70, 146, 20, 146, 300]);
    expect(at(map("Complicated subsystem"))).toEqual([20, 84, 134, 70, 160, 20, 160, 314]);
  });
});
