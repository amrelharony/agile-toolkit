import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * RFC Tracker: a blank title, author, name or comment is said on its field
 * instead of nothing happening; and an RFC counts as decided only while it
 * is, with a second decision dated its own day.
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
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

const KEY = "agile-toolkit:rfc-tracker";
interface StoredRfc {
  id: string;
  title: string;
  author: string;
  status: string;
  openedAt: string;
  decidedAt?: string;
  firstDecidedAt?: string;
  outcome?: "accepted" | "rejected";
  description?: string;
  reviewers: string[];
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

beforeAll(() => {
  // Radix Select calls these; jsdom doesn't implement them.
  Element.prototype.scrollIntoView = () => {};
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => {};
});
beforeEach(() => {
  localStorage.clear();
  useWorkspaceStore.setState({ decisions: [] });
});
afterEach(() => vi.useRealTimers());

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

  it("Add reviewer asks for the name, then adds it", async () => {
    seed({});
    render(<RfcTrackerClient />);
    await screen.findByText("Adopt SSE");
    fireEvent.click(screen.getByRole("button", { name: "Add reviewer" }));
    expect(stored()[0].reviewers).toEqual(["Ben"]);
    expect(screen.getByText("Add the reviewer's name.")).toBeInTheDocument();
    expect(screen.getByLabelText("Reviewer name")).toHaveFocus();

    type("Reviewer name", " Cara ");
    expect(screen.queryByText("Add the reviewer's name.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add reviewer" }));
    await waitFor(() => expect(stored()[0].reviewers).toEqual(["Ben", "Cara"]));
    expect(screen.getByLabelText("Reviewer name")).toHaveValue("");
    expect(screen.queryByText("Add the reviewer's name.")).toBeNull();
  });
});

describe("decided means decided now", () => {
  const setStatus = (status: string) => {
    const trigger = screen.getByRole("combobox", { name: "Status for Adopt SSE" });
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "mouse" });
    fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: status }));
  };
  const tile = (label: string) => screen.getByText(label).closest("div")!.parentElement!;
  const on = (day: string) => vi.setSystemTime(new Date(`${day}T10:00:00`));

  it("an RFC opened again isn't counted, and its next decision has its own day", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    on("2026-12-10");
    seed({});
    const { unmount } = render(<RfcTrackerClient />);
    await screen.findByText("Adopt SSE");
    setStatus("Decided");
    expect(tile("Decided this month")).toHaveTextContent("1");
    expect(tile("Avg time-to-decide")).toHaveTextContent("9.0d");
    expect(screen.getByText(/ · decided 2026-12-10$/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Yes, we'll do it" }));
    expect(stored()[0].outcome).toBe("accepted");

    setStatus("In review");
    expect(tile("Decided this month")).toHaveTextContent("0");
    expect(tile("Avg time-to-decide")).toHaveTextContent("—");
    expect(screen.getByText(/ · was decided 2026-12-10$/)).toBeInTheDocument();
    unmount();

    on("2027-01-20");
    render(<RfcTrackerClient />);
    await screen.findByText("Adopt SSE");
    setStatus("Decided");
    expect(stored()[0]).toMatchObject({ decidedAt: "2027-01-20", firstDecidedAt: "2026-12-10" });
    expect(tile("Decided this month")).toHaveTextContent("1");
    expect(tile("Avg time-to-decide")).toHaveTextContent("50.0d");
    expect(screen.getByText(/ · decided 2027-01-20 \(first on 2026-12-10\)$/)).toBeInTheDocument();
    // The first answer was for the first decision: this one is asked anew.
    expect(stored()[0].outcome).toBeUndefined();
    fireEvent.click(screen.getByRole("radio", { name: "No, we won't" }));
    fireEvent.click(screen.getByRole("button", { name: "Push to Decision Log" }));
    expect(useWorkspaceStore.getState().decisions[0]).toMatchObject({
      status: "rejected",
      decidedAt: "2027-01-20",
    });
  });

  it("the day can be set back after a slip, within reason", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    on("2027-01-20");
    seed({ status: "decided", decidedAt: "2026-12-10" });
    render(<RfcTrackerClient />);
    await screen.findByText("Adopt SSE");
    setStatus("In review");
    setStatus("Decided");
    const day = screen.getByLabelText("Decided on, Adopt SSE");
    expect(day).toHaveValue("2027-01-20");
    const pick = (value: string) => {
      fireEvent.change(day, { target: { value } });
      fireEvent.blur(day);
    };
    pick("2026-11-30");
    expect(screen.getByText("Pick a day on or after the day it was opened.")).toBeInTheDocument();
    expect(stored()[0].decidedAt).toBe("2027-01-20");
    pick("2026-12-10");
    await waitFor(() => expect(stored()[0].decidedAt).toBe("2026-12-10"));
    expect(screen.getByText(/ · decided 2026-12-10$/)).toBeInTheDocument();
  });
});

