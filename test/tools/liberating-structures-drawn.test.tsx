/**
 * The pictures of a workshop run say what its lines say: Force Field's arrows
 * are as long as the forces are strong, How-Now-Wow's map holds each idea once
 * under its number in the list, and STAR's points reach their ratings. And
 * every format of the catalog has its drawing.
 */

import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import {
  ForceFieldPicture,
  HowNowWowMap,
  StarPicture,
  starPath,
} from "@/app/(tools)/liberating-structures/run-pictures";
import { STRUCTURE_ART } from "@/lib/ink/drawings/options/liberating-structures";
import { FORCE_FIELD_ID } from "@/lib/liberating-structures/capture";
import { LS_CATALOG } from "@/lib/liberating-structures/catalog";
import type { WorkshopRun, WorkshopRunItem } from "@/lib/stores/workspace-types";

const forces = (side: string, strengths: (number | undefined)[]): WorkshopRunItem[] =>
  strengths.map((strength, i) => ({
    id: `${side}${i}`,
    text: `${side} force ${i + 1}`,
    ...(strength ? { strength } : {}),
  }));

const run = (sections: WorkshopRun["sections"]): WorkshopRun => ({
  id: "wsrun_test",
  structureId: FORCE_FIELD_ID,
  title: "A change",
  sections,
  status: "open",
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
});

it("has a drawing for every format", () => {
  expect(LS_CATALOG.filter((s) => !STRUCTURE_ART[s.id]).map((s) => s.id)).toEqual([]);
});

describe("Force Field", () => {
  const arrows = (el: HTMLElement) => Array.from(el.querySelectorAll("[data-force]"));

  it("draws each arrow as long as its force is strong", () => {
    const { container } = render(
      <ForceFieldPicture run={run({ push: forces("Push", [1, 5]), hold: forces("Hold", [3]) })} />
    );
    const long = arrows(container).map((a) => Number(a.getAttribute("width")) - 3);
    expect(long[1]).toBe(long[0] * 5);
    expect(long[2]).toBe(long[0] * 3);
    expect(arrows(container).map((a) => a.textContent)).toEqual(["1", "5", "3"]);
  });

  it("leaves a force nobody rated dashed and without a number", () => {
    const { container } = render(
      <ForceFieldPicture run={run({ push: forces("Push", [undefined]) })} />
    );
    const [arrow] = arrows(container);
    expect(arrow.getAttribute("data-force")).toBe("unrated");
    expect(arrow.textContent).toBe("");
    expect(arrow.querySelector("path")?.getAttribute("stroke-dasharray")).toBeTruthy();
  });

  it("holds fifteen forces a side, and shows nothing with none", () => {
    const full = render(
      <ForceFieldPicture
        run={run({
          push: forces("Push", Array<number>(15).fill(2)),
          hold: forces("Hold", Array<number>(15).fill(4)),
        })}
      />
    );
    expect(arrows(full.container)).toHaveLength(30);
    full.unmount();
    const none = render(<ForceFieldPicture run={run({ change: [{ id: "c", text: "Ship" }] })} />);
    expect(none.container.innerHTML).toBe("");
  });
});

describe("How-Now-Wow", () => {
  it("puts each coloured idea in its own box, under its number in the list", () => {
    const { container } = render(
      <HowNowWowMap
        ideas={[
          { id: "a", text: "Undo a delete", colour: "wow" },
          { id: "b", text: "Not sorted yet" },
          { id: "c", text: "Tidy the settings", colour: "now" },
          { id: "d", text: "Another wow", colour: "wow" },
        ]}
      />
    );
    const inBox = (colour: string) =>
      Array.from(container.querySelectorAll(`[data-colour-box="${colour}"] [data-mark]`)).map(
        (m) => m.textContent
      );
    expect(inBox("wow")).toEqual(["1", "4"]);
    expect(inBox("now")).toEqual(["3"]);
    expect(inBox("how")).toEqual([]);
  });

  it("waits for the first colour", () => {
    const { container } = render(<HowNowWowMap ideas={[{ id: "a", text: "An idea" }]} />);
    expect(container.innerHTML).toBe("");
  });
});

describe("STAR", () => {
  /** How far each point of the star reaches from the middle: up, right, down, left. */
  const reach = (ratings: (number | undefined)[]) => {
    const at = Array.from(starPath(ratings).matchAll(/[ML](\S+) ([\d.]+)/g)).map((m) => [
      Number(m[1]),
      Number(m[2]),
    ]);
    const middle = 76;
    return [middle - at[0][1], at[2][0] - middle, at[4][1] - middle, middle - at[6][0]].map((v) =>
      Math.round(v)
    );
  };

  it("reaches out as far as each quality is rated, and folds in where one isn't", () => {
    expect(reach([5, 5, 5, 5])).toEqual([65, 65, 65, 65]);
    expect(reach([1, 2, 3, 4])).toEqual([13, 26, 39, 52]);
    expect(reach([5, undefined, 5, 5])).toEqual([65, 0, 65, 65]);
  });

  it("writes only the ratings given", () => {
    const { container } = render(
      <StarPicture ratings={forces("Quality", [4, undefined, 2, undefined])} />
    );
    expect(Array.from(container.querySelectorAll("text")).map((t) => t.textContent)).toEqual([
      "4",
      "2",
    ]);
  });
});
