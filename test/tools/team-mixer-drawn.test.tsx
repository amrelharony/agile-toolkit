import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { GroupsFrameView } from "@/lib/realtime/show-room/renderers/team-mixer";
import {
  GroupTable,
  SitOutBench,
  TABLE_SEATS,
  seatsFor,
  tablePaint,
} from "@/lib/realtime/show-room/renderers/team-mixer-table";

/** The drawn tables of Team Mixer: a seat for everyone, and nobody lost past the last one. */

const people = (n: number) => Array.from({ length: n }, (_, i) => `P${i} Z`);
const badges = (c: HTMLElement) => Array.from(c.querySelectorAll("[aria-hidden] [aria-hidden]"));

describe("a group round its table", () => {
  it("seats two across from each other, and more round it from the top", () => {
    const two = seatsFor(2).seats;
    expect(two[0].y).toBe(two[1].y);
    expect(two[0].x).toBeLessThan(two[1].x);
    const four = seatsFor(4);
    expect(four.seats).toHaveLength(4);
    expect(four.seats[0]).toMatchObject({ x: 60, y: 17 });
    expect(four.seats[2].x).toBeCloseTo(60);
    expect(four.seats[2].y).toBeCloseTo(103);
    // Every badge (28 px) stays inside the drawing.
    for (let n = 1; n <= 12; n++) {
      const room = seatsFor(n);
      for (const s of room.seats) {
        expect(s.x - 14).toBeGreaterThanOrEqual(0);
        expect(s.x + 14).toBeLessThanOrEqual(room.width);
        expect(s.y - 14).toBeGreaterThanOrEqual(0);
        expect(s.y + 14).toBeLessThanOrEqual(room.height);
      }
    }
  });

  it("has a chair only for who is there", () => {
    expect(seatsFor(0).seats).toHaveLength(0);
    expect(seatsFor(1).seats).toHaveLength(1);
    expect(seatsFor(1).width).toBeLessThan(seatsFor(2).width);
  });

  it("stands a found seat's flag clear of the next seat", () => {
    const { container } = render(
      <GroupTable people={people(4)} number={1} marked={(n) => n !== "P0 Z"} />
    );
    const flags = Array.from(
      container.querySelectorAll<SVGElement>('svg[viewBox="0 0 14 22"]'),
      (f) => [parseFloat(f.style.left), f.style.transform]
    );
    // On the right, at the foot, on the left: the last one flies the other way.
    expect(flags).toEqual([
      [22.5, ""],
      [11.5, ""],
      [-8.5, "scaleX(-1)"],
    ]);
  });

  it("draws everyone up to eight, then says how many more there are", () => {
    for (const n of [0, 1, 3, TABLE_SEATS]) {
      const { container, unmount } = render(<GroupTable people={people(n)} number={4} />);
      expect(badges(container).filter((b) => /^P/.test(b.textContent ?? ""))).toHaveLength(n);
      expect(container.textContent).not.toContain("+");
      unmount();
    }
    const { container } = render(<GroupTable people={people(60)} number={1} />);
    expect(badges(container).filter((b) => /^P/.test(b.textContent ?? ""))).toHaveLength(7);
    expect(container.textContent).toContain("+53");
  });

  it("marks the café's host, and only the seats somebody looked for", () => {
    const { container } = render(
      <GroupTable cafe people={["Ana", "Bo", "Cy"]} number={2} marked={(n) => n === "Bo"} />
    );
    expect(container.querySelectorAll("[data-host]")).toHaveLength(1);
    expect(container.querySelectorAll('svg[viewBox="0 0 14 22"]')).toHaveLength(1);
  });

  it("gives neighbouring tables different paints, none of them a state's", () => {
    for (let i = 0; i < 12; i++) {
      expect(tablePaint(i)).not.toBe(tablePaint(i + 1));
      expect(["success", "warning", "danger"]).not.toContain(tablePaint(i));
    }
  });
});

describe("a phone's own group", () => {
  it("has a heavier edge that the class merge keeps", () => {
    render(
      <GroupsFrameView
        payload={{
          title: "",
          round: 1,
          unit: "group",
          sitOut: [],
          groups: [
            { name: "", people: ["Ana", "Bo"] },
            { name: "", people: ["Cy", "Di"] },
          ],
        }}
        frame={{ n: 1, kind: "groups", at: 0 }}
        surface="phone"
      />
    );
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Cy" } });
    const card = (name: string) => screen.getByRole("list", { name }).closest("li")!;
    expect(card("Group 2")).toHaveClass("outline-2", "[outline-style:solid]");
    expect(card("Group 1")).not.toHaveClass("outline-2");
  });
});

describe("the bench", () => {
  it("is not there when nobody sits out, and counts whoever it has no room for", () => {
    expect(render(<SitOutBench people={[]} />).container).toBeEmptyDOMElement();
    expect(render(<SitOutBench people={people(3)} />).container.textContent).not.toContain("+");
    expect(render(<SitOutBench people={people(9)} />).container.textContent).toContain("+7");
  });
});
