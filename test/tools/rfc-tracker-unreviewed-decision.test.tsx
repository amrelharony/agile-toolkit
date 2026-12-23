import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * Audit V3 T082: a draft RFC with no reviewers and no comments could go
 * straight to Decided, and count toward Decided this month and the time to
 * decide, with nothing said. It still can (a small call may need no
 * review), but the page now warns that nobody else has weighed in.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), warning: vi.fn() })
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

import {
  RfcTrackerClient,
  unreviewedDecisionWarning,
} from "@/app/(tools)/rfc-tracker/rfc-tracker-client";

const KEY = "agile-toolkit:rfc-tracker";
const rfc = (id: string, title: string, extra: Record<string, unknown> = {}) => ({
  id,
  title,
  author: "Ana",
  status: "draft",
  openedAt: "2026-12-01",
  reviewers: [],
  comments: [],
  ...extra,
});
const stored = () =>
  JSON.parse(localStorage.getItem(KEY) ?? "[]") as { id: string; status: string }[];

function decide(title: string) {
  const trigger = screen.getByRole("combobox", { name: `Status for ${title}` });
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "mouse" });
  fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: "Decided" }));
}

beforeAll(() => {
  // Radix Select calls these; jsdom doesn't implement them.
  Element.prototype.scrollIntoView = () => {};
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => {};
});
beforeEach(() => {
  toastSpy.warning.mockClear();
});

describe("RFC Tracker: deciding an RFC nobody reviewed (T082)", () => {
  it("words the warning only for an RFC with no reviewers and no comments", () => {
    expect(unreviewedDecisionWarning(rfc("r1", "Adopt SSE"))).toBe(
      "“Adopt SSE” is decided with no reviewers and no comments, so nobody else has weighed in. Write the decision and why below."
    );
    expect(unreviewedDecisionWarning(rfc("r1", "Adopt SSE", { reviewers: ["Ben"] }))).toBeNull();
    const comment = { id: "c1", author: "Ben", ts: "2026-12-02T10:00:00.000Z", text: "Fine by me" };
    expect(unreviewedDecisionWarning(rfc("r1", "Adopt SSE", { comments: [comment] }))).toBeNull();
  });

  it("asks for the decision only when none is written yet", () => {
    expect(unreviewedDecisionWarning(rfc("r1", "Adopt SSE", { decision: "Use SSE." }))).toBe(
      "“Adopt SSE” is decided with no reviewers and no comments, so nobody else has weighed in."
    );
    expect(unreviewedDecisionWarning(rfc("r1", "Adopt SSE", { decision: "  " }))).toMatch(
      /Write the decision and why below\.$/
    );
  });

  it("warns on the page, and still decides it", async () => {
    localStorage.setItem(
      KEY,
      JSON.stringify([rfc("r1", "Adopt SSE"), rfc("r2", "Drop IE", { reviewers: ["Ben"] })])
    );
    render(<RfcTrackerClient />);
    await screen.findByText("Adopt SSE");
    decide("Adopt SSE");
    await waitFor(() => expect(stored().find((r) => r.id === "r1")?.status).toBe("decided"));
    expect(toastSpy.warning).toHaveBeenCalledTimes(1);
    expect(toastSpy.warning).toHaveBeenCalledWith(
      "“Adopt SSE” is decided with no reviewers and no comments, so nobody else has weighed in. Write the decision and why below."
    );

    decide("Drop IE");
    await waitFor(() => expect(stored().find((r) => r.id === "r2")?.status).toBe("decided"));
    expect(toastSpy.warning).toHaveBeenCalledTimes(1);
  });

  it("leaves out the ask on the page when the decision is already written", async () => {
    localStorage.setItem(KEY, JSON.stringify([rfc("r3", "Pin Node 22", { decision: "Pin it." })]));
    render(<RfcTrackerClient />);
    await screen.findByText("Pin Node 22");
    decide("Pin Node 22");
    await waitFor(() => expect(stored().find((r) => r.id === "r3")?.status).toBe("decided"));
    expect(toastSpy.warning).toHaveBeenCalledWith(
      "“Pin Node 22” is decided with no reviewers and no comments, so nobody else has weighed in."
    );
  });
});
