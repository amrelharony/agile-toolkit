import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/**
 * Polarity Map: "Create polarity" used to do nothing, with no message,
 * when the title or a pole label was empty.
 */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: () => null,
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ csvData }: { csvData?: { headers: string[]; rows: unknown[][] } }) => (
    <pre data-testid="csv">{JSON.stringify(csvData)}</pre>
  ),
}));
const toastSpy = vi.hoisted(() => Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { PolarityMapClient } from "@/app/(tools)/polarity-map/polarity-map-client";

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const create = () => fireEvent.click(screen.getByRole("button", { name: "Create polarity" }));
const polarities = () => useWorkspaceStore.getState().polarities ?? [];

beforeEach(() => {
  toastSpy.mockReset();
  useWorkspaceStore.setState({ polarities: [], polarityPoles: [] });
});

describe("Polarity Map: Create polarity validation", () => {
  it("names the empty pole labels instead of doing nothing", () => {
    render(<PolarityMapClient />);
    type("Polarity title", "Autonomy and standardization");
    create();

    expect(polarities()).toHaveLength(0);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter a left pole label and a right pole label to create the polarity."
    );
    expect(screen.getByLabelText("Left pole label")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Right pole label")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Polarity title")).not.toHaveAttribute("aria-invalid");
    // The first empty one has focus, on each try.
    expect(screen.getByLabelText("Left pole label")).toHaveFocus();
    type("Left pole label", "Autonomy");
    create();
    expect(screen.getByLabelText("Right pole label")).toHaveFocus();
  });

  it("asks for all three when the form is empty", () => {
    render(<PolarityMapClient />);
    create();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter a polarity title, a left pole label and a right pole label to create the polarity."
    );
  });

  it("creates the polarity and clears the message once the fields are filled", () => {
    render(<PolarityMapClient />);
    type("Polarity title", "Autonomy and standardization");
    create();
    type("Left pole label", "Autonomy");
    type("Right pole label", "Standardization");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    create();

    expect(polarities()).toHaveLength(1);
    expect(useWorkspaceStore.getState().polarityPoles).toHaveLength(2);
  });
});

describe("Polarity Map: a delete, and the CSV", () => {
  const pole = (id: string, polarityId: string, side: "left" | "right", label: string) => ({
    id,
    polarityId,
    side,
    label,
    upsides: [`${label} up`],
    downsides: [],
  });

  beforeEach(() =>
    useWorkspaceStore.setState({
      polarities: [
        { id: "a", title: "First", greaterPurpose: "Thrive", deeperFear: "Stall" },
        { id: "b", title: "Second" },
      ],
      polarityPoles: [
        pole("a1", "a", "left", "Speed"),
        pole("a2", "a", "right", "Quality"),
        pole("b1", "b", "left", "Team"),
        pole("b2", "b", "right", "Task"),
      ],
    })
  );

  it("Undo puts a deleted polarity back in its place with both poles", async () => {
    render(<PolarityMapClient />);
    fireEvent.click(screen.getByRole("button", { name: "Remove polarity: First" }));
    expect(polarities().map((p) => p.id)).toEqual(["b"]);
    expect(useWorkspaceStore.getState().polarityPoles?.map((p) => p.id)).toEqual(["b1", "b2"]);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Remove polarity: Second" })).toHaveFocus()
    );

    const opts = toastSpy.mock.calls.at(-1)?.[1] as { action: { onClick: () => void } };
    act(() => opts.action.onClick());
    expect(polarities().map((p) => p.id)).toEqual(["a", "b"]);
    const back = useWorkspaceStore.getState().polarityPoles ?? [];
    expect(back.map((p) => p.id)).toEqual(["a1", "a2", "b1", "b2"]);
    expect(back[0].upsides).toEqual(["Speed up"]);
  });

  it("deleting the last one puts focus on the title box", async () => {
    render(<PolarityMapClient />);
    fireEvent.click(screen.getByRole("button", { name: "Remove polarity: First" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove polarity: Second" }));
    await waitFor(() => expect(screen.getByLabelText("Polarity title")).toHaveFocus());
  });

  it("the CSV holds the greater purpose, the deeper fear and a polarity with no poles yet", () => {
    useWorkspaceStore.setState({
      polarities: [...polarities(), { id: "c", title: "Unnamed poles", deeperFear: "Drift" }],
    });
    render(<PolarityMapClient />);
    const csv = JSON.parse(screen.getByTestId("csv").textContent ?? "") as {
      headers: string[];
      rows: string[][];
    };
    expect(csv.headers.slice(-2)).toEqual(["Greater purpose", "Deeper fear"]);
    expect(csv.rows[0]).toEqual(["First", "Speed", "left", "Speed up", "", "Thrive", "Stall"]);
    expect(csv.rows).toHaveLength(5);
    expect(csv.rows[4]).toEqual(["Unnamed poles", "", "", "", "", "", "Drift"]);
  });
});

describe("Polarity Map: Enter adds, as the button does", () => {
  const enter = (label: string, over = {}) =>
    fireEvent.keyDown(screen.getByLabelText(label), { key: "Enter", ...over });

  it("creates the polarity from any of its boxes, but not on the Enter that ends a composed word", () => {
    render(<PolarityMapClient />);
    type("Polarity title", "Autonomy and standardization");
    enter("Polarity title");
    expect(polarities()).toHaveLength(0);
    expect(screen.getByLabelText("Left pole label")).toHaveFocus();
    type("Left pole label", "Autonomy");
    type("Right pole label", "Standardization");
    enter("Right pole label", { isComposing: true });
    expect(polarities()).toHaveLength(0);
    enter("Right pole label");
    expect(polarities()).toHaveLength(1);
  });

  it("names a polarity's missing poles too", () => {
    useWorkspaceStore.setState({ polarities: [{ id: "p1", title: "Speed and care" }] });
    render(<PolarityMapClient />);
    type("Left pole label for Speed and care", "Speed");
    enter("Left pole label for Speed and care");
    expect(screen.getByLabelText("Right pole label for Speed and care")).toHaveFocus();
    type("Right pole label for Speed and care", "Care");
    enter("Right pole label for Speed and care");
    expect(useWorkspaceStore.getState().polarityPoles?.map((p) => p.label)).toEqual([
      "Speed",
      "Care",
    ]);
  });
});
