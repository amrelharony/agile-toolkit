import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";

/** The drawn path: a lane a layer, the line from step to step, and the skeleton it builds. */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { WalkingSkeletonClient } from "@/app/(tools)/walking-skeleton/walking-skeleton-client";
import { laneX } from "@/app/(tools)/walking-skeleton/path-art";
import {
  useWalkingSkeletonStore,
  type Layer,
  type SkeletonStep,
} from "@/app/(tools)/walking-skeleton/store";

const steps = (...list: [string, boolean][]): SkeletonStep[] =>
  list.map(([layer, done], i) => ({ id: `s${i}`, text: `Step ${i}`, layer: layer as Layer, done }));
const show = (list: SkeletonStep[]) => {
  useWalkingSkeletonStore.setState({ goal: "", steps: list });
  return render(
    <TooltipProvider>
      <WalkingSkeletonClient />
    </TooltipProvider>
  ).container;
};
const all = (root: HTMLElement, name: string) =>
  Array.from(root.querySelectorAll(`[data-${name}]`), (e) => e.getAttribute(`data-${name}`));

beforeEach(() => useWalkingSkeletonStore.setState({ goal: "", steps: [] }));

describe("the path through the lanes", () => {
  it("stands each step in its own layer's lane, an unknown layer on the line between", () => {
    const at = all(
      show(
        steps(["infra", false], ["ui", false], ["data", false], ["cloud", false], ["api", true])
      ),
      "lane"
    );
    expect(at.map(Number)).toEqual([87.5, 12.5, 62.5, 50, 37.5]);
    expect(laneX("")).toBe(50);
  });

  it("inks the way between two steps once both are done", () => {
    const root = show(steps(["ui", true], ["api", true], ["data", false], ["infra", true]));
    const rows = within(screen.getByRole("list", { name: "Skeleton path, in order" }))
      .getAllByRole("listitem")
      .map((li) => all(li, "way"));
    // Each row holds the end of the way in and the start of the way out.
    expect(rows).toEqual([["walked"], ["walked", "ahead"], ["ahead", "ahead"], ["ahead"]]);
    expect(root.querySelectorAll("[data-missing]")).toHaveLength(0);
  });

  it("has no way to draw for a single step", () => {
    const root = show(steps(["data", true]));
    expect(all(root, "way")).toEqual([]);
    expect(all(root, "lane")).toEqual(["62.5"]);
  });

  it("keeps the line whole beside an open editor", () => {
    const root = show(steps(["ui", true], ["api", true], ["data", false]));
    fireEvent.click(screen.getByRole("button", { name: "Edit Step 1" }));
    expect(all(root, "way")).toHaveLength(4);
    expect(all(root, "lane")).toHaveLength(3);
  });
});

describe("what is built", () => {
  it("leaves the bone of an untouched layer dashed", () => {
    const root = show(steps(["ui", false], ["data", false]));
    expect(all(root, "missing").sort()).toEqual(["api", "infra"]);
    expect(
      ["skull", "ribs", "hips", "feet"].filter((b) => root.querySelector(`[data-ink="${b}"]`))
    ).toEqual(["skull", "hips"]);
  });

  const flagOf = (root: HTMLElement) =>
    root.querySelector('svg[viewBox="0 0 14 22"] path')!.getAttribute("fill");
  const tubeOf = (root: HTMLElement) => root.querySelector<HTMLElement>(".meter-fill")!.style.width;

  it("counts the steps done on the tube, with no flag's colour while a layer is missing", () => {
    const root = show(steps(["ui", true], ["api", true], ["data", false], ["api", false]));
    expect(tubeOf(root)).toBe("50%");
    fireEvent.click(screen.getByRole("button", { name: "Done: Step 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Done: Step 3" }));
    expect(tubeOf(root)).toBe("100%");
    expect(flagOf(root)).toBe("var(--card)");
  });

  it("gives the flag its colour once every step is done and every layer touched", () => {
    const root = show(steps(["ui", true], ["api", true], ["data", true], ["infra", false]));
    expect(flagOf(root)).toBe("var(--card)");
    fireEvent.click(screen.getByRole("button", { name: "Done: Step 3" }));
    expect(flagOf(root)).toBe("var(--success)");
  });
});

describe("the layer's pictures", () => {
  it("draws each layer on its tile with its meaning, and keeps the row editor to words", () => {
    show(steps(["ui", false]));
    const group = screen.getByRole("radiogroup", { name: "Layer" });
    const tiles = within(group).getAllByRole("radio");
    expect(tiles.map((t) => t.querySelector("[data-ink]")?.getAttribute("data-ink"))).toEqual([
      "layer-ui",
      "layer-api",
      "layer-data",
      "layer-infra",
    ]);
    expect(within(group).getByRole("radio", { name: "Infra" })).toHaveTextContent(
      "How it runs: hosting, pipeline, config, monitoring"
    );
    fireEvent.click(screen.getByRole("button", { name: "Edit Step 0" }));
    const editor = screen.getByRole("radiogroup", { name: "Layer of step 1" });
    expect(editor.querySelector("[data-ink]")).toBeNull();
  });
});