describe("an address or a link with no space to wrap at, on a phone", () => {
  it("breaks where the page shows it, rather than widen the page", async () => {
    const mail = "abdelrahman.mohamed.elsayed@engineering.example.com";
    const description = "https://example.com/designs/payments/gateway/2026/second-draft";
    seed({ author: mail, reviewers: [mail], description });
    render(<RfcTrackerClient />);
    await screen.findByText("Adopt SSE");
    expect(screen.getByText(mail)).toHaveClass("min-w-0", "[overflow-wrap:anywhere]");
    expect(screen.getByText(mail).parentElement).toHaveClass("max-w-full");
    expect(screen.getByText(/^by abdelrahman/)).toHaveClass("break-words");
    expect(screen.getByText(description)).toHaveClass("break-words");
  });
});

describe("removing a reviewer or an RFC", () => {
  const press = (name: string) => {
    const button = screen.getByRole("button", { name });
    act(() => button.focus());
    fireEvent.click(button);
  };
  const focused = (name: string) =>
    waitFor(() => expect(screen.getByRole("button", { name })).toHaveFocus());
  const undo = () => {
    const [label, options] = toastSpy.mock.calls.at(-1)!;
    act(() => options.action.onClick());
    return label;
  };

  it("a reviewer has Undo, at the old place, and hands the focus on", async () => {
    seed({ reviewers: ["Ben", "Cara", "Dan"] });
    render(<RfcTrackerClient />);
    await screen.findByText("Adopt SSE");
    press("Remove Cara");
    await waitFor(() => expect(stored()[0].reviewers).toEqual(["Ben", "Dan"]));
    await focused("Remove Dan");
    type("Reviewer name", "Eve");
    fireEvent.click(screen.getByRole("button", { name: "Add reviewer" }));
    expect(undo()).toBe("Removed Cara from the reviewers");
    await waitFor(() => expect(stored()[0].reviewers).toEqual(["Ben", "Cara", "Dan", "Eve"]));
    for (const name of ["Ben", "Cara", "Dan", "Eve"]) press(`Remove ${name}`);
    await waitFor(() => expect(screen.getByLabelText("Reviewer name")).toHaveFocus());
  });

  it("an RFC hands the focus to the next, then to the title box", async () => {
    seed({}, { id: "r2", title: "Drop IE" });
    render(<RfcTrackerClient />);
    await screen.findByText("Adopt SSE");
    press("Remove Adopt SSE");
    await focused("Remove Drop IE");
    press("Remove Drop IE");
    await waitFor(() => expect(screen.getByLabelText("RFC title")).toHaveFocus());
  });

  it("a reviewer who is there already is said, not dropped", async () => {
    seed({});
    render(<RfcTrackerClient />);
    await screen.findByText("Adopt SSE");
    type("Reviewer name", "ben");
    fireEvent.click(screen.getByRole("button", { name: "Add reviewer" }));
    expect(screen.getByText("Ben is a reviewer already.")).toBeInTheDocument();
    expect(screen.getByLabelText("Reviewer name")).toHaveValue("ben");
    expect(stored()[0].reviewers).toEqual(["Ben"]);
  });
});
