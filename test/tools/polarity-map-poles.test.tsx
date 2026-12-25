import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * Polarity Map: a polarity an agent creates shows on the page (audit T118).
 * create_polarity now writes both poles, as Create polarity does, and a
 * polarity stored without them (an agent's, from before) is shown with a
 * form for its pole labels instead of being hidden.
 */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { PolarityMapClient } from "@/app/(tools)/polarity-map/polarity-map-client";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import "@/lib/actions/tools/polarity-map";

beforeEach(() => useWorkspaceStore.setState({ polarities: [], polarityPoles: [] }));

describe("Polarity Map: an agent's polarity is one the page draws", () => {
  it("shows a polarity created by create_polarity with both poles", async () => {
    render(<PolarityMapClient />);
    const action = registry.get("tool.polarity_map.create_polarity")!;
    await act(async () => {
      await action.handler(
        action.paramsSchema.parse({
          title: "Autonomy and standards",
          leftPole: "Autonomy",
          rightPole: "Standards",
        }),
        { userId: "u", source: "agent", squadProfileIds: [] }
      );
    });
    expect(screen.getByText("Autonomy and standards")).toBeInTheDocument();
    expect(screen.getByText("Autonomy")).toBeInTheDocument();
    expect(screen.getByText("Standards")).toBeInTheDocument();
    expect(screen.getAllByText("Upsides (one per line)")).toHaveLength(2);
  });

  it("shows a polarity stored without poles and asks for their labels", async () => {
    useWorkspaceStore.setState({ polarities: [{ id: "old", title: "Speed and quality" }] });
    render(<PolarityMapClient />);
    expect(screen.getByText("Speed and quality")).toBeInTheDocument();
    expect(screen.getByText(/This polarity has no poles yet/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Left pole label for Speed and quality"), {
      target: { value: "Speed" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add poles" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter a right pole label to map this polarity."
    );
    expect(screen.getByLabelText("Right pole label for Speed and quality")).toHaveFocus();
    expect(useWorkspaceStore.getState().polarityPoles).toEqual([]);

    fireEvent.change(screen.getByLabelText("Right pole label for Speed and quality"), {
      target: { value: " Quality " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add poles" }));
    expect(
      (useWorkspaceStore.getState().polarityPoles ?? []).map((p) => [p.polarityId, p.side, p.label])
    ).toEqual([
      ["old", "left", "Speed"],
      ["old", "right", "Quality"],
    ]);
    expect(screen.queryByText(/This polarity has no poles yet/)).not.toBeInTheDocument();
    expect(screen.getAllByText("Upsides (one per line)")).toHaveLength(2);
    // The form went as it was used: focus is on the first list to fill in.
    await waitFor(() =>
      expect(screen.getAllByLabelText(/Upsides \(one per line\)/)[0]).toHaveFocus()
    );
  });

  it("keeps the lines being typed when another device changes the same list, and drops a blank line", () => {
    const pole = (side: "left" | "right", upsides: string[]) => ({
      id: side,
      polarityId: "p",
      side,
      label: side,
      upsides,
      downsides: [],
    });
    const show = (upsides: string[]) =>
      useWorkspaceStore.setState({
        polarities: [{ id: "p", title: "Speed and quality" }],
        polarityPoles: [pole("left", upsides), pole("right", [])],
      });
    const upsides = () => useWorkspaceStore.getState().polarityPoles?.[0].upsides;
    show(["Fast"]);
    render(<PolarityMapClient />);
    const list = screen.getAllByLabelText(/Upsides \(one per line\)/)[0];
    act(() => list.focus());
    fireEvent.change(list, { target: { value: "Fast\nCheap" } });
    act(() => show(["Fast", "Theirs"]));
    expect(list).toHaveValue("Fast\nCheap");
    act(() => list.blur());
    expect(upsides()).toEqual(["Fast", "Cheap"]);

    act(() => list.focus());
    fireEvent.change(list, { target: { value: "Fast\nCheap\n\n" } });
    act(() => list.blur());
    expect(list).toHaveValue("Fast\nCheap");
    act(() => show(["Fast", "Theirs"]));
    expect(list).toHaveValue("Fast\nTheirs");

    // A list stored with a blank line and a space: passing through it saves nothing.
    act(() => show(["Fast ", "", "Cheap"]));
    act(() => list.focus());
    act(() => list.blur());
    expect(upsides()).toEqual(["Fast ", "", "Cheap"]);
  });
});
