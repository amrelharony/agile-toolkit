import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { VoteRoundPanelProps } from "@/components/collab/vote-room";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { XY_AXES } from "@/lib/quick-vote/presets";
import { QUICK_VOTE_INITIAL } from "@/lib/quick-vote/state";
import { hydrateQuickVote, useQuickVote } from "@/lib/quick-vote/store";
import { RETRO_CURRENT_ID } from "@/lib/retro/board";
import { toPairResult, type PairSheet } from "@/lib/realtime/vote-room/pair";
import {
  QV_OWN_PICTURE_ADDED,
  QV_OWN_PICTURE_AGAIN,
  QV_OWN_PICTURE_NOTE,
  QV_OWN_PICTURE_PHONE,
} from "@/lib/site/workshop-disclosure";

/**
 * Quick Vote's 2×2 and XY plot and pin on a picture on the page (P3.8d):
 * the form (ready-made questions, items from the backlog or the retro
 * board, no Suggest options), a hand count saved as totals only, a saved
 * round on its grid and in the export, a picture previewed, and the host's
 * own picture: checked, shown to the room's views on this screen, kept
 * while a room of the page is open, let go once nothing uses it, and never
 * in the tool's store.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
const logs = vi.hoisted(() => [] as { action: string; payload?: Record<string, unknown> }[]);
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({
    log: (action: string, payload?: Record<string, unknown>) => logs.push({ action, payload }),
  }),
}));
vi.mock("@/lib/celebrate/cheer", () => ({ cheer: () => {} }));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/quick-vote",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown }: { markdown?: string }) => (
    <pre data-testid="export-markdown">{markdown}</pre>
  ),
}));

/**
 * The vote panel: the kit's own, or (with `probe`) a stand-in that shows
 * which picture the room's views would draw and hands the test the panel's
 * props, so a live room's opening and closing can be played.
 */
const panel = vi.hoisted(() => ({ probe: false, last: null as VoteRoundPanelProps | null }));
vi.mock("@/components/collab/vote-room", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/collab/vote-room")>();
  function Probe() {
    return <p data-testid="room-picture">{actual.usePairGridPicture() ?? "none"}</p>;
  }
  return {
    ...actual,
    VoteRoundPanel: (props: VoteRoundPanelProps) => {
      panel.last = props;
      return panel.probe ? <Probe /> : <actual.VoteRoundPanel {...props} />;
    },
  };
});

import { QuickVoteClient } from "@/app/(tools)/quick-vote/quick-vote-client";
import { savedFromRound } from "@/app/(tools)/quick-vote/model";
import { QUICK_VOTE_ACTIONS } from "@/lib/history/event-actions";
import { loadSendToMenuItems } from "@/components/handoff/send-to-menu";

beforeAll(async () => {
  await loadSendToMenuItems();
});

const qv = () => useQuickVote.getState();
let urls = 0;
const created = vi.fn<(file: Blob) => string>(() => `blob:picture-${++urls}`);
const revoked = vi.fn<(url: string) => void>();
const realCreate = URL.createObjectURL;
const realRevoke = URL.revokeObjectURL;

beforeEach(async () => {
  toastSpy.mockReset();
  toastSpy.error.mockReset();
  logs.length = 0;
  panel.probe = false;
  panel.last = null;
  urls = 0;
  created.mockClear();
  revoked.mockClear();
  URL.createObjectURL = created as unknown as typeof URL.createObjectURL;
  URL.revokeObjectURL = revoked as unknown as typeof URL.revokeObjectURL;
  await hydrateQuickVote();
  useQuickVote.setState({ ...QUICK_VOTE_INITIAL });
  useWorkspaceStore.setState({ backlogItems: [], stories: [], retroBoards: [], decisions: [] });
});

afterEach(() => {
  URL.createObjectURL = realCreate;
  URL.revokeObjectURL = realRevoke;
});

async function renderPage() {
  const view = render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <QuickVoteClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );
  await act(async () => {});
  return view;
}

