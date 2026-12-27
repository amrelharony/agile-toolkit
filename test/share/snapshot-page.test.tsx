import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/sonification/emit", () => ({ emitUiEvent: () => {} }));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(
    vi.fn(() => "t"),
    { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() }
  ),
}));

import { SnapshotClient } from "@/app/s/snapshot-client";
import { buildSnapshotUrl } from "@/components/share/share-link-button";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { STORY_MAP_ID, type StoryMap } from "@/lib/stores/workspace-types";
import { toast } from "@/lib/utils/toast";
import { dismissUndoToasts } from "@/lib/utils/undoable";

async function openLink(url: string) {
  window.location.hash = new URL(url).hash;
  await act(async () => {
    render(<SnapshotClient />);
  });
}

beforeEach(() => {
  push.mockReset();
  vi.mocked(toast).mockClear();
  vi.mocked(toast.dismiss).mockClear();
  useWorkspaceStore.setState({ prioritizations: [], storyMaps: [] });
});
afterEach(() => {
  window.location.hash = "";
});

describe("snapshot links end to end", () => {
  it("shares a tool's Markdown and state, opens read-only, and copies into this browser", async () => {
    const { url, withState } = await buildSnapshotUrl(
      "https://agile.example",
      "wsjf",
      "Q4 features",
      {
        markdown:
          "# WSJF — 19 Oct 2026\n\n| # | Feature | WSJF |\n|---|---|---|\n| 1 | Apple Pay | 12.00 |\n",
        state: [{ id: "r1", framework: "wsjf", title: "Apple Pay", fields: { bv: 8 } }],
      }
    );
    expect(withState).toBe(true);
    expect(url).toMatch(/^https:\/\/agile\.example\/s#s1\./);

    await openLink(url);
    expect(await screen.findByText(/Read-only snapshot from WSJF/)).toBeInTheDocument();
    expect(screen.getByRole("table")).toHaveTextContent("Apple Pay");

    fireEvent.click(screen.getByRole("button", { name: "Copy into my browser" }));
    expect(useWorkspaceStore.getState().prioritizations![0].title).toBe("Apple Pay");
    expect(push).toHaveBeenCalledWith("/wsjf");
  });

  it("is headed by its title, or by the tool's name when the title is only a file name", async () => {
    const raci = await buildSnapshotUrl("https://agile.example", "raci", "raci-matrix", {
      markdown: "Who does what",
    });
    await openLink(raci.url);
    expect(
      await screen.findByRole("heading", { level: 1, name: /^Shared RACI/ })
    ).toBeInTheDocument();
    expect(screen.queryByText("raci-matrix")).not.toBeInTheDocument();
    cleanup();

    const named = await buildSnapshotUrl("https://agile.example", "raci", "Checkout launch", {
      markdown: "Who does what",
    });
    await openLink(named.url);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Checkout launch" })
    ).toBeInTheDocument();
  });

  it("keeps the Undo for a replaced story map on the page the copy opens", async () => {
    const storyMap = (title: string): StoryMap => ({
      id: STORY_MAP_ID,
      steps: [{ id: "s1", name: "Browse" }],
      slices: [
        {
          id: "r1",
          name: "MVP",
          cards: { s1: [{ id: "c1", title, description: "", color: "blue" }] },
        },
      ],
    });
    const { url } = await buildSnapshotUrl("https://agile.example", "story-mapper", undefined, {
      markdown: "# Story map",
      state: storyMap("Their story"),
    });
    const mine = storyMap("My own story");
    useWorkspaceStore.setState({ storyMaps: [mine] });
    await openLink(url);
    fireEvent.click(await screen.findByRole("button", { name: "Copy into my browser" }));
    fireEvent.click(await screen.findByRole("button", { name: "Replace" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/story-mapper"));
    const card = () => useWorkspaceStore.getState().storyMaps![0].slices[0].cards.s1[0].title;
    expect(card()).toBe("Their story");

    // The app shell calls this when the tool's page opens.
    dismissUndoToasts();
    expect(toast.dismiss).not.toHaveBeenCalled();
    const options = vi.mocked(toast).mock.calls[0][1] as unknown as {
      action: { onClick: () => void };
    };
    options.action.onClick();
    expect(card()).toBe("My own story");
  });

  it("says only that it can't be copied when the data doesn't fit the tool", async () => {
    const { url } = await buildSnapshotUrl("https://agile.example", "wsjf", undefined, {
      markdown: "# WSJF",
      state: [{ framework: "wsjf" }],
    });
    await openLink(url);
    fireEvent.click(await screen.findByRole("button", { name: "Copy into my browser" }));
    expect(toast.error).toHaveBeenCalledWith("This snapshot can't be copied", expect.anything());
    // Not "Copied into your WSJF Calculator" as well, with an Undo for nothing.
    expect(toast).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("shows a typed backslash, and drops only the ones a tool's export adds", async () => {
    const open = async (tool: string, markdown: string) => {
      const { url } = await buildSnapshotUrl("https://agile.example", tool, undefined, {
        markdown,
      });
      await openLink(url);
      const shown = (await screen.findByRole("article")).textContent;
      cleanup();
      return shown;
    };
    // The Quiz escapes people's text; WSJF writes it as it was typed.
    expect(await open("quiz", "- Rename order\\_id")).toContain("Rename order_id");
    expect(await open("wsjf", "- Move \\\\files\\teams")).toContain("Move \\\\files\\teams");
  });

  it("explains a missing or damaged link instead of failing", async () => {
    await openLink("https://agile.example/s");
    expect(screen.getByRole("heading", { name: "No snapshot in this link" })).toBeInTheDocument();
  });

  it("offers no import for tools that only share their Markdown", async () => {
    const { url } = await buildSnapshotUrl("https://agile.example", "planning-poker", undefined, {
      markdown: "# Planning Poker\n\n**Total: 13 points**",
    });
    await openLink(url);
    expect(await screen.findByText(/Total: 13 points/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Copy into my browser" })).toBeNull();
  });
});
