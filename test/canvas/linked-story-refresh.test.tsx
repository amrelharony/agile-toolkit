import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * A sticky or card made from a story follows the story's title and points
 * while it still says what the story said. Moving the story to another
 * status, or any later change to it, used to write the imported text back
 * over whatever the person had typed in the sticky, with no undo step.
 */

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/app/(tools)/canvas/components/whiteboard-canvas", () => ({
  WhiteboardCanvas: () => <div data-testid="whiteboard" />,
}));

import { CanvasClient } from "@/app/(tools)/canvas/canvas-client";
import { importFromStories } from "@/lib/whiteboard/cross-tool-import";
import { installSignalBridge, uninstallSignalBridge } from "@/lib/signals/signal-bridge";
import { __resetSignalBus } from "@/lib/signals/signal-bus";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type {
  Okr,
  Risk,
  Story,
  WhiteboardCard,
  WhiteboardObject,
  WhiteboardSticky,
} from "@/lib/stores/workspace-types";
import { cardFixture, stickyFixture } from "./object-fixtures";

const story = (extra: Partial<Story> = {}): Story => ({
  id: "S1",
  title: "Login page",
  points: 3,
  status: "todo",
  createdAt: "2026-10-01",
  ...extra,
});

/** The sticky Import > Stories makes of `s`. */
function imported(s: Story, extra: Partial<WhiteboardSticky> = {}): WhiteboardSticky {
  const made = importFromStories("board-1", [s]).find((o) => o.type === "sticky");
  return { ...(made as WhiteboardSticky), id: "note", ...extra };
}

const object = <T extends WhiteboardObject>(id: string): T =>
  useWorkspaceStore.getState().whiteboardObjects!.find((o) => o.id === id) as T;

/** Long enough for the bus's next-frame delivery. */
const delivered = () => act(() => new Promise<void>((res) => setTimeout(res, 40)));

async function open(objects: WhiteboardObject[], stories: Story[]) {
  render(<CanvasClient />);
  await screen.findByTestId("whiteboard");
  act(() => useWorkspaceStore.setState({ whiteboardObjects: objects, stories }));
  await delivered();
}

async function changeStory(patch: Partial<Story>) {
  act(() =>
    useWorkspaceStore.setState((s) => ({
      stories: s.stories.map((x) => (x.id === "S1" ? { ...x, ...patch } : x)),
    }))
  );
  await delivered();
}

beforeEach(() => {
  __resetSignalBus();
  installSignalBridge();
});

afterEach(() => {
  cleanup();
  uninstallSignalBridge();
  useWorkspaceStore.setState({ whiteboardObjects: [], stories: [], risks: [], okrs: [] });
});

describe("a sticky made from a story", () => {
  it("keeps a note typed in it when the story changes status", async () => {
    const note = "<p>Sara: ask security about SSO</p>";
    await open([imported(story(), { content: note, version: 4 })], [story()]);
    await changeStory({ status: "in_progress" });
    expect(object<WhiteboardSticky>("note")).toMatchObject({ content: note, version: 4 });
  });

  it("keeps the note when the story is renamed or re-estimated too", async () => {
    const note = "Login page · 3pt, but only after SSO";
    await open([imported(story(), { content: note })], [story()]);
    await changeStory({ title: "Sign in", points: 5 });
    expect(object<WhiteboardSticky>("note").content).toBe(note);
  });

  it("still follows a rename and new points while nobody has edited it", async () => {
    await open([imported(story())], [story()]);
    expect(object<WhiteboardSticky>("note").content).toBe("Login page · 3pt");
    await changeStory({ title: "Sign in" });
    expect(object<WhiteboardSticky>("note").content).toBe("Sign in · 3pt");
    await changeStory({ points: 0 });
    // As the import writes it: no "0pt".
    expect(object<WhiteboardSticky>("note").content).toBe("Sign in");
    await changeStory({ points: 8 });
    expect(object<WhiteboardSticky>("note").content).toBe("Sign in · 8pt");
  });

  it("follows a rename when an earlier version of the site wrote it, or the editor saved it", async () => {
    const same = (id: string, content: string) => imported(story(), { id, content });
    await open(
      [
        same("raw", 'R&D "beta" page · 3pt'),
        same("retyped", '<p>R&amp;D "beta" page · 3pt</p>'),
        same("bold", '<p><strong>R&amp;D "beta" page · 3pt</strong></p>'),
        same("longer", '<p>R&amp;D "beta" page · 3pt</p><p>Ask Sara</p>'),
      ],
      [story({ title: 'R&D "beta" page' })]
    );
    await changeStory({ title: "Sign in" });
    expect(object<WhiteboardSticky>("raw").content).toBe("Sign in · 3pt");
    expect(object<WhiteboardSticky>("retyped").content).toBe("Sign in · 3pt");
    // Somebody's own work on it stays.
    expect(object<WhiteboardSticky>("bold").content).toMatch(/^<p><strong>R/);
    expect(object<WhiteboardSticky>("longer").content).toContain("Ask Sara");
  });

  it("follows one an earlier version of the site gave '0pt'", async () => {
    await open([imported(story(), { content: "Login page · 0pt" })], [story({ points: 0 })]);
    await changeStory({ title: "Sign in" });
    expect(object<WhiteboardSticky>("note").content).toBe("Sign in");
  });

  it("is left alone by a status change: no new version to send", async () => {
    await open([imported(story())], [story()]);
    await changeStory({ status: "done" });
    expect(object<WhiteboardSticky>("note").version).toBe(1);
  });
});

