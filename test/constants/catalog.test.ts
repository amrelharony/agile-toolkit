import { describe, expect, it } from "vitest";
import {
  getShelfTools,
  getShelfToolsByCategory,
  getVisibleCategories,
  getVisibleTools,
  getVisibleToolsByCategory,
  isShelved,
} from "@/lib/tools/catalog";
import { tools } from "@/lib/constants/tools";

describe("tool catalog visibility", () => {
  it("always shows the comics, the book and their Library category", () => {
    expect(getVisibleTools().some((t) => t.id === "comics")).toBe(true);
    expect(getVisibleToolsByCategory("Library").map((t) => t.id)).toEqual(["comics", "book"]);
    expect(getVisibleCategories()).toContain("Library");
  });

  it("never lists an empty category", () => {
    for (const c of getVisibleCategories()) {
      expect(getVisibleToolsByCategory(c).length).toBeGreaterThan(0);
    }
  });
});

describe("the More tools shelf", () => {
  const SCRUM_CORE = [
    "retro",
    "planning-poker",
    "standup",
    "sprint-goal",
    "sprint-metrics",
    "capacity-planner",
    "impediments",
    "health-check",
    "kanban",
    "burndown",
    "velocity",
    "prioritizer",
    "wsjf",
    "okrs",
    "one-on-one",
    "dod-builder",
    "canvas",
  ];

  it("holds the off-audience tools and nothing from the Scrum core", () => {
    const shelf = getShelfTools().map((t) => t.id);
    // 33, plus the tools plan's phase 2: Relative Sizing, Strategy Tree and A/B Calculator;
    // plus the tools plan's phase 3: its 12 games, assessments and framework kits.
    expect(shelf).toHaveLength(48);
    expect(shelf).toEqual(
      expect.arrayContaining([
        "model-card",
        "llm-eval-tracker",
        "threat-model",
        "incident-commander",
        "post-mortem",
        "devex-survey",
        "wardley-map",
        "rfc-tracker",
      ])
    );
    for (const id of SCRUM_CORE) expect(shelf, id).not.toContain(id);
  });

  it("is hidden by default and listed once Show all tools is on", () => {
    expect(getVisibleTools().some(isShelved)).toBe(false);
    expect(getVisibleTools(true).filter(isShelved)).toHaveLength(48);
    expect(getVisibleCategories()).not.toContain("AI / LLM Product Management");
    expect(getVisibleCategories(true)).toContain("AI / LLM Product Management");
    expect(getVisibleToolsByCategory("Security & Compliance")).toEqual([]);
  });

  it("removes nothing but VIP tools from the registry (routes, sitemap and MCP keep the rest)", () => {
    expect(getVisibleTools(true)).toEqual(tools.filter((t) => t.access !== "vip"));
  });

  it("groups the shelf by registry category without empty groups", () => {
    const groups = getShelfToolsByCategory();
    expect(groups.length).toBeGreaterThan(1);
    expect(groups.every((g) => g.tools.length > 0)).toBe(true);
    expect(groups.flatMap((g) => g.tools)).toHaveLength(48);
  });

  it("leaves out a shelved tool held back with pendingApproval, as every list does", () => {
    const shelved = tools.find((t) => isShelved(t) && t.access !== "vip")!;
    const held: (typeof tools)[number] = {
      ...shelved,
      id: "held-back",
      path: "/held-back",
      pendingApproval: true,
    };
    tools.push(held);
    try {
      expect(getShelfTools().map((t) => t.id)).not.toContain("held-back");
      expect(getShelfTools()).toHaveLength(48);
      expect(getShelfToolsByCategory().flatMap((g) => g.tools)).not.toContain(held);
      expect(getVisibleTools(true)).not.toContain(held);
    } finally {
      tools.splice(tools.indexOf(held), 1);
    }
    expect(tools.some((t) => t.id === "held-back")).toBe(false);
  });
});
