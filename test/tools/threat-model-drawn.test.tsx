import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Threat } from "@/lib/stores/workspace-types";

/**
 * The drawn threat model: as many bolts as the severity says, a shield for every
 * threat the mitigation rate counts, and one ruled sheet exactly over the
 * matrix, whose numbers and names stay in the table.
 */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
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

import { coverTint } from "@/app/(tools)/threat-model/coverage-matrix";
import { SeverityBolts, severityStep } from "@/app/(tools)/threat-model/severity";
import { ShieldRow } from "@/app/(tools)/threat-model/shield-row";
import { STRIDE_OPTIONS, strideOf } from "@/app/(tools)/threat-model/stride";
import { ThreatModelClient } from "@/app/(tools)/threat-model/threat-model-client";

const threat = (id: string, patch: Partial<Threat>): Threat => ({
  id,
  service: "auth-api",
  category: "spoofing",
  severity: 3,
  status: "open",
  raisedAt: "2026-12-01",
  ...patch,
});

const page = (threats: Threat[]) => {
  useWorkspaceStore.setState({ threatModels: [{ id: "threatModel:current", threats }] });
  return render(
    <TooltipProvider>
      <ThreatModelClient />
    </TooltipProvider>
  ).container;
};

describe("severity in bolts", () => {
  it("fills as many of the five as the severity says", () => {
    for (const n of [1, 3, 5]) {
      const { container, unmount } = render(<SeverityBolts severity={n} />);
      expect(container.querySelectorAll("path")).toHaveLength(5);
      expect(container.querySelectorAll("path.fill-current")).toHaveLength(n);
      unmount();
    }
  });

  it("keeps a hand-edited severity on the scale", () => {
    expect([9, -2, 4.4, "high", undefined].map(severityStep)).toEqual([5, 1, 4, 3, 3]);
  });
});

describe("the shields under the mitigation rate", () => {
  it("are one for each threat that counts, whole for the mitigated; accepted ones are left out", () => {
    const container = page([
      threat("a", { status: "mitigated" }),
      threat("b", { status: "open" }),
      threat("c", { status: "mitigating" }),
      threat("d", { status: "accepted" }),
    ]);
    const row = container.querySelector("[data-shields]")!;
    expect(row).toHaveAttribute("data-shields", "1/3");
    expect(row.querySelectorAll("g")).toHaveLength(3);
    expect(row.querySelectorAll(".ink-fill-success")).toHaveLength(1);
    expect(row.parentElement).toHaveTextContent(/^33%$/);
  });

  it("are none without threats, and a tube once there are too many to count", () => {
    const { container, rerender } = render(<ShieldRow done={0} of={0} />);
    expect(container.querySelector("svg")).toBeNull();
    rerender(<ShieldRow done={6} of={40} />);
    expect(container.querySelector("g")).toBeNull();
    expect(container.querySelector<HTMLElement>(".meter-fill")!.style.width).toBe("15%");
  });
});

describe("the matrix", () => {
  it("has a picture over each letter and one sheet as wide and high as its cells", () => {
    const container = page([
      threat("a", {}),
      threat("b", { service: "billing", category: "denial_of_service" }),
      threat("c", { service: "search", category: "denial_of_service" }),
    ]);
    const table = container.querySelector("table")!;
    expect(
      Array.from(table.querySelectorAll("thead [data-ink]")).map((s) => s.getAttribute("data-ink"))
    ).toEqual(STRIDE_OPTIONS.map((o) => o.art.name));
    const sheets = table.querySelectorAll<SVGElement>("tbody svg");
    expect(sheets).toHaveLength(1);
    expect(sheets[0].style.width).toBe("600%");
    expect(sheets[0].style.height).toBe("300%");
    expect(sheets[0].closest("td")).toBe(table.querySelector("tbody td"));
  });

  it("reads out the count, and the whole name of each category once", () => {
    const container = page([threat("a", {}), threat("b", {})]);
    const row = within(container.querySelector("tbody")!).getByRole("row");
    expect(within(row).getAllByRole("cell")[0]).toHaveTextContent(/^2$/);
    expect(screen.getAllByRole("columnheader", { name: "Elevation of Privilege" })).toHaveLength(1);
  });

  it("darkens the paper with the count, and leaves an empty cell plain", () => {
    expect(coverTint(0)).toBe("");
    expect(new Set([1, 2, 3].map(coverTint)).size).toBe(3);
    expect(coverTint(50)).toBe(coverTint(3));
  });
});

describe("a threat's card", () => {
  it("shows the way in and what stands in it", () => {
    const container = page([
      threat("a", { category: "tampering", status: "mitigated", severity: 5 }),
      threat("b", { category: "old_name" as Threat["category"], status: "accepted", severity: 1 }),
    ]);
    const cards = Array.from(container.querySelectorAll("[data-remove-threat]")).map(
      (b) => b.parentElement!.parentElement!
    );
    const art = cards.map((c) =>
      Array.from(c.querySelectorAll("[data-ink]")).map((s) => s.getAttribute("data-ink"))
    );
    expect(art).toEqual([
      ["tampering", "shield-holds"],
      ["spoofing", "risk-signed-for"],
    ]);
    expect(cards[0].querySelector("[data-bolts]")).toHaveAttribute("data-bolts", "5");
    expect(strideOf("old_name").label).toBe("Spoofing");
  });
});
