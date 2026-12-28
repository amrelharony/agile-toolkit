import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * RFC Tracker: an RFC's title, author and description, and its comments,
 * stayed as they were first typed; a comment couldn't be taken back either.
 * Each now has a pencil, and a comment a bin with Undo. A decision already
 * pushed to the Decision Log is a copy and stays as it was pushed.
 */

const h = vi.hoisted(() => ({
  toasts: [] as { label: string; undo?: () => void }[],
  error: vi.fn(),
  log: vi.fn(),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(
    (label: string, opts?: { action?: { onClick: () => void } }) =>
      h.toasts.push({ label, undo: opts?.action?.onClick }),
    { dismiss: vi.fn(), error: h.error, warning: vi.fn(), success: vi.fn() }
  ),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({ useHistoryLogger: () => ({ log: h.log }) }));

import { RfcTrackerClient } from "@/app/(tools)/rfc-tracker/rfc-tracker-client";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

const KEY = "agile-toolkit:rfc-tracker";
interface StoredComment {
  id: string;
  author: string;
  ts: string;
  text: string;
}
interface StoredRfc {
  id: string;
  title: string;
  author: string;
  status: string;
  openedAt: string;
  decidedAt?: string;
  outcome?: string;
  decision?: string;
  description?: string;
  reviewers: string[];
  comments: StoredComment[];
}
const stored = () => (JSON.parse(localStorage.getItem(KEY) ?? "[]") as StoredRfc[])[0];
const comment = (n: number): StoredComment => ({
  id: `c${n}`,
  author: `Reviewer ${n}`,
  ts: `2026-12-0${n}T09:00:00.000Z`,
  text: `Remark ${n}`,
});
const rfc: StoredRfc = {
  id: "r1",
  title: "Adopt SEE",
  author: "Ana",
  status: "in_review",
  openedAt: "2026-12-01",
  reviewers: ["Ben"],
  comments: [comment(1), comment(2), comment(3)],
};
const open = async (over: Partial<StoredRfc> = {}) => {
  localStorage.setItem(KEY, JSON.stringify([{ ...rfc, ...over }]));
  render(<RfcTrackerClient />);
  await screen.findByRole("button", { name: "Edit Adopt SEE" });
};
const press = (name: string) => {
  const button = screen.getByRole("button", { name });
  act(() => button.focus());
  fireEvent.click(button);
};
const edit = (what: string) => {
  press(`Edit ${what}`);
  return within(screen.getByRole("group", { name: `Edit ${what}` }));
};
type Form = ReturnType<typeof edit>;
const type = (form: Form, label: RegExp, value: string) =>
  fireEvent.change(form.getByLabelText(label), { target: { value } });
const save = (form: Form) => fireEvent.click(form.getByRole("button", { name: "Save" }));
/** The same RFC written by another tab. */
const elsewhere = (over: Partial<StoredRfc>) =>
  act(() => {
    const newValue = JSON.stringify([{ ...stored(), ...over }]);
    localStorage.setItem(KEY, newValue);
    window.dispatchEvent(new StorageEvent("storage", { key: KEY, newValue }));
  });

beforeEach(() => {
  h.toasts.length = 0;
  h.log.mockClear();
  h.error.mockClear();
  localStorage.clear();
  useWorkspaceStore.setState({ decisions: [] });
});

describe("RFC Tracker: editing an RFC", () => {
  it("changes the title, author and description, and nothing else", async () => {
    await open();
    const form = edit("Adopt SEE");
    expect(form.getByLabelText(/^Title/)).toHaveFocus();
    type(form, /^Title/, " Adopt SSE ");
    type(form, /^Author/, "Ana Ruiz");
    type(form, /^Description/, "Polling is slow.");
    save(form);
    await waitFor(() =>
      expect(stored()).toEqual({
        ...rfc,
        title: "Adopt SSE",
        author: "Ana Ruiz",
        description: "Polling is slow.",
      })
    );
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Edit Adopt SSE" })).toHaveFocus()
    );
    expect(h.log).toHaveBeenCalledWith("rfc_updated", {
      rfcId: "r1",
      fields: ["title", "author", "description"],
    });
  });

  it("says what is missing, and Escape keeps the old title", async () => {
    await open();
    const form = edit("Adopt SEE");
    type(form, /^Title/, "  ");
    save(form);
    expect(form.getByLabelText(/^Title/)).toHaveAccessibleDescription("Give the RFC a title.");
    fireEvent.keyDown(form.getByLabelText(/^Title/), { key: "Escape" });
    expect(screen.getByRole("button", { name: "Edit Adopt SEE" })).toBeInTheDocument();
    expect(stored()).toEqual(rfc);
  });

  it("follows another tab, and writes only what was changed here", async () => {
    await open();
    const form = edit("Adopt SEE");
    type(form, /^Title/, "Adopt SSE");
    elsewhere({ author: "Ana Ruiz", status: "withdrawn" });
    expect(form.getByLabelText(/^Author/)).toHaveValue("Ana Ruiz");
    save(form);
    await waitFor(() => expect(stored().title).toBe("Adopt SSE"));
    expect(stored()).toMatchObject({ author: "Ana Ruiz", status: "withdrawn" });
    expect(h.log).toHaveBeenLastCalledWith("rfc_updated", { rfcId: "r1", fields: ["title"] });
  });

  it("leaves the decision already in the log as it was pushed, and still knows it", async () => {
    await open({
      status: "decided",
      decidedAt: "2026-12-10",
      outcome: "accepted",
      decision: "Yes",
    });
    press("Push to Decision Log");
    const [pushed] = useWorkspaceStore.getState().decisions;
    expect(pushed).toMatchObject({ title: "Adopt SEE" });
    const form = edit("Adopt SEE");
    type(form, /^Title/, "Adopt SSE");
    save(form);
    await screen.findByRole("button", { name: "Edit Adopt SSE" });
    expect(useWorkspaceStore.getState().decisions).toEqual([pushed]);
    press("Push to Decision Log");
    expect(useWorkspaceStore.getState().decisions).toHaveLength(1);
    expect(h.error).toHaveBeenCalledWith(expect.stringContaining("in the Decision Log already"));
  });
});

describe("RFC Tracker: a comment's words and its bin", () => {
  it("edits the comment in place and keeps when it was written", async () => {
    await open();
    const form = edit("the comment by Reviewer 2");
    expect(form.getByLabelText(/^Comment/)).toHaveFocus();
    type(form, /^Comment/, " ");
    save(form);
    expect(form.getByLabelText(/^Comment/)).toHaveAccessibleDescription("Write the comment.");
    type(form, /^Comment/, "Remark two, clearer");
    type(form, /^Name/, "Rana");
    save(form);
    await waitFor(() =>
      expect(stored().comments).toEqual([
        comment(1),
        { ...comment(2), author: "Rana", text: "Remark two, clearer" },
        comment(3),
      ])
    );
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Edit the comment by Rana" })).toHaveFocus()
    );
  });

  it("removes a comment with Undo, at its place, and keeps one added since", async () => {
    await open();
    press("Remove the comment by Reviewer 2");
    await waitFor(() => expect(stored().comments.map((c) => c.id)).toEqual(["c1", "c3"]));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Remove the comment by Reviewer 3" })).toHaveFocus()
    );
    elsewhere({ comments: [comment(1), comment(3), comment(4)] });
    expect(h.toasts[0].label).toBe("Removed a comment by Reviewer 2");
    act(() => h.toasts[0].undo!());
    await waitFor(() =>
      expect(stored().comments.map((c) => c.id)).toEqual(["c1", "c2", "c3", "c4"])
    );
  });

  it("says so when the RFC went too before Undo was pressed", async () => {
    await open();
    press("Remove the comment by Reviewer 2");
    await waitFor(() => expect(stored().comments).toHaveLength(2));
    press("Remove Adopt SEE");
    await waitFor(() => expect(stored()).toBeUndefined());
    act(() => h.toasts[0].undo!());
    expect(h.toasts[2].label).toBe("Not undone: the RFC was removed since.");
    expect(stored()).toBeUndefined();
  });

  it("the last comment's bin hands the focus to the comment box", async () => {
    await open({ comments: [comment(1)] });
    press("Remove the comment by Reviewer 1");
    await waitFor(() => expect(screen.getByLabelText("Comment author")).toHaveFocus());
    expect(stored().comments).toEqual([]);
  });
});