const format = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}`) });
const pickFormat = (name: string) => fireEvent.click(format(name));
const radio = (group: string, name: string) =>
  within(screen.getByRole("radiogroup", { name: group })).getByRole("radio", { name });

/** Click Undo on the latest toast labelled `label`. */
function undo(label: string) {
  const call = [...toastSpy.mock.calls].reverse().find(([l]) => l === label) as
    | [string, { action: { onClick: () => void } }]
    | undefined;
  expect(call, `toast "${label}"`).toBeDefined();
  act(() => call?.[1].action.onClick());
}

const png = (name = "team.png", size?: number) => {
  const file = new File(["x"], name, { type: "image/png" });
  if (size !== undefined) Object.defineProperty(file, "size", { value: size });
  return file;
};
const choose = (file: File) =>
  fireEvent.change(screen.getByLabelText(/^Your picture/), { target: { files: [file] } });

describe("2×2 and XY plot", () => {
  it("sets up in one tap, with its questions, answers and items, and no Suggest options", async () => {
    await renderPage();
    pickFormat("2×2 and XY plot");
    expect(screen.getByRole("heading", { name: "Set up: 2×2 and XY plot" })).toBeInTheDocument();
    expect(radio("Ready-made questions", "Value and effort")).toHaveAttribute(
      "aria-checked",
      "true"
    );
    expect(screen.getByLabelText(/^Across: the first question/)).toHaveValue(XY_AXES[0].across);
    expect(screen.getByLabelText(/^Up: the second question/)).toHaveValue(XY_AXES[0].up);
    expect(screen.getByLabelText(/^Answers on each scale/)).toHaveValue("Low\nHigh");
    expect(screen.getByLabelText(/^Items to place/)).toHaveValue(
      "First item\nSecond item\nThird item"
    );
    // It suggests poll answers, not items to place.
    expect(screen.queryByRole("button", { name: "Suggest options" })).toBeNull();
    expect(screen.queryByLabelText(/Options, one per line/)).toBeNull();
    expect(qv().draft).toMatchObject({ presetId: "xy", backdrop: "" });
    // No cards: a card can't show a spot on a grid.
    expect(screen.getByText(/puts each answer on a grid, which a card can't show/)).toBeVisible();
  });

  it("sets both questions to a ready-made pair, and brings typed ones back with Undo", async () => {
    await renderPage();
    pickFormat("2×2 and XY plot");
    fireEvent.click(radio("Ready-made questions", "Urgent and important"));
    expect(qv().draft).toMatchObject({ acrossText: XY_AXES[2].across, upText: XY_AXES[2].up });
    // Nothing typed was lost, so there's nothing to undo.
    expect(toastSpy).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/^Across: the first question/), {
      target: { value: "Is it worth it?" },
    });
    expect(radio("Ready-made questions", "Urgent and important")).toHaveAttribute(
      "aria-checked",
      "false"
    );
    fireEvent.click(radio("Ready-made questions", "Value and effort"));
    expect(qv().draft?.acrossText).toBe(XY_AXES[0].across);
    undo("Asked about value and effort in place of your questions");
    expect(qv().draft).toMatchObject({ acrossText: "Is it worth it?", upText: XY_AXES[2].up });
  });

  it("keeps what was typed after the change that Undo takes back", async () => {
    useWorkspaceStore.setState({
      backlogItems: [{ id: "bi1", name: "Search filters" }] as never,
    });
    await renderPage();
    pickFormat("2×2 and XY plot");
    const items = screen.getByLabelText(/^Items to place/);
    fireEvent.change(items, { target: { value: "Dark mode" } });
    fireEvent.click(screen.getByRole("button", { name: "Use the backlog" }));
    fireEvent.change(items, { target: { value: "Search filters\nOn-call rota" } });
    undo("Filled the items from the backlog");
    expect(items).toHaveValue("Dark mode\nOn-call rota");

    const across = screen.getByLabelText(/^Across: the first question/);
    const up = screen.getByLabelText(/^Up: the second question/);
    fireEvent.change(across, { target: { value: "Is it worth it?" } });
    fireEvent.change(up, { target: { value: "Can we do it?" } });
    fireEvent.click(radio("Ready-made questions", "Value and effort"));
    fireEvent.change(up, { target: { value: "How soon?" } });
    undo("Asked about value and effort in place of your questions");
    expect(qv().draft).toMatchObject({ acrossText: "Is it worth it?", upText: "How soon?" });
  });

  it("fills the items from the backlog or the retro board, with Undo", async () => {
    useWorkspaceStore.setState({
      backlogItems: [
        { id: "bi1", name: "Search filters" },
        { id: "bi2", name: "Dark mode" },
      ] as never,
      retroBoards: [
        {
          id: RETRO_CURRENT_ID,
          cards: [
            { id: "c1", text: "Flaky tests", votes: 3, isActionItem: false, groupedWith: null },
          ],
        },
      ] as never,
    });
    await renderPage();
    pickFormat("2×2 and XY plot");
    fireEvent.click(screen.getByRole("button", { name: "Use the backlog" }));
    expect(qv().draft?.itemsText).toBe("Search filters\nDark mode");
    undo("Filled the items from the backlog");
    expect(qv().draft?.itemsText).toBe("First item\nSecond item\nThird item");
    fireEvent.click(screen.getByRole("button", { name: "Use the retro board" }));
    expect(qv().draft?.itemsText).toBe("Flaky tests");
  });

  it("keeps a long backlog item or retro card whole, up to an item's 200 characters", async () => {
    const long = `Let people filter the search results by team, status and date ${"x".repeat(88)}`;
    expect(long.length).toBe(150);
    const sharedStart = "y".repeat(130);
    useWorkspaceStore.setState({
      backlogItems: [{ id: "bi1", name: long }] as never,
      retroBoards: [
        {
          id: RETRO_CURRENT_ID,
          cards: [
            {
              id: "c1",
              text: `${sharedStart} one`,
              votes: 2,
              isActionItem: false,
              groupedWith: null,
            },
            {
              id: "c2",
              text: `${sharedStart} two`,
              votes: 1,
              isActionItem: false,
              groupedWith: null,
            },
          ],
        },
      ] as never,
    });
    await renderPage();
    pickFormat("2×2 and XY plot");
    fireEvent.click(screen.getByRole("button", { name: "Use the backlog" }));
    expect(qv().draft?.itemsText).toBe(long);
    fireEvent.click(screen.getByRole("button", { name: "Use the retro board" }));
    // Not cut at an option's 120 characters, so neither card swallows the other.
    expect(qv().draft?.itemsText).toBe(`${sharedStart} one\n${sharedStart} two`);
  });

  it("checks each part, and Run it says what's still missing", async () => {
    await renderPage();
    pickFormat("2×2 and XY plot");
    const items = screen.getByLabelText(/^Items to place/);
    fireEvent.change(items, { target: { value: "" } });
    fireEvent.blur(items);
    expect(screen.getByText("Give at least 1 item to place, one per line.")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Finish setting up the round first: Give at least 1 item to place, one per line."
      )
    ).toBeInTheDocument();
    const up = screen.getByLabelText(/^Up: the second question/);
    fireEvent.change(up, { target: { value: XY_AXES[0].across } });
    fireEvent.blur(up);
    expect(
      screen.getByText("Ask two different questions, one across and one up.")
    ).toBeInTheDocument();
  });

  it("says what's wrong with a question under its own box, or once under both", async () => {
    await renderPage();
    pickFormat("2×2 and XY plot");
    const across = screen.getByLabelText(/^Across: the first question/);
    const up = screen.getByLabelText(/^Up: the second question/);
    fireEvent.change(across, { target: { value: "" } });
    fireEvent.blur(across);
    expect(across).toHaveAttribute("aria-invalid", "true");
    expect(across).toHaveAccessibleDescription("Type the question across.");
    expect(up).not.toHaveAttribute("aria-invalid");
    expect(up).not.toHaveAccessibleDescription(/question across/);

    fireEvent.change(across, { target: { value: XY_AXES[0].across } });
    fireEvent.change(up, { target: { value: "" } });
    fireEvent.blur(up);
    expect(up).toHaveAttribute("aria-invalid", "true");
    expect(up).toHaveAccessibleDescription("Type the question up.");
    expect(across).not.toHaveAttribute("aria-invalid");

    // About both: said once, and both boxes are marked and described by it.
    fireEvent.change(up, { target: { value: XY_AXES[0].across } });
    const same = "Ask two different questions, one across and one up.";
    expect(screen.getAllByText(same)).toHaveLength(1);
    expect(across).toHaveAttribute("aria-invalid", "true");
    expect(up).toHaveAttribute("aria-invalid", "true");
    expect(across).toHaveAccessibleDescription(same);
    expect(up).toHaveAccessibleDescription(same);
  });

  it("counts a 2×2 by hand and keeps its totals only, logged as a pair round", async () => {
    await renderPage();
    pickFormat("2×2 and XY plot");
    // Live rooms are off here: the kit's count entry shows on its own.
    for (const [item, cell] of [
      ["First item", "Across: High, up: Low"],
      ["Second item", "Across: Low, up: High"],
      ["Third item", "Across: High, up: High"],
    ]) {
      fireEvent.change(screen.getByLabelText(`${item}: ${cell}`), { target: { value: "3" } });
    }
    fireEvent.click(screen.getByRole("button", { name: "Show totals" }));
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    const saved = qv().results[0];
    expect(saved).toMatchObject({ presetId: "xy", result: { kind: "pair", ballots: 3 } });
    expect(saved.result.source).toBe("facilitator");
    expect(JSON.stringify(saved)).not.toMatch(/member|identity|ballot"/i);
    expect(logs.find((l) => l.action === QUICK_VOTE_ACTIONS.RESULT_SAVED)?.payload).toEqual({
      preset: "xy",
      kind: "pair",
      ballots: 3,
      source: "facilitator",
    });
    expect(screen.getByTestId("quick-vote-verdict")).toHaveTextContent("Latest, 2×2 and XY plot");
  });

  it("shows a saved round on its grid, and exports it with each item's averages", async () => {
    const sheet: PairSheet = {
      id: "qv:xy",
      title: "Where does each item sit?",
      prompts: { first: XY_AXES[0].across, second: XY_AXES[0].up },
      answers: ["Low", "High"],
      items: [{ id: "i1", text: "Search filters" }],
    };
    const result = toPairResult(sheet, [{ responses: 6, joint: [0, 1, 4, 1] }], {
      tool: "quick-vote",
      roundId: "round_1234567",
      closedAt: "2026-11-30T10:00:00.000Z",
      minN: 3,
      ballots: 6,
      source: "live",
    });
    useQuickVote.setState({ results: [savedFromRound(result, "xy")!] });
    await renderPage();
    expect(
      screen.getByText(
        "6 people answered. Most put “Search filters” at High across and Low up (4 of 6)."
      )
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show the totals" }));
    expect(
      await screen.findByRole("figure", { name: "Where the room put each item, on average" })
    ).toBeInTheDocument();
    const md = screen.getByTestId("export-markdown").textContent ?? "";
    expect(md).toContain("## 2×2 and XY plot: Where does each item sit?");
    expect(md).toContain(
      "| Search filters | 1.8 of 2 | 1.3 of 2 | High across and Low up (4 of 6) |"
    );
  });
});

describe("Pin on a picture", () => {
  it("says what happens to the host's own picture in the workshop leaf's words (for owner approval, D14)", () => {
    expect(QV_OWN_PICTURE_AGAIN).toBe(
      "Choose your picture: it isn't saved, so it's asked for again after a reload."
    );
    expect(QV_OWN_PICTURE_ADDED).toBe("Picture added. It stays on this screen.");
  });

  it("sets up a question on the plain grid, and previews the picture", async () => {
    await renderPage();
    pickFormat("Pin on a picture");
    expect(screen.getByLabelText(/^Questions to pin/)).toHaveValue("Where are we now?");
    expect(radio("Picture", "Plain grid")).toHaveAttribute("aria-checked", "true");
    expect(await screen.findByRole("img", { name: /^Plain grid: / })).toBeInTheDocument();
    fireEvent.click(radio("Picture", "Mountain"));
    expect(qv().draft?.backdrop).toBe("mountain");
    expect(await screen.findByRole("img", { name: /^Mountain: / })).toBeInTheDocument();
  });

  it("counts a pin by hand on the picture's own rows and columns, and it lands where it says", async () => {
    await renderPage();
    pickFormat("Pin on a picture");
    expect(
      screen.getByText(
        /Run it in a live room, or collect the taps on paper and enter the counts\.$/
      )
    ).toBeVisible();
    expect(screen.getByText(/columns count from the left, rows from the top\./)).toBeVisible();
    // Row 2 from the top, column 4, as the board and the results count them.
    fireEvent.change(screen.getByLabelText("Where are we now?: Column 4 of 5, row 2 of 5"), {
      target: { value: "3" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Show totals" }));
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    expect(qv().results[0]).toMatchObject({ presetId: "pin", result: { kind: "pair" } });
    expect(
      screen.getByText("3 people answered. Most taps: row 2, column 4 (3 of 3).")
    ).toBeVisible();
  });

  it("checks the host's own picture, shows it, and keeps it out of the store", async () => {
    await renderPage();
    pickFormat("Pin on a picture");
    fireEvent.click(radio("Picture", "Your own picture"));
    expect(qv().draft?.backdrop).toBe("own");
    expect(screen.getByText(QV_OWN_PICTURE_NOTE)).toBeInTheDocument();
    expect(screen.getByText(QV_OWN_PICTURE_AGAIN)).toBeInTheDocument();
    expect(screen.getByText("Choose your picture first, under Picture above.")).toBeInTheDocument();

    choose(new File(["x"], "notes.txt", { type: "text/plain" }));
    expect(screen.getByText("Pick a PNG, JPEG, WebP or GIF picture.")).toBeInTheDocument();
    choose(png("huge.png", 11 * 1024 * 1024));
    expect(screen.getByText("That picture is over 10 MB: pick a smaller one.")).toBeInTheDocument();
    expect(created).not.toHaveBeenCalled();

    choose(png());
    expect(created).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(screen.getByTestId("live-polite")).toHaveTextContent(QV_OWN_PICTURE_ADDED)
    );
    expect(await screen.findByRole("img", { name: "The host's own picture." })).toBeInTheDocument();
    expect(document.querySelector('img[src="blob:picture-1"]')).not.toBeNull();
    expect(screen.getByText(/^team\.png\./)).toBeInTheDocument();
    expect(screen.queryByText(QV_OWN_PICTURE_AGAIN)).toBeNull();
    expect(screen.queryByText("Choose your picture first, under Picture above.")).toBeNull();
    // Never stored: the round keeps only "own".
    expect(JSON.stringify(qv())).not.toContain("blob:");
    expect(JSON.stringify(qv())).not.toContain("team.png");
  });

  it("hands the picture to the room's views, keeps it while the room is open, then lets it go", async () => {
    panel.probe = true;
    await renderPage();
    pickFormat("Pin on a picture");
    fireEvent.click(radio("Picture", "Your own picture"));
    choose(png());
    expect(screen.getByTestId("room-picture")).toHaveTextContent("blob:picture-1");
    expect(panel.last).toMatchObject({ kind: "pair", sheet: { id: "qv:pin:own" } });

    // A room opens; the host moves on to another format while it runs.
    act(() => panel.last?.onLiveChange?.({ minN: 3, unsaved: true }));
    pickFormat("Poll");
    expect(revoked).not.toHaveBeenCalled();
    expect(screen.getByTestId("room-picture")).toHaveTextContent("blob:picture-1");

    // The room closes: nothing uses the picture any more.
    act(() => panel.last?.onLiveChange?.(null));
    expect(revoked).toHaveBeenCalledWith("blob:picture-1");
    expect(screen.getByTestId("room-picture")).toHaveTextContent("none");
  });

  it("says under Results that a saved round's own picture wasn't saved, as the export does", async () => {
    const sheet: PairSheet = {
      id: "qv:pin:own",
      title: "Where are we?",
      prompts: { first: "Across", second: "Up" },
      answers: ["1", "2", "3", "4", "5"],
      items: [{ id: "i1", text: "Where are we now?" }],
    };
    const joint = new Array<number>(25).fill(0);
    joint[3 * 5 + 3] = 4;
    const result = toPairResult(sheet, [{ responses: 4, joint }], {
      tool: "quick-vote",
      roundId: "round_1234567",
      closedAt: "2026-11-30T10:00:00.000Z",
      minN: 3,
      ballots: 4,
      source: "live",
    });
    useQuickVote.setState({ results: [savedFromRound(result, "pin")!] });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Show the totals" }));
    expect(await screen.findByText("Pinned on your own picture (not saved).")).toBeInTheDocument();
    expect(screen.queryByText(QV_OWN_PICTURE_PHONE)).toBeNull();
    expect(screen.getByTestId("export-markdown").textContent).toContain(
      "Pinned on your own picture (not saved)."
    );
  });

  it("hands an open room nothing until the host's own picture is chosen", async () => {
    panel.probe = true;
    await renderPage();
    // A room opens on the fist of five; the host then sets up a pin on their own picture.
    act(() => panel.last?.onLiveChange?.({ minN: 3, unsaved: false }));
    pickFormat("Pin on a picture");
    fireEvent.click(radio("Picture", "Your own picture"));
    expect(panel.last).toMatchObject({ kind: "pair", sheet: null });
    expect(
      screen.getByText(
        "Your live room is open, and its next round stays on the last one for now. Choose your picture first, under Picture above."
      )
    ).toHaveAttribute("role", "status");
    choose(png());
    expect(panel.last).toMatchObject({ kind: "pair", sheet: { id: "qv:pin:own" } });
    expect(
      screen.getByText("Your live room is open. Its next round asks what is set up above.")
    ).toHaveAttribute("role", "status");
  });

  it("lets a picture go when another replaces it, when the round moves off it, and when the page goes", async () => {
    const page = await renderPage();
    pickFormat("Pin on a picture");
    fireEvent.click(radio("Picture", "Your own picture"));
    choose(png("one.png"));
    choose(png("two.png"));
    expect(revoked).toHaveBeenCalledWith("blob:picture-1");
    fireEvent.click(radio("Picture", "Road"));
    expect(revoked).toHaveBeenCalledWith("blob:picture-2");
    fireEvent.click(radio("Picture", "Your own picture"));
    expect(screen.getByText(QV_OWN_PICTURE_AGAIN)).toBeInTheDocument();
    choose(png("three.png"));
    page.unmount();
    expect(revoked).toHaveBeenCalledWith("blob:picture-3");
  });
});
