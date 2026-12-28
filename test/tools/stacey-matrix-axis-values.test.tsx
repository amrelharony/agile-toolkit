import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { recentSignals, __resetSignalBus } from "@/lib/signals/signal-bus";

/**
 * Stacey Matrix's Plot checks agreement and certainty with the shared 0–1
 * rule (lib/metrics/validate; audit SYS-04, S06's Stacey row): a value
 * outside 0–1 (7 on a 1–10 scale, 1.5, -0.5) or a cleared field is an error
 * under the form, not a clamp to 0/1 or a silent 0.5. Nothing is plotted,
 * logged or signalled, and what was typed stays. 0 and 1 are values: the
 * corners are plotted as typed.
 */

const hist = vi.hoisted(() => ({ log: vi.fn() }));
const toastSpy = vi.hoisted(() => Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: () => null,
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: () => null,
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: hist.log }),
}));
vi.mock("next/dynamic", () => ({
  default: () =>
    function DynamicStub() {
      return null;
    },
}));

import { DotTooltip } from "@/app/(tools)/stacey-matrix/charts";
import { StaceyMatrixClient } from "@/app/(tools)/stacey-matrix/stacey-matrix-client";

const items = () => useWorkspaceStore.getState().staceyItems ?? [];
const signals = () => recentSignals().filter((s) => s.kind === "decision.staceyClassified");
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const AGREEMENT = "Agreement (0–1)";
const CERTAINTY = "Certainty (0–1)";

function plot(title: string, agreement: string, certainty: string) {
  fireEvent.change(field("Item or problem"), { target: { value: title } });
  fireEvent.change(field(AGREEMENT), { target: { value: agreement } });
  fireEvent.change(field(CERTAINTY), { target: { value: certainty } });
  fireEvent.click(screen.getByRole("button", { name: /Plot/ }));
}

/** The message under a field, by its aria-describedby. */
function messageFor(label: string): string | null {
  const id = field(label).getAttribute("aria-describedby");
  return id ? (document.getElementById(id)?.textContent ?? null) : null;
}

/** Nothing reached the store, the history or the signal bus. */
function expectNothingPlotted() {
  expect(items()).toEqual([]);
  expect(hist.log).not.toHaveBeenCalled();
  expect(signals()).toEqual([]);
}

beforeEach(() => {
  useWorkspaceStore.setState({ staceyItems: [] });
  hist.log.mockReset();
  toastSpy.mockReset();
  __resetSignalBus();
});

describe("Stacey Matrix: an axis outside 0–1 is an error, never a clamp", () => {
  it("refuses 7 / 3 (a 1–10 scale) instead of storing a1.00 c1.00 Simple", () => {
    render(<StaceyMatrixClient />);
    plot("Pricing page", "7", "3");
    expectNothingPlotted();
    expect(messageFor(AGREEMENT)).toBe("Agreement: Use a number from 0 to 1.");
    expect(messageFor(CERTAINTY)).toBe("Certainty: Use a number from 0 to 1.");
    expect(field(AGREEMENT)).toHaveAttribute("aria-invalid", "true");
    // What was typed stays, and the first wrong axis has focus.
    expect(field("Item or problem").value).toBe("Pricing page");
    expect(field(AGREEMENT).value).toBe("7");
    expect(field(CERTAINTY).value).toBe("3");
    expect(document.activeElement).toBe(field(AGREEMENT));
  });

  it("refuses 1.5 and -0.5, naming only the axes that are wrong", () => {
    render(<StaceyMatrixClient />);
    plot("Migration", "1.5", "0.4");
    expectNothingPlotted();
    expect(messageFor(AGREEMENT)).toBe("Agreement: Use a number from 0 to 1.");
    expect(messageFor(CERTAINTY)).toBeNull();
    expect(field(CERTAINTY)).not.toHaveAttribute("aria-invalid");

    fireEvent.change(field(AGREEMENT), { target: { value: "0.4" } });
    fireEvent.change(field(CERTAINTY), { target: { value: "-0.5" } });
    expect(messageFor(AGREEMENT)).toBeNull();
    expect(messageFor(CERTAINTY)).toBe("Certainty: Use a number from 0 to 1.");
    fireEvent.click(screen.getByRole("button", { name: /Plot/ }));
    expectNothingPlotted();
  });

  it("asks for a cleared axis instead of plotting it at 0.5", () => {
    render(<StaceyMatrixClient />);
    plot("Vendor choice", "", "0.9");
    expectNothingPlotted();
    expect(messageFor(AGREEMENT)).toBe("Agreement: Enter a number from 0 to 1.");
    expect(field(AGREEMENT).value).toBe("");
  });

  it("plots once fixed, and clears the message", () => {
    render(<StaceyMatrixClient />);
    plot("Pricing page", "7", "0.2");
    fireEvent.change(field(AGREEMENT), { target: { value: "0.7" } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Plot/ }));
    expect(items()).toHaveLength(1);
    expect(items()[0]).toMatchObject({
      title: "Pricing page",
      agreement: 0.7,
      certainty: 0.2,
      region: "complicated",
    });
    expect(hist.log).toHaveBeenCalledTimes(1);
    expect(signals()).toHaveLength(1);
    expect(field(AGREEMENT).value).toBe("0.5");
  });
});

