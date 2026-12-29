/**
 * The impact map as a drawing: every level has a picture of its own, the way to
 * the focus and on is inked, and a path is drawn with a stop for each part it has.
 */

import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PathsView } from "@/app/(tools)/impact-map/paths-view";
import { levelArt } from "@/components/strategy-map/level-art";
import { LevelTree } from "@/components/strategy-map/level-tree";
import type { StrategyMap, StrategyMapFormat, StrategyMapNode } from "@/lib/stores/workspace-types";
import { ACTOR, GOAL_HILL, PARCEL } from "@/lib/ink/drawings/options/strategy-map";
import { STRATEGY_FORMATS } from "@/lib/strategy-map/formats";

const node = (
  id: string,
  parentId: string | null,
  level: StrategyMapNode["level"],
  extra: Partial<StrategyMapNode> = {}
): StrategyMapNode => ({ id, parentId, level, text: id, ...extra });

const map = (nodes: StrategyMapNode[]): StrategyMap => ({
  id: "strategyMap_1",
  format: "impact-map",
  title: "Grow repeat orders",
  nodes,
  createdAt: "2027-01-04T09:00:00.000Z",
  updatedAt: "2027-01-04T09:00:00.000Z",
});

const MAP = map([
  node("Goal", null, 0),
  node("Parents", "Goal", 1),
  node("Skip a week", "Parents", 2, { focus: true }),
  node("Pause", "Skip a week", 3),
  node("Reminder", "Skip a week", 3),
  node("Reorder", "Parents", 2),
  node("Buyers", "Goal", 1),
]);

const drawings = (el: HTMLElement) => el.querySelectorAll(".ink-art").length;

describe("a level's picture", () => {
  it("is another one for each of a shape's four levels", () => {
    for (const format of Object.keys(STRATEGY_FORMATS) as StrategyMapFormat[]) {
      const names = [0, 1, 2, 3].map((level) => levelArt(format, level).name);
      expect(new Set(names).size).toBe(4);
    }
  });

  it("holds for a level a hand-edited row put out of range", () => {
    expect(levelArt("impact-map", 9)).toBe(PARCEL);
    expect(levelArt("impact-map", -1)).toBe(GOAL_HILL);
    expect(levelArt("impact-map", 1)).toBe(ACTOR);
  });
});

describe("the tree", () => {
  const paths = (m: StrategyMap) => {
    render(<LevelTree map={m} label="Impact map" renderNode={(n) => <p>{n.text}</p>} />);
    return Object.fromEntries(
      Array.from(document.querySelectorAll<HTMLElement>("li"), (li) => [
        li.querySelector("p")?.textContent,
        li.dataset.path,
      ])
    );
  };

  it("inks the way to the focus and on to its deliverables", () => {
    expect(paths(MAP)).toEqual({
      Goal: undefined,
      Parents: "end",
      "Skip a week": "end",
      // The branch runs on past the first of the two to the second.
      Pause: "on",
      Reminder: "end",
      Reorder: undefined,
      Buyers: undefined,
    });
  });

  it("inks nothing while there is no focus", () => {
    const none = paths(map(MAP.nodes.map((n) => ({ ...n, focus: undefined }))));
    expect(Object.values(none).filter(Boolean)).toEqual([]);
  });
});

describe("the paths", () => {
  it("draws a stop for each part, and an empty place for what is missing", () => {
    render(<PathsView map={MAP} />);
    const rows = within(screen.getByRole("list", { name: "Paths" })).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([
      "Parents → Skip a week → PauseWork on this firstNot sent yet",
      "Parents → Skip a week → ReminderWork on this firstNot sent yet",
      "Parents → ReorderNo deliverable yet",
      "BuyersNo deliverable yet",
    ]);
    expect(rows.map(drawings)).toEqual([3, 3, 2, 1]);
    const open = (r: HTMLElement) => r.querySelectorAll("[data-open]").length > 0;
    expect(rows.map(open)).toEqual([false, false, true, true]);
  });
});
