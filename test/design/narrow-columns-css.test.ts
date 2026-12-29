import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Columns that follow the room they have, not the screen: an open sidebar
 * takes 256 px of it, and a card beside another one has half. By the screen's
 * width these ran into each other in a 1024 px window (a tool's title and its
 * toolbar are in tool-header-text-size-css.test.ts). Each is laid out by a
 * container query, so its file has both halves: the container and the columns.
 */

const src = (file: string) => readFileSync(path.join(process.cwd(), "src", file), "utf8");

const LAYOUTS: [name: string, file: string, columns: string, byScreen: RegExp][] = [
  [
    "the tools under a tool",
    "components/tool-frame/related-tools.tsx",
    "@4xl:grid-cols-4",
    /lg:grid-cols-4/,
  ],
  [
    "the Kanban flow board",
    "app/(tools)/kanban/flow-board.tsx",
    "@4xl:grid-cols-5",
    /lg:grid-cols-5/,
  ],
  [
    "a training module's four parts",
    "app/(tools)/training-planner/module-card.tsx",
    "@[40rem]:grid-cols-4",
    /lg:grid-cols-4/,
  ],
  [
    "a standup update's name and day",
    "app/(tools)/standup/entry-form.tsx",
    "@sm:grid-cols-[minmax(0,1fr)_11rem]",
    /[" ]sm:grid-cols-\[minmax\(0,1fr\)_11rem\]/,
  ],
  [
    "a health check's row",
    "app/(tools)/health-check/dimension-row.tsx",
    "@[46rem]:grid-cols-[minmax(0,1fr)_auto_minmax(0,11rem)]",
    /md:grid-cols/,
  ],
  [
    "Flow Insights' figures",
    "app/(tools)/flow-insights/flow-insights-client.tsx",
    "@[54rem]:grid-cols-5",
    /md:grid-cols-5/,
  ],
  [
    "a kudos card's five colours",
    "app/(tools)/kudos/components/card-picker.tsx",
    "@lg:grid-cols-5",
    /[" ]sm:grid-cols-5/,
  ],
  [
    "a teammate's row in the Capacity Planner",
    "app/(tools)/capacity-planner/member-row.tsx",
    "@[52rem]:grid-cols-[minmax(11rem,1.2fr)_minmax(12rem,1fr)_minmax(7.5rem,0.6fr)_minmax(6rem,0.6fr)_minmax(5rem,0.5fr)_auto]",
    /[" ]md:/,
  ],
  [
    "the row that adds a teammate",
    "app/(tools)/capacity-planner/member-row.tsx",
    "@[52rem]:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,0.6fr)_minmax(0,0.6fr)]",
    /[" ]md:/,
  ],
  [
    "a kudos theme's cards",
    "app/(tools)/kudos/components/card-picker.tsx",
    "@[22rem]:grid-cols-2",
    /[" ]sm:grid-cols-2/,
  ],
  [
    "the Cumulative Flow figures",
    "app/(tools)/cumulative-flow/cfd-client.tsx",
    "@[52rem]:grid-cols-4",
    /[" ]sm:grid-cols-4/,
  ],
  [
    "the Impediments figures",
    "app/(tools)/impediments/impediments-client.tsx",
    "@[48rem]:grid-cols-4",
    /[" ]sm:grid-cols-4/,
  ],
  [
    "the LLM Eval figures",
    "app/(tools)/llm-eval-tracker/llm-eval-tracker-client.tsx",
    "@[48rem]:grid-cols-4",
    /[" ]sm:grid-cols-4/,
  ],
  [
    "the Token-Cost figures",
    "app/(tools)/token-cost-tracker/token-cost-tracker-client.tsx",
    "@xl:grid-cols-4",
    /[" ]sm:grid-cols-4/,
  ],
  [
    "the Prompt Registry figures",
    "app/(tools)/prompt-registry/prompt-registry-client.tsx",
    "@[48rem]:grid-cols-4",
    /[" ]sm:grid-cols-4/,
  ],
];

describe("columns in a narrow page", () => {
  it.each(LAYOUTS)("lays out %s by the room it has", (_name, file, columns, byScreen) => {
    const code = src(file);
    expect(code).toMatch(/[" ]@container[" ]/);
    expect(code).toContain(columns);
    expect(code).not.toMatch(byScreen);
  });

  it("never mixes a container's columns with a screen's on one grid (the screen's always win)", () => {
    for (const [, file, columns] of LAYOUTS) {
      const line = src(file)
        .split("\n")
        .find((l) => l.includes(columns))!;
      expect(line, file).not.toMatch(/[" ](sm|md|lg|xl):grid-cols/);
    }
  });

  it("lays out every tool's row of figures by the room it has", () => {
    const code = src("components/shared/kpi-grid.tsx");
    expect(code).toContain('cn("@container"');
    expect(code).toContain('"@xl:grid-cols-4"');
    expect(code).not.toMatch(/"(sm|md|lg|xl):grid-cols/);
  });

  // Five across in 720 px (1024 beside the open side menu) broke "sprints" in two.
  it("puts the five tech debt figures in one row only where their words fit", () => {
    expect(src("app/(tools)/tech-debt/tech-debt-client.tsx")).toContain(
      "<KpiGrid cols={[2, 3, 3, 5]}"
    );
    expect(src("components/shared/kpi-grid.tsx")).toContain('5: "@3xl:grid-cols-5"');
  });

  it("wraps a Kanban card's two menus when its column can't hold both", () => {
    const code = src("app/(tools)/kanban/flow-board.tsx");
    expect(code).toContain("xs:flex-row xs:flex-wrap");
    expect(code).not.toContain("xs:w-28");
  });

  it("gives a story map card's buttons their own row on touch, where they always show", () => {
    const code = src("app/(tools)/story-mapper/story-mapper-client.tsx");
    const strip = code
      .split("\n")
      .find((l) => l.includes("absolute top-1 right-1") && l.includes("group-hover:opacity-100"))!;
    expect(strip).toContain("[@media(pointer:coarse)]:static");
  });
});
