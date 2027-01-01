import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { todayLocalISO } from "@/lib/utils/formatters";
import { generateSloPrompts } from "@/lib/ai-prompts/slo-builder";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/**
 * Audit V3 E08: the SLO CSV wrote Target as the stored ratio
 * (99.99 % came out as 0.9998999999999999) under a header with no unit.
 * It now says "Target (%)" and holds the percentage the page shows.
 */

const exported = vi.hoisted(() => ({
  csv: null as null | { headers: string[]; rows: unknown[][] },
}));

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: () => null,
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: (p: { csvData: { headers: string[]; rows: unknown[][] } }) => {
    exported.csv = p.csvData;
    return null;
  },
}));
vi.mock("@/components/shared/smart-input", () => ({
  SmartInput: () => null,
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import { SloBuilderClient } from "@/app/(tools)/slo-builder/slo-builder-client";

beforeEach(() => {
  exported.csv = null;
  useWorkspaceStore.setState({
    sloBuilders: [
      {
        id: "sloBuilder:current",
        slos: [
          // What Add SLO stores for 99.99: 99.99 / 100.
          { id: "s1", name: "pay", sliDescription: "2xx", target: 99.99 / 100, windowDays: 30 },
          { id: "s2", name: "auth", sliDescription: "2xx", target: 0.99999, windowDays: 30 },
        ],
        burns: [],
      },
    ] as never,
  });
});

describe("SLO builder CSV target (E08)", () => {
  it("distinguishes same-name SLOs and exports each rate with its period", () => {
    const slos = [1, 3, 7].map((windowDays, i) => ({
      id: "s" + i,
      name: "API",
      sliDescription: ["Search", "Catalog", "Profile"][i],
      target: 0.99,
      windowDays,
    }));
    const burns = slos.map((s) => ({
      id: "b" + s.id,
      sloId: s.id,
      date: todayLocalISO(),
      errorMinutes: 14.4,
    }));
    useWorkspaceStore.setState({ sloBuilders: [{ id: "sloBuilder:current", slos, burns }] });
    render(<SloBuilderClient />);
    const { headers, rows } = exported.csv!;
    expect(rows.map((r) => r[headers.indexOf("Rate period (days)")])).toEqual([1, 3, 7]);
    expect(rows.map((r) => r[headers.indexOf("Burn rate")])).toEqual(["1.00", "0.33", "0.14"]);
    for (const s of slos) {
      expect(
        screen.getByRole("button", { name: new RegExp("Delete .*from API .*" + s.sliDescription) })
      ).toBeVisible();
      expect(
        screen.getByRole("button", { name: new RegExp("Remove API .*" + s.sliDescription) })
      ).toBeVisible();
    }
  });

  it("exports Target as a labelled percentage", () => {
    render(<SloBuilderClient />);
    const { headers, rows } = exported.csv!;
    const col = headers.indexOf("Target (%)");
    expect(col).toBe(1);
    expect(rows[0][col]).toBe(99.99);
    // Five nines keeps its last digit rather than rounding to 100.
    expect(rows[1][col]).toBe(99.999);
  });

  it("gives the window the budget was read over, for one saved past ten years", () => {
    const [doc] = useWorkspaceStore.getState().sloBuilders ?? [];
    const slos = doc.slos.map((slo) => ({ ...slo, windowDays: 99_999_999 }));
    useWorkspaceStore.setState({ sloBuilders: [{ ...doc, slos }] });
    render(<SloBuilderClient />);
    expect(exported.csv!.rows[0][exported.csv!.headers.indexOf("Window (days)")]).toBe(3650);
    expect(screen.getAllByText("3650-day window")).toHaveLength(2);
  });

  // The card and the AI prompt rounded to two decimals: five nines read as
  // 100.00%, a target that allows no errors, beside a 0.4 minute budget.
  it("shows the same percentage on the SLO's card", () => {
    render(<SloBuilderClient />);
    expect(screen.getByText("99.99%")).toBeTruthy();
    expect(screen.getByText("99.999%")).toBeTruthy();
    expect(screen.queryByText(/^100(\.0+)?%$/, { selector: ".font-data.text-text" })).toBeNull();
  });

  it("gives the AI prompts the target that was set", () => {
    const row = (target: number) => ({
      name: "pay",
      target,
      windowDays: 30,
      errorBudgetMinutes: 0.4,
      consumedMinutes: 0,
      remainingPct: 100,
      status: "Healthy" as const,
      sliDescription: "2xx",
    });
    const prompts = generateSloPrompts({
      slos: [99.9, 99.995, 99.999, 100].map((n) => row(n / 100)),
    });
    expect(prompts).toHaveLength(2);
    // "At risk" was "over 50% consumed" here long after the page had dropped that rule.
    expect(prompts[0].prompt).not.toMatch(/50%/);
    expect(prompts[0].prompt).toContain(
      "Go by the Status column: “At risk” means the budget runs out at the last 7 days' pace, however much is left."
    );
    for (const { prompt } of prompts) {
      expect(Array.from(prompt.matchAll(/\| pay \| ([^ ]+) \|/g), (m) => m[1])).toEqual([
        "99.9%",
        "99.995%",
        "99.999%",
        "100%",
      ]);
    }
  });
});
