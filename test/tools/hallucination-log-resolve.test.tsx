import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Hallucination } from "@/lib/stores/workspace-types";

/**
 * T089: "Mark resolved" closed an incident in one click, stamping only
 * resolvedAt: no fix, retest or accepted-limitation reason, nothing on the
 * card or in the CSV, and no way back. The check icon now opens a dialog
 * that writes fixApplied (what the agent's mark_resolved already
 * requires), the card and CSV show it, and Reopen brings the incident back
 * with its earlier note kept.
 */

const h = vi.hoisted(() => ({
  logs: [] as { action: string; payload: unknown }[],
  csv: null as null | { headers: string[]; rows: unknown[][] },
}));

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: () => null,
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: (props: { csvData: { headers: string[]; rows: unknown[][] } }) => {
    h.csv = props.csvData;
    return null;
  },
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({
    log: (action: string, payload: unknown) => h.logs.push({ action, payload }),
  }),
}));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/lib/llm/use-active-llm", () => ({
  useActiveLlm: () => ({ isReady: false, openSettings: vi.fn() }),
}));
vi.mock("@/lib/auth/use-is-owner", () => ({ useIsOwner: () => false }));

import { HallucinationLogClient } from "@/app/(tools)/hallucination-log/hallucination-log-client";
import {
  composeFixApplied,
  resolutionBody,
  splitFixApplied,
} from "@/app/(tools)/hallucination-log/resolve-dialog";

const incident = (patch: Partial<Hallucination> = {}): Hallucination => ({
  id: "h1",
  feature: "Refund answers",
  input: "What is the refund window?",
  actual: "90 days",
  expected: "30 days",
  severity: "high",
  rootCause: "rag-miss",
  loggedAt: "2026-12-01T09:00:00.000Z",
  ...patch,
});

const stored = () => (useWorkspaceStore.getState().hallucinations ?? []).find((x) => x.id === "h1");

beforeEach(() => {
  h.logs = [];
  h.csv = null;
  useWorkspaceStore.setState({ hallucinations: [incident()] });
});

function openResolve() {
  fireEvent.click(screen.getByRole("button", { name: "Mark resolved: Refund answers" }));
  return screen.getByRole("dialog");
}