describe("Stacey Matrix: the ends of the scale are values", () => {
  it("plots 0 / 0 as chaotic and 1 / 1 as simple, as typed", () => {
    render(<StaceyMatrixClient />);
    plot("Outage", "0", "0");
    plot("Payroll run", "1", "1");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(items().map((i) => [i.title, i.agreement, i.certainty, i.region])).toEqual([
      ["Outage", 0, 0, "chaotic"],
      ["Payroll run", 1, 1, "simple"],
    ]);
  });

  it("plots the prefilled 0.5 / 0.5 as complex", () => {
    render(<StaceyMatrixClient />);
    fireEvent.change(field("Item or problem"), { target: { value: "New market" } });
    fireEvent.click(screen.getByRole("button", { name: /Plot/ }));
    expect(items()[0]).toMatchObject({ agreement: 0.5, certainty: 0.5, region: "complex" });
  });
});

describe("Stacey Matrix: the name, and a delete", () => {
  it("asks for the name when it is blank, with focus on it", () => {
    render(<StaceyMatrixClient />);
    plot("   ", "0.5", "0.5");
    expectNothingPlotted();
    expect(messageFor("Item or problem")).toBe("Name the item or problem.");
    expect(field("Item or problem")).toHaveAttribute("aria-invalid", "true");
    expect(field("Item or problem")).toHaveFocus();
    fireEvent.change(field("Item or problem"), { target: { value: "Outage" } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("Undo puts a deleted item back in its place, and focus stays in the list", async () => {
    render(<StaceyMatrixClient />);
    plot("One", "0.5", "0.5");
    plot("Two", "0.5", "0.5");
    plot("Three", "0.5", "0.5");
    fireEvent.click(screen.getByRole("button", { name: "Remove Two" }));
    expect(items().map((i) => i.title)).toEqual(["One", "Three"]);
    await waitFor(() => expect(screen.getByRole("button", { name: "Remove Three" })).toHaveFocus());

    const [label, opts] = toastSpy.mock.calls.at(-1) as unknown as [
      string,
      { action: { onClick: () => void } },
    ];
    expect(label).toBe("Deleted “Two”");
    act(() => opts.action.onClick());
    expect(items().map((i) => i.title)).toEqual(["One", "Two", "Three"]);
  });

  it("deleting a region's only item moves focus to another region's, not up to the form", async () => {
    render(<StaceyMatrixClient />);
    plot("One", "0.5", "0.5");
    plot("Agreed", "1", "1");
    fireEvent.click(screen.getByRole("button", { name: "Remove Agreed" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Remove One" })).toHaveFocus());
  });

  it("deleting the last item puts focus on the name box", async () => {
    render(<StaceyMatrixClient />);
    plot("One", "0.5", "0.5");
    fireEvent.click(screen.getByRole("button", { name: "Remove One" }));
    await waitFor(() => expect(field("Item or problem")).toHaveFocus());
  });
});

describe("Stacey Matrix: Enter and the dot's tooltip", () => {
  it("plots the item on Enter, but not on the Enter that ends a composed word", () => {
    render(<StaceyMatrixClient />);
    fireEvent.change(field("Item or problem"), { target: { value: "تسعير" } });
    fireEvent.keyDown(field("Item or problem"), { key: "Enter", isComposing: true });
    expectNothingPlotted();
    fireEvent.keyDown(field("Item or problem"), { key: "Enter" });
    expect(items().map((i) => i.title)).toEqual(["تسعير"]);
    // From a number's box too, and an item without a name still says so.
    fireEvent.keyDown(field(CERTAINTY), { key: "Enter" });
    expect(items()).toHaveLength(1);
    expect(messageFor("Item or problem")).toBe("Name the item or problem.");
  });

  it("names the dot's item, and each one plotted at the same place", () => {
    const data = [
      { title: "Pricing page", x: 0.7, y: 0.2 },
      { title: "Old database", x: 0.1, y: 0.9 },
      { title: "New market", x: 0.7, y: 0.2 },
    ];
    const { container, rerender } = render(<DotTooltip data={data} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<DotTooltip active payload={[{ payload: data[0] }]} data={data} />);
    expect(screen.getByText("Pricing page")).toBeInTheDocument();
    expect(screen.getByText("New market")).toBeInTheDocument();
    expect(screen.queryByText("Old database")).toBeNull();
    expect(container).toHaveTextContent("Agreement 0.2 · Certainty 0.7");
  });
});
