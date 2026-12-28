import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { todayLocalISO } from "@/lib/utils/formatters";

/**
 * SLO builder: a target typed wrong could only be put right by deleting the
 * SLO, and its logged error minutes went with it. The pencil on its card
 * opens the settings; the minutes stay, and the budget, burn rate, CSV and
 * burn log read the new ones.
 */

const h = vi.hoisted(() => ({
  csv: null as null | { headers: string[]; rows: unknown[][] },
  log: vi.fn(),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: (p: { csvData: { headers: string[]; rows: unknown[][] } }) => {
    h.csv = p.csvData;
    return null;
  },
}));
vi.mock("@/lib/history/use-history-logger", () => ({ useHistoryLogger: () => ({ log: h.log }) }));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import { SloBuilderClient } from "@/app/(tools)/slo-builder/slo-builder-client";

const doc = () => (useWorkspaceStore.getState().sloBuilders ?? [])[0];
const cell = (row: number, header: string) => h.csv!.rows[row][h.csv!.headers.indexOf(header)];
const edit = (name: string) => {
  fireEvent.click(screen.getByRole("button", { name: `Edit ${name}` }));
  return within(screen.getByRole("group", { name: `Edit ${name}` }));
};
type Form = ReturnType<typeof edit>;
const type = (form: Form, label: RegExp, value: string) =>
  fireEvent.change(form.getByLabelText(label), { target: { value } });

beforeEach(() => {
  h.log.mockClear();
  useWorkspaceStore.setState({
    sloBuilders: [
      {
        id: "sloBuilder:current",
        slos: [
          { id: "a", name: "checkout", sliDescription: "2xx", target: 0.999, windowDays: 30 },
          { id: "b", name: "search", sliDescription: "2xx", target: 0.99, windowDays: 30 },
        ],
        burns: [{ id: "x", sloId: "a", date: todayLocalISO(), errorMinutes: 21.6 }],
      },
    ],
  });
});

describe("SLO builder: editing an SLO", () => {
  it("keeps the logged minutes, and the numbers follow the new settings", () => {
    render(<SloBuilderClient />);
    expect(cell(0, "Remaining %")).toBe("50.00");
    const form = edit("checkout");
    type(form, /^Name/, " payments ");
    type(form, /^SLI description/, "2xx on /pay");
    type(form, /^Target/, "99.5");
    expect(form.getByText("Budget: 216.0 min over 30 days")).toBeVisible();
    type(form, /^Window/, "15");
    type(form, /^Description/, "Owned by Payments");
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    expect(doc().slos).toEqual([
      {
        id: "a",
        name: "payments",
        sliDescription: "2xx on /pay",
        target: 0.995,
        windowDays: 15,
        description: "Owned by Payments",
      },
      { id: "b", name: "search", sliDescription: "2xx", target: 0.99, windowDays: 30 },
    ]);
    expect(doc().burns.map((b) => [b.id, b.sloId, b.errorMinutes])).toEqual([["x", "a", 21.6]]);
    // 0.5% of 15 days is 108 minutes, and 21.6 of them are used.
    expect(screen.getByText("108.0 min")).toBeVisible();
    expect(screen.getByText("80.0%")).toBeVisible();
    expect(screen.getByText("15-day window")).toBeVisible();
    expect(cell(0, "Target (%)")).toBe(99.5);
    expect(cell(0, "Budget (min)")).toBe("108.00");
    expect(cell(0, "Remaining %")).toBe("80.00");
    // The burn log names the SLO by what it is called now.
    expect(
      screen.getByRole("button", { name: /^Delete 21\.6 min on .* from payments$/ })
    ).toBeVisible();
    expect(h.log).toHaveBeenCalledWith("slo_updated", {
      sloId: "a",
      name: "payments",
      fields: ["name", "sliDescription", "target", "windowDays", "description"],
    });
  });

  it("says what is wrong beside its box, and saves nothing until it's right", () => {
    render(<SloBuilderClient />);
    const form = edit("checkout");
    type(form, /^Name/, " ");
    type(form, /^Target/, "");
    type(form, /^Window/, "3651");
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    expect(form.getByLabelText(/^Name/)).toHaveAccessibleDescription("Name is required.");
    expect(form.getByLabelText(/^Target/)).toHaveAccessibleDescription(
      "Target must be a percentage from 0 to 100, e.g. 99.9."
    );
    expect(form.getByLabelText(/^Window/)).toHaveAccessibleDescription(
      "Window must be from 1 to 3650 days."
    );
    expect(doc().slos[0]).toMatchObject({ name: "checkout", target: 0.999, windowDays: 30 });
    fireEvent.click(form.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText("checkout", { selector: "div" })).toBeVisible();
    expect(h.log).not.toHaveBeenCalled();
  });

  it("follows a change made elsewhere, and writes only what was changed here", () => {
    render(<SloBuilderClient />);
    const form = edit("checkout");
    type(form, /^Name/, "payments");
    const [now] = useWorkspaceStore.getState().sloBuilders ?? [];
    act(() =>
      useWorkspaceStore.setState({
        sloBuilders: [
          {
            ...now,
            // More digits than the box shows: an edit of the name mustn't round it to 100%.
            slos: now.slos.map((s) => (s.id === "a" ? { ...s, target: 0.9999999 } : s)),
          },
        ],
      })
    );
    expect(form.getByLabelText(/^Target/)).toHaveValue("100");
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    expect(doc().slos[0]).toMatchObject({ name: "payments", target: 0.9999999 });
    expect(h.log).toHaveBeenLastCalledWith("slo_updated", {
      sloId: "a",
      name: "payments",
      fields: ["name"],
    });
  });

  // An Arabic keypad has ٫ for its point and no other, so 99.5 couldn't be typed on it at all.
  it("reads a number typed on an Arabic or a European keypad, in every box of the page", () => {
    render(<SloBuilderClient />);
    const form = edit("checkout");
    type(form, /^Target/, "٩٩٫٥");
    type(form, /^Window/, "١٥");
    expect(form.getByText("Budget: 108.0 min over 15 days")).toBeVisible();
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    expect(doc().slos[0]).toMatchObject({ target: 0.995, windowDays: 15 });

    const box = (label: string, value: string) => {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
      fireEvent.blur(screen.getByLabelText(label));
    };
    box("Name", "api");
    box("SLI description", "2xx");
    box("Target (%)", "99,5");
    box("Window (days)", "٣٠");
    fireEvent.click(screen.getByRole("button", { name: "Add SLO" }));
    expect(doc().slos[2]).toMatchObject({ name: "api", target: 0.995, windowDays: 30 });

    box("Error minutes", "٤٫٥");
    box("Share failing (%)", "٢٠");
    expect(screen.getByText("Counts as 0.9 min of the budget.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Log burn" }));
    expect(doc().burns[1]).toMatchObject({ sloId: "a", errorMinutes: 0.9 });
  });

  it("reads 99,999 as five nines, not as ninety-nine thousand", () => {
    render(<SloBuilderClient />);
    const form = edit("checkout");
    type(form, /^Target/, "99,999");
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    expect(doc().slos[0].target).toBeCloseTo(0.99999, 8);
  });

  it("opens on the name, and hands the focus back to the pencil", async () => {
    render(<SloBuilderClient />);
    const form = edit("search");
    expect(form.getByLabelText(/^Name/)).toHaveFocus();
    fireEvent.keyDown(form.getByLabelText(/^Name/), { key: "Escape" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Edit search" })).toHaveFocus());
    expect(doc().slos[1].name).toBe("search");
  });
});