describe("Hallucination Log: resolving takes a note (T089)", () => {
  it("asks what fixed it, and doesn't close the incident without an answer", () => {
    render(<HallucinationLogClient />);
    const dialog = openResolve();
    fireEvent.click(within(dialog).getByRole("button", { name: "Mark resolved" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Say what fixed it.");
    expect(stored()?.resolvedAt).toBeUndefined();
    expect(stored()?.fixApplied).toBeUndefined();
  });

  it("writes the fix and its retest reference to fixApplied, and shows it on the card and in the CSV", () => {
    render(<HallucinationLogClient />);
    const dialog = openResolve();
    fireEvent.change(within(dialog).getByLabelText(/^What fixed it/), {
      target: { value: "Re-indexed the refund policy page" },
    });
    fireEvent.change(within(dialog).getByLabelText("Retest reference (optional)"), {
      target: { value: "eval run 42" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Mark resolved" }));

    expect(stored()).toMatchObject({
      fixApplied: "Re-indexed the refund policy page (retest: eval run 42)",
      resolvedAt: expect.any(String),
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText(/^Resolved .*:$/)).toBeInTheDocument();
    expect(
      screen.getByText("Re-indexed the refund policy page (retest: eval run 42)", { exact: false })
    ).toBeInTheDocument();
    const col = h.csv!.headers.indexOf("Fix applied");
    expect(col).toBeGreaterThan(-1);
    expect(h.csv!.rows[0][col]).toBe("Re-indexed the refund policy page (retest: eval run 42)");
    expect(h.logs.map((l) => l.action)).toContain("hallucination_resolved");
  });

  it("records an accepted limitation with its reason", () => {
    render(<HallucinationLogClient />);
    const dialog = openResolve();
    fireEvent.click(within(dialog).getByRole("radio", { name: "Accepted limitation" }));
    expect(within(dialog).queryByLabelText("Retest reference (optional)")).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Mark resolved" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "Say why it's accepted as a limitation."
    );
    fireEvent.change(within(dialog).getByLabelText(/^Why it's accepted/), {
      target: { value: "Legacy plans have no policy page; support answers these" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Mark resolved" }));
    expect(stored()?.fixApplied).toBe(
      "Accepted limitation: Legacy plans have no policy page; support answers these"
    );
    expect(stored()?.resolvedAt).toEqual(expect.any(String));
  });

  it("Reopen brings a resolved incident back and keeps its earlier resolution", () => {
    useWorkspaceStore.setState({
      hallucinations: [
        incident({
          fixApplied: "Accepted limitation: Legacy plans only",
          resolvedAt: "2026-12-05T10:00:00.000Z",
        }),
      ],
    });
    render(<HallucinationLogClient />);
    fireEvent.click(screen.getByRole("button", { name: "Reopen: Refund answers" }));

    expect(stored()?.resolvedAt).toBeUndefined();
    expect(stored()?.fixApplied).toBe("Accepted limitation: Legacy plans only");
    expect(screen.getByText("Earlier resolution:")).toBeInTheDocument();
    expect(h.logs.map((l) => l.action)).toContain("hallucination_reopened");

    // Resolving again starts from the earlier note.
    const dialog = openResolve();
    expect(within(dialog).getByRole("radio", { name: "Accepted limitation" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    expect(within(dialog).getByLabelText(/^Why it's accepted/)).toHaveValue("Legacy plans only");
  });

  it("Reopen hands keyboard focus to the check icon that replaces it", async () => {
    // Its own id: a dialog left open by an earlier test hands focus back
    // to h1's button after cleanup, which would pass this by accident.
    useWorkspaceStore.setState({
      hallucinations: [
        incident({
          id: "h2",
          feature: "Plan limits",
          fixApplied: "Re-indexed",
          resolvedAt: "2026-12-05T10:00:00.000Z",
        }),
      ],
    });
    render(<HallucinationLogClient />);
    const reopen = screen.getByRole("button", { name: "Reopen: Plan limits" });
    reopen.focus();
    fireEvent.click(reopen);

    const check = screen.getByRole("button", { name: "Mark resolved: Plan limits" });
    await waitFor(() => expect(check).toHaveFocus());
  });

  it("resolving again after Reopen rewrites the retest reference instead of adding another", () => {
    useWorkspaceStore.setState({
      hallucinations: [
        incident({
          fixApplied: "Re-indexed (retest: eval 42)",
          resolvedAt: "2026-12-05T10:00:00.000Z",
        }),
      ],
    });
    render(<HallucinationLogClient />);
    fireEvent.click(screen.getByRole("button", { name: "Reopen: Refund answers" }));

    const dialog = openResolve();
    expect(within(dialog).getByLabelText(/^What fixed it/)).toHaveValue("Re-indexed");
    const retest = within(dialog).getByLabelText("Retest reference (optional)");
    expect(retest).toHaveValue("eval 42");
    fireEvent.change(retest, { target: { value: "eval 43" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Mark resolved" }));
    expect(stored()?.fixApplied).toBe("Re-indexed (retest: eval 43)");
  });

  it("stores a typed 'accepted limitation' lead-in once, and wants a reason after it", () => {
    render(<HallucinationLogClient />);
    const dialog = openResolve();
    fireEvent.click(within(dialog).getByRole("radio", { name: "Accepted limitation" }));
    const why = within(dialog).getByLabelText(/^Why it's accepted/);
    fireEvent.change(why, { target: { value: "Accepted limitation:" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Mark resolved" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "Say why it's accepted as a limitation."
    );
    expect(stored()?.resolvedAt).toBeUndefined();

    fireEvent.change(why, { target: { value: "accepted limitation - legacy plans only" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Mark resolved" }));
    expect(stored()?.fixApplied).toBe("Accepted limitation: legacy plans only");
  });

  it("says when an incident resolved before this change has no fix recorded", () => {
    useWorkspaceStore.setState({
      hallucinations: [incident({ resolvedAt: "2026-12-05T10:00:00.000Z" })],
    });
    render(<HallucinationLogClient />);
    expect(screen.getByText(/^Resolved .*, no fix recorded\.$/)).toBeInTheDocument();
  });
});

describe("composeFixApplied / splitFixApplied", () => {
  it("marks an accepted limitation once and puts the retest reference last", () => {
    expect(composeFixApplied("fixed", " New prompt ", " run 7 ")).toBe(
      "New prompt (retest: run 7)"
    );
    expect(composeFixApplied("fixed", "New prompt", "  ")).toBe("New prompt");
    expect(composeFixApplied("accepted", "Out of scope")).toBe("Accepted limitation: Out of scope");
    expect(composeFixApplied("accepted", "Accepted limitation: Out of scope")).toBe(
      "Accepted limitation: Out of scope"
    );
  });

  it("splits a stored note back so saving it unchanged writes the same text", () => {
    for (const stored of [
      "Accepted limitation: Out of scope",
      "New prompt (retest: run 7)",
      "New prompt (retest: eval (run 7))",
      "Accepted limitation: Out of scope (retest: run 7)",
    ]) {
      const { kind, note, retest } = splitFixApplied(stored);
      expect(composeFixApplied(kind, note, retest)).toBe(stored);
    }
    expect(splitFixApplied(undefined)).toEqual({ kind: "fixed", note: "", retest: "" });
  });

  it("peels the retest reference off a fix, so a new one replaces it", () => {
    expect(splitFixApplied("Re-indexed (retest: eval 42)")).toEqual({
      kind: "fixed",
      note: "Re-indexed",
      retest: "eval 42",
    });
    expect(splitFixApplied("New prompt (retest: eval (run 7))").retest).toBe("eval (run 7)");
    const { kind, note } = splitFixApplied("Re-indexed (retest: eval 42)");
    expect(composeFixApplied(kind, note, "eval 43")).toBe("Re-indexed (retest: eval 43)");
  });

  it("reads an accepted limitation the same way it writes one, however the lead-in was typed", () => {
    for (const typed of [
      "accepted limitation: legacy",
      "Accepted limitation - legacy",
      "ACCEPTED LIMITATION:legacy",
      "Accepted limitation \u2014 legacy",
    ]) {
      expect(composeFixApplied("accepted", typed)).toBe("Accepted limitation: legacy");
      // Stored that way (by the agent's mark_resolved, say), it still reads back as accepted.
      expect(splitFixApplied(typed)).toEqual({ kind: "accepted", note: "legacy", retest: "" });
    }
    // "limitations" is a word in the note, not the lead-in.
    expect(composeFixApplied("accepted", "Accepted limitations are documented")).toBe(
      "Accepted limitation: Accepted limitations are documented"
    );
    expect(resolutionBody("accepted", " Accepted limitation: ")).toBe("");
  });
});