describe("a card linked to a story, a risk or a key result", () => {
  it("takes the story's status and keeps a title and points changed on the board", async () => {
    const link = { tool: "story", entityId: "S1" };
    await open(
      [
        cardFixture({
          id: "mine",
          title: "Login page (web only)",
          points: 2,
          status: "todo",
          sourceRef: link,
        }),
        cardFixture({
          id: "plain",
          title: "Login page",
          points: 3,
          status: "todo",
          sourceRef: link,
        }),
      ],
      [story()]
    );
    await changeStory({ status: "in_progress", title: "Sign in", points: 5 });
    expect(object<WhiteboardCard>("mine")).toMatchObject({
      title: "Login page (web only)",
      points: 2,
      status: "in_progress",
    });
    expect(object<WhiteboardCard>("plain")).toMatchObject({
      title: "Sign in",
      points: 5,
      status: "in_progress",
    });
  });

  it("keeps the words on a risk's sticky and card when the risk is closed", async () => {
    const risk: Risk = {
      id: "R1",
      title: "Vendor lock-in",
      probability: 4,
      impact: 4,
      status: "open",
      raisedAt: "2026-10-01",
    } as Risk;
    const link = { tool: "risk", entityId: "R1" };
    await open(
      [
        stickyFixture({
          id: "note",
          content: "Vendor lock-in: Omar has the quote",
          sourceRef: link,
        }),
        cardFixture({ id: "card", title: "Vendor lock-in, see quote", sourceRef: link }),
      ],
      []
    );
    act(() => useWorkspaceStore.setState({ risks: [risk] }));
    await delivered();
    act(() => useWorkspaceStore.setState({ risks: [{ ...risk, status: "closed" }] }));
    await delivered();
    expect(object<WhiteboardSticky>("note").content).toBe("Vendor lock-in: Omar has the quote");
    expect(object<WhiteboardCard>("card").title).toBe("Vendor lock-in, see quote");
  });

  it("keeps a title written over a key result's when the result is checked in", async () => {
    const okr = (kr: { title?: string; current?: number }): Okr =>
      ({
        id: "O1",
        objective: "Faster onboarding",
        keyResults: [
          { id: "K1", title: "Median days", baseline: 0, target: 10, current: 1, ...kr },
        ],
      }) as unknown as Okr;
    const link = { tool: "okr", entityId: "K1" };
    await open(
      [
        cardFixture({ id: "mine", title: "Median days (Cairo team)", sourceRef: link }),
        cardFixture({ id: "plain", title: "Median days", sourceRef: link }),
      ],
      []
    );
    act(() => useWorkspaceStore.setState({ okrs: [okr({})] }));
    await delivered();
    act(() => useWorkspaceStore.setState({ okrs: [okr({ title: "Days to start", current: 4 })] }));
    await delivered();
    expect(object<WhiteboardCard>("mine").title).toBe("Median days (Cairo team)");
    expect(object<WhiteboardCard>("plain").title).toBe("Days to start");
  });
});
