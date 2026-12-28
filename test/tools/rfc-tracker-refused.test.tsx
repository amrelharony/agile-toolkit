import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * DC-20: "Decided" was the only end an RFC had besides Withdrawn, and the
 * push wrote "accepted" whatever was decided, so "No: not worth the cost"
 * read as agreed and in force in the Decision Log. An RFC now says whether
 * it was a yes or a no, and one decided before that is asked.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), {
    dismiss: vi.fn(),
    error: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
  })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { RfcTrackerClient } from "@/app/(tools)/rfc-tracker/rfc-tracker-client";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

const KEY = "agile-toolkit:rfc-tracker";
const RUST = {
  id: "r1",
  title: "Rewrite billing in Rust",
  author: "Ana",
  status: "decided",
  openedAt: "2026-12-01",
  decidedAt: "2026-12-05",
  decision: "No: not worth the cost.",
  reviewers: ["Ben"],
  comments: [],
};
const stored = () =>
  (JSON.parse(localStorage.getItem(KEY) ?? "[]") as { outcome?: string; status: string }[])[0];
const logged = () => useWorkspaceStore.getState().decisions;
const push = () => fireEvent.click(screen.getByRole("button", { name: "Push to Decision Log" }));
const answer = (name: string) =>
  fireEvent.click(
    within(screen.getByRole("radiogroup", { name: /yes or a no/ })).getByRole("radio", { name })
  );

async function open(rfc: object = RUST) {
  localStorage.setItem(KEY, JSON.stringify([rfc]));
  render(<RfcTrackerClient />);
  await screen.findByText("Rewrite billing in Rust");
}

beforeEach(() => {
  localStorage.clear();
  useWorkspaceStore.setState({ decisions: [], daciDecisions: [], rapidDecisions: [] });
  for (const f of [toastSpy.error, toastSpy.success, toastSpy.warning]) f.mockClear();
});

describe("RFC Tracker: an RFC that was turned down (DC-20)", () => {
  it("asks an RFC decided before whether it was a yes or a no, and pushes nothing until then", async () => {
    await open();
    push();
    expect(logged()).toEqual([]);
    expect(screen.getByRole("alert").textContent).toBe(
      "Say whether it was a yes or a no, then push it."
    );
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: "Yes, we'll do it" }));

    answer("No, we won't");
    await waitFor(() => expect(stored().outcome).toBe("rejected"));
    expect(screen.queryByRole("alert")).toBeNull();
    push();
    expect(logged()).toHaveLength(1);
    expect(logged()[0]).toMatchObject({
      title: "Rewrite billing in Rust",
      status: "rejected",
      decision: "No: not worth the cost.",
      decidedAt: "2026-12-05",
    });
    expect(toastSpy.success).toHaveBeenCalledWith(
      "Pushed to the Decision Log as ADR-0001, turned down"
    );
    expect(screen.getByText(/turned down 2026-12-05/)).toBeTruthy();
  });

  it("pushes a yes as accepted, as before", async () => {
    await open({ ...RUST, decision: "We'll do it." });
    answer("Yes, we'll do it");
    push();
    expect(logged()[0]).toMatchObject({ status: "accepted", decision: "We'll do it." });
    expect(toastSpy.success).toHaveBeenCalledWith("Pushed to the Decision Log as ADR-0001");
  });

  it("says so when the log still has a refused RFC as accepted", async () => {
    useWorkspaceStore.setState({
      decisions: [
        {
          id: "d1",
          title: "Rewrite billing in Rust",
          decision: "No: not worth the cost.",
          status: "accepted",
          date: "2026-12-01",
          decidedAt: "2026-12-05",
          template: "adr",
          number: 1,
          sourceRef: { tool: "rfc-tracker", id: "r1" },
        },
      ],
    });
    await open({ ...RUST, outcome: "rejected" });
    push();
    expect(toastSpy.error).toHaveBeenCalledWith(
      "This RFC is in the Decision Log already, as ADR-0001, but as accepted. Reopen it there and turn it down."
    );
    expect(logged()[0].status).toBe("accepted");
  });

  it("says so the other way round too: a yes whose record was turned down", async () => {
    await open({ ...RUST, outcome: "rejected" });
    push();
    expect(logged()[0].status).toBe("rejected");
    answer("Yes, we'll do it");
    await waitFor(() => expect(stored().outcome).toBe("accepted"));
    push();
    expect(toastSpy.error).toHaveBeenCalledWith(
      "This RFC is in the Decision Log already, as ADR-0001, but as turned down. Reopen it there and record the decision."
    );
    expect(logged()).toHaveLength(1);
  });
});
