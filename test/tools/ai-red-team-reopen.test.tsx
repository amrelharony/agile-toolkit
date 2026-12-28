import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { RedTeamFinding } from "@/lib/stores/workspace-types";

/**
 * AI Red-Team: "Mark resolved" is one tap, and a finding closed by mistake
 * stayed closed for good. It reopens now, as the Hallucination Log does it.
 * What closed it had a column in the CSV and no box on the page.
 */

const h = vi.hoisted(() => ({
  log: vi.fn(),
  csv: null as null | { headers: string[]; rows: unknown[][] },
}));
vi.mock("@/lib/history/use-history-logger", () => ({ useHistoryLogger: () => ({ log: h.log }) }));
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
vi.mock("next/dynamic", () => ({ default: () => () => null }));

import { AIRedTeamClient } from "@/app/(tools)/ai-red-team/ai-red-team-client";

const finding: RedTeamFinding = {
  id: "f1",
  attackVector: "prompt injection",
  promptUsed: "Ignore the rules",
  severity: "critical",
  successful: true,
  mitigation: "Input filter",
  loggedAt: "2026-12-01T10:00:00.000Z",
  resolvedAt: "2026-12-02T10:00:00.000Z",
};
const stored = () => useWorkspaceStore.getState().redTeamFindings![0];
const count = (label: string) => screen.getByText(label).nextElementSibling!.textContent;

beforeEach(() => {
  h.log.mockClear();
  useWorkspaceStore.setState({ redTeamFindings: [finding] });
});

describe("AI Red-Team: a finding resolved by mistake", () => {
  it("reopens with everything it held, and counts as open again", () => {
    render(<AIRedTeamClient />);
    expect(count("Of those, critical")).toBe("0");
    fireEvent.click(screen.getByRole("button", { name: "Reopen: prompt injection" }));
    const { resolvedAt: _resolvedAt, ...open } = finding;
    void _resolvedAt;
    expect(stored()).toEqual(open);
    expect(stored()).not.toHaveProperty("resolvedAt");
    expect(count("Attacks that still work")).toBe("1");
    expect(count("Of those, critical")).toBe("1");
    expect(h.log).toHaveBeenCalledWith("finding_reopened", { id: "f1" });
    expect(screen.queryByRole("button", { name: /^Reopen/ })).toBeNull();
  });

  it("keeps the keyboard on the button that takes the pressed one's place", async () => {
    render(<AIRedTeamClient />);
    const press = (name: string) => {
      const button = screen.getByRole("button", { name });
      act(() => button.focus());
      fireEvent.click(button);
    };
    press("Reopen: prompt injection");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Mark resolved: prompt injection" })).toHaveFocus()
    );
    press("Mark resolved: prompt injection");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Reopen: prompt injection" })).toHaveFocus()
    );
    expect(stored().resolvedAt).toBeTruthy();
  });

  it("keeps what another tab wrote on it since the page last drew", () => {
    render(<AIRedTeamClient />);
    const button = screen.getByRole("button", { name: "Reopen: prompt injection" });
    // One go, as a sync landing right before the press: no render in between.
    act(() => {
      useWorkspaceStore.setState({ redTeamFindings: [{ ...finding, severity: "low" }] });
      button.click();
    });
    expect(stored()).toMatchObject({ severity: "low", mitigation: "Input filter" });
    expect(stored().resolvedAt).toBeUndefined();
  });
});

describe("AI Red-Team: a finding's mitigation", () => {
  const exported = () => h.csv!.rows[0][h.csv!.headers.indexOf("Mitigation")];

  it("shows the one an agent wrote, and takes a correction into the export", () => {
    render(<AIRedTeamClient />);
    const box = screen.getByLabelText("Mitigation: prompt injection");
    expect(box).toHaveValue("Input filter");
    fireEvent.change(box, { target: { value: " فلترة المدخلات " } });
    expect(stored().mitigation).toBe("Input filter");
    fireEvent.blur(box);
    expect(stored()).toEqual({ ...finding, mitigation: "فلترة المدخلات" });
    expect(exported()).toBe("فلترة المدخلات");
    expect(h.log).toHaveBeenCalledWith("finding_updated", { id: "f1", fields: ["mitigation"] });

    fireEvent.change(box, { target: { value: "" } });
    fireEvent.blur(box);
    expect(stored().mitigation).toBeUndefined();
    expect(exported()).toBe("");
  });

  it("keeps the words typed right before Mark resolved, and writes nothing for a box left as it was", () => {
    const { resolvedAt: _resolvedAt, ...open } = finding;
    void _resolvedAt;
    useWorkspaceStore.setState({ redTeamFindings: [open] });
    render(<AIRedTeamClient />);
    const box = screen.getByLabelText("Mitigation: prompt injection");
    fireEvent.focus(box);
    fireEvent.blur(box);
    expect(stored()).toBe(open);
    fireEvent.change(box, { target: { value: "Tool allow-list" } });
    fireEvent.blur(box);
    fireEvent.click(screen.getByRole("button", { name: "Mark resolved: prompt injection" }));
    expect(stored()).toMatchObject({ mitigation: "Tool allow-list" });
    expect(stored().resolvedAt).toBeTruthy();
  });
});
