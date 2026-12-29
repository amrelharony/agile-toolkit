import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { PolarityMapClient } from "@/app/(tools)/polarity-map/polarity-map-client";
import type { PolarityPole } from "@/lib/stores/workspace-types";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/** The map's drawing: it frames the lists, and says nothing the page doesn't. */

const pole = (side: "left" | "right", label: string): PolarityPole => ({
  id: side,
  polarityId: "p",
  side,
  label,
  upsides: [`${label} up`],
  downsides: [`${label} down`],
});

beforeEach(() =>
  useWorkspaceStore.setState({
    polarities: [
      { id: "p", title: "A tension", greaterPurpose: "Good teams", deeperFear: "Chaos" },
    ],
    polarityPoles: [pole("left", "Autonomy"), pole("right", "Standards")],
  })
);

describe("the polarity map", () => {
  it("keeps the four lists in reading order, each under its own label", () => {
    render(<PolarityMapClient />);
    const boxes = Array.from(document.querySelectorAll("textarea"));
    expect(boxes.map((b) => b.value)).toEqual([
      "Autonomy up",
      "Autonomy down",
      "Standards up",
      "Standards down",
    ]);
    expect(boxes.map((b) => b.labels?.[0].textContent)).toEqual([
      "Upsides (one per line)",
      "Downsides (one per line)",
      "Upsides (one per line)",
      "Downsides (one per line)",
    ]);
  });

  it("draws the loop and the pictures for the eye alone", () => {
    render(<PolarityMapClient />);
    const loops = Array.from(document.querySelectorAll("[data-loop]"));
    expect(loops).toHaveLength(2);
    for (const svg of loops) expect(svg.closest("[aria-hidden='true']")).not.toBeNull();
    expect(screen.queryAllByRole("img")).toHaveLength(0);
    expect(screen.getByText("↑ Good teams")).toBeInTheDocument();
    expect(screen.getByText("↓ Chaos")).toBeInTheDocument();
  });

  it("draws no banner for a purpose or a fear nobody wrote", () => {
    useWorkspaceStore.setState({ polarities: [{ id: "p", title: "A tension" }] });
    render(<PolarityMapClient />);
    expect(screen.queryByText(/[↑↓]/)).toBeNull();
  });

  it("writes the poles on the empty map as they are typed, unheard", () => {
    render(<PolarityMapClient />);
    fireEvent.change(screen.getByLabelText("Left pole label"), { target: { value: "Speed" } });
    fireEvent.change(screen.getByLabelText("Right pole label"), { target: { value: "Care" } });
    const small = document.querySelector<HTMLElement>("div[aria-hidden='true']")!;
    expect(within(small).getByText("Speed")).toBeInTheDocument();
    expect(within(small).getByText("Care")).toBeInTheDocument();
  });
});
