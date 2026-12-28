import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { A11yIssue } from "@/lib/stores/workspace-types";
import { todayIso } from "@/lib/sprints/series";
import "@/lib/actions/tools/a11y-tracker";

/**
 * Accessibility Audit Tracker: three open issues typed by the names a scan
 * gives them used to read "No open issue at Level A or AA". The page now
 * says their level isn't known, until Edit gives them a criterion.
 */

vi.mock("@/lib/utils/toast", () => ({ toast: Object.assign(vi.fn(), { dismiss: vi.fn() }) }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: vi.fn() }),
}));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import { A11yTrackerClient } from "@/app/(tools)/a11y-tracker/a11y-tracker-client";

const issue = (component: string, wcagCriterion: string): A11yIssue => ({
  id: component,
  component,
  wcagCriterion,
  severity: "critical",
  status: "open",
  openedAt: todayIso(),
});
const missed = () => screen.getByText("A and AA criteria missed").parentElement!.parentElement!;

beforeEach(() => {
  useWorkspaceStore.setState({
    a11yTrackers: [
      {
        id: "a11yTracker:current",
        issues: [issue("Search", "label"), issue("Banner", "image-alt")],
      },
    ],
  });
});

describe("issues with no criterion", () => {
  it("aren't called no open issue at A or AA, and clear once Edit names one", () => {
    render(<A11yTrackerClient />);
    expect(screen.getByTestId("a11y-verdict")).toHaveTextContent(
      /^2 open issues name no WCAG 2\.2 criterion, so their level isn't known\./
    );
    expect(missed()).toHaveTextContent("—2 open with no criterion");
    expect(screen.getByText("WCAG label (level not known)")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Edit Banner, WCAG image-alt" }));
    // The add form's field comes first, then the row's.
    const field = screen.getAllByLabelText("WCAG criterion")[1];
    fireEvent.change(field, { target: { value: "Non-text Content" } });
    expect(field).toHaveAccessibleDescription("Non-text Content, Level A");
    fireEvent.click(screen.getByRole("button", { name: /^Save/ }));

    expect(screen.getByTestId("a11y-verdict")).toHaveTextContent(
      /^Not at WCAG 2\.2 Level AA: 1 criterion has an open issue \(1 at A, 0 at AA\)\./
    );
    expect(missed()).toHaveTextContent("11.1.1; 1 open with no criterion");
  });

  it("are counted for agents", async () => {
    const r = await registry
      .get("tool.a11y_tracker.list_state")!
      .handler({}, { userId: "u", source: "agent", squadProfileIds: [] });
    expect(r).toMatchObject({ failingCriteria: { A: [], AA: [], AAA: [] }, noLevel: 2 });
  });
});
