import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * RFC Tracker: a blank title, author, name or comment is said on its field
 * instead of nothing happening.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), warning: vi.fn(), success: vi.fn() })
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

const KEY = "agile-toolkit:rfc-tracker";
interface StoredRfc {
  id: string;
  title: string;
  author: string;
  status: string;
  openedAt: string;
  comments: { author: string; text: string }[];
}
const stored = () => JSON.parse(localStorage.getItem(KEY) ?? "[]") as StoredRfc[];
const seed = (...rfcs: Partial<StoredRfc>[]) =>
  localStorage.setItem(
    KEY,
    JSON.stringify(
      rfcs.map((r) => ({
        id: "r1",
        title: "Adopt SSE",
        author: "Ana",
        status: "in_review",
        openedAt: "2026-12-01",
        reviewers: ["Ben"],
        comments: [],
        ...r,
      }))
    )
  );
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  localStorage.clear();
});

describe("a blank field is said, not ignored", () => {
  it("New RFC names what is missing, goes there, and keeps what was typed", async () => {
    render(<RfcTrackerClient />);
    await waitFor(() => expect(screen.getByLabelText("RFC title")).toBeEnabled());
    type("RFC title", "Adopt SSE");
    fireEvent.click(screen.getByRole("button", { name: "New RFC" }));
    expect(stored()).toEqual([]);
    expect(screen.getByText("Say who wrote it.")).toBeInTheDocument();
    expect(screen.queryByText("Give the RFC a title.")).toBeNull();
    const author = screen.getByLabelText("RFC author");
    expect(author).toHaveFocus();
    expect(author).toHaveAttribute("aria-invalid", "true");

    type("RFC author", "Ana");
    expect(screen.queryByText("Say who wrote it.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "New RFC" }));
    await waitFor(() => expect(stored()).toHaveLength(1));
    expect(stored()[0]).toMatchObject({ title: "Adopt SSE", author: "Ana", status: "draft" });
    expect(screen.getByLabelText("RFC title")).toHaveValue("");
    expect(screen.queryByText("Give the RFC a title.")).toBeNull();
  });

  it("a comment asks for the name, then posts", async () => {
    seed({});
    render(<RfcTrackerClient />);
    await screen.findByText("Adopt SSE");
    type("Comment text", "Fine by me");
    fireEvent.click(screen.getByRole("button", { name: "Post comment" }));
    expect(stored()[0].comments).toEqual([]);
    expect(screen.getByText("Add your name.")).toBeInTheDocument();
    expect(screen.getByLabelText("Comment author")).toHaveFocus();
    expect(screen.getByLabelText("Comment text")).toHaveValue("Fine by me");

    type("Comment author", "Ben");
    fireEvent.click(screen.getByRole("button", { name: "Post comment" }));
    await waitFor(() => expect(stored()[0].comments).toHaveLength(1));
    expect(stored()[0].comments[0]).toMatchObject({ author: "Ben", text: "Fine by me" });
    expect(screen.getByLabelText("Comment text")).toHaveValue("");
  });
});
