/**
 * A story, risk, objective or retro card whose title has a "<...>" or an
 * "&" in it shows every word of it as a note on the board, and keeps them
 * when the note is edited. The same for a note that follows its story's new
 * title, one added from the board's list and one the assistant writes.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, renderHook, screen } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { CanvasClient } from "@/app/(tools)/canvas/canvas-client";
import { ObjectRenderer } from "@/app/(tools)/canvas/components/object-renderer";
import { TiptapInlineEditor } from "@/app/(tools)/canvas/components/tiptap-inline-editor";
import { useOpenCanvasActions } from "@/app/(tools)/canvas/hooks/use-canvas-shortcuts";
import { registry } from "@/lib/actions/registry";
import { makeContext } from "@/lib/actions/context";
// Side-effect import: registers the tool.canvas.* actions.
import "@/lib/actions/tools/canvas";
import { installSignalBridge, uninstallSignalBridge } from "@/lib/signals/signal-bridge";
import { __resetSignalBus } from "@/lib/signals/signal-bus";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type {
  Okr,
  Risk,
  Story,
  WhiteboardObject,
  WhiteboardSticky,
} from "@/lib/stores/workspace-types";
import {
  importFromOkrs,
  importFromRetro,
  importFromRisks,
  importFromStories,
} from "@/lib/whiteboard/cross-tool-import";
import { stickyFixture } from "./object-fixtures";
import { stubBoardLayout } from "./touch-harness";

const TITLE = "<title> tag is missing on the R&D page";
const STORED = "<p>&lt;title&gt; tag is missing on the R&amp;D page</p>";

const texts = (objects: readonly WhiteboardObject[]) =>
  objects.flatMap((o) => (o.type === "sticky" ? [o.content] : []));
const onBoard = () => useWorkspaceStore.getState().whiteboardObjects ?? [];

let restoreLayout: () => void;

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  __resetSignalBus();
  installSignalBridge();
});

afterEach(() => {
  cleanup();
  restoreLayout();
  uninstallSignalBridge();
  useWorkspaceStore.getState().resetWorkspace();
});

describe("a title written like a tag, imported as a note", () => {
  const story: Story = { id: "S1", title: TITLE, status: "todo" };

  it("shows in full from every importer", () => {
    const risk = { id: "R1", title: TITLE, probability: 3, impact: 3 } as Risk;
    expect(texts(importFromStories("b1", [story]))).toEqual([STORED]);
    expect(texts(importFromRisks("b1", [risk]))).toEqual([STORED]);
    expect(texts(importFromRetro("b1", [{ category: "glad", title: TITLE }]))).toEqual([STORED]);
    const [note] = importFromStories("b1", [story]).filter((o) => o.type === "sticky");
    render(<ObjectRenderer object={note} selected={false} />);
    expect(document.body).toHaveTextContent(TITLE);
  });

  it("keeps a key result's progress on its own line", () => {
    const okr = (title: string) =>
      [
        {
          id: "O1",
          objective: "Faster",
          keyResults: [{ id: "K1", title, baseline: 0, target: 100, current: 45 }],
        },
      ] as unknown as Okr[];
    expect(texts(importFromOkrs("b1", okr("Pages under <2s")))).toEqual([
      "Faster",
      "<p>Pages under &lt;2s</p><p>45%</p>",
    ]);
    // A plain one is stored as before.
    expect(texts(importFromOkrs("b1", okr("Pages under 2s")))[1]).toBe("Pages under 2s\n45%");
  });

  it("opens in the editor with every word", async () => {
    const [content] = texts(
      importFromStories("b1", [{ ...story, title: "As a <user>, I can pay" }])
    );
    render(<TiptapInlineEditor initialText={content} onCommit={() => {}} />);
    const field = await screen.findByRole("textbox", { name: "Edit text" });
    expect(field).toHaveTextContent("As a <user>, I can pay");
  });
});

/** Long enough for the bus's next-frame delivery. */
const delivered = () => act(() => new Promise<void>((res) => setTimeout(res, 40)));

/** The board, open; its id. */
async function openBoard(): Promise<string> {
  render(<CanvasClient />);
  await delivered();
  return useWorkspaceStore.getState().whiteboards![0].id;
}

describe("the same words on the open board", () => {
  it("a note follows its story's new title, in full", async () => {
    const boardId = await openBoard();
    const story: Story = { id: "S1", title: "As a <user>, I can pay", status: "todo", points: 3 };
    const [made] = importFromStories(boardId, [story]).filter((o) => o.type === "sticky");
    act(() => useWorkspaceStore.setState({ stories: [story], whiteboardObjects: [made] }));
    await delivered();
    act(() =>
      useWorkspaceStore.setState({ stories: [{ ...story, title: "As a <guest>, I can pay" }] })
    );
    await delivered();
    expect(texts(onBoard())).toEqual(["<p>As a &lt;guest&gt;, I can pay · 3pt</p>"]);
  });

  it("a line added from the board's list is a note with all its words", async () => {
    await openBoard();
    const actions = renderHook(() => useOpenCanvasActions()).result.current!;
    act(() => {
      actions.addTo({ kind: "open" }, "On the board", `${TITLE}\nPlain words`);
    });
    expect(texts(onBoard())).toEqual([STORED, "Plain words"]);
  });
});

describe("the assistant's notes", () => {
  const run = (id: string, params: Record<string, unknown>) =>
    registry.resolve(id)!.handler(params, makeContext("user-1", "agent"));

  it("show the words it was asked to write, and keep a note's own markup", async () => {
    await run("tool.canvas.add_sticky", { boardId: "b1", content: TITLE, x: 0, y: 0 });
    // As list_objects gives a note back to it.
    await run("tool.canvas.add_sticky", { boardId: "b1", content: "<p>Two</p>", x: 0, y: 0 });
    expect(texts(onBoard())).toEqual([STORED, "<p>Two</p>"]);
  });

  it("do so when it changes one", async () => {
    const note: WhiteboardSticky = stickyFixture({ id: "s1", boardId: "b1" });
    useWorkspaceStore.setState({ whiteboardObjects: [note] });
    await run("tool.canvas.set_object_text", { id: "s1", text: TITLE });
    expect(texts(onBoard())).toEqual([STORED]);
  });
});
