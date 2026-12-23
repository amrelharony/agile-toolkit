import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { RetroBoard, RetroCard } from "@/lib/stores/workspace-types";
import { retroFormats } from "@/lib/constants/retro-formats";
import { RETRO_CURRENT_ID } from "@/lib/retro/actions";
import { carriedOverCard } from "@/app/(tools)/retro/archive";
import { registry } from "@/lib/actions/registry";
import "@/lib/actions/tools/retro-actions";

/**
 * Audit V3 T123: a point sent from the Parking Lot (or any tool) to Retro
 * Actions keeps a link back on its card; the Retro Actions row shows it, so
 * the meeting and who raised it are one click away, and the agent's list
 * returns it too.
 */

vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: vi.fn(), toolRunId: "test" }),
}));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));

import { RetroActionsTracker } from "@/app/(tools)/retro-actions/tracker";

const card = (id: string, text: string, extra: Partial<RetroCard> = {}): RetroCard => ({
  id,
  columnKey: "start",
  text,
  votes: 0,
  groupedWith: null,
  isActionItem: true,
  assignee: "",
  discussing: false,
  ...extra,
});
const CURRENT: RetroBoard = {
  id: RETRO_CURRENT_ID,
  format: retroFormats[0],
  phase: "actions",
  cards: [
    card("c1", "Agree a naming convention", {
      sourceRef: { tool: "parking-lot", id: "parking_abc" },
    }),
    card("c2", "Write the on-call guide"),
  ],
  userVotes: 0,
  timerSeconds: 0,
  timerRunning: false,
  discussingIndex: 0,
};

beforeEach(() => {
  useWorkspaceStore.setState({ retroBoards: [CURRENT], impediments: [], kanbanBoards: [] });
});
afterEach(() => {
  useWorkspaceStore.setState({ retroBoards: [], impediments: [], kanbanBoards: [] });
});

describe("Retro Actions: where an action came from", () => {
  it("links a sent action back to the tool it came from", () => {
    render(<RetroActionsTracker />, { wrapper: TooltipProvider });
    const links = screen.getAllByRole("link", { name: "From parking lot" });
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", "/parking-lot");
  });

  it("returns the link in the agent's list", async () => {
    const res = (await registry
      .get("tool.retro_actions.list")!
      .handler({}, { userId: "u", source: "agent", squadProfileIds: [] })) as {
      actions: { id: string; sourceRef: unknown }[];
    };
    const byId = Object.fromEntries(res.actions.map((a) => [a.id, a.sourceRef]));
    expect(byId).toEqual({ c1: { tool: "parking-lot", id: "parking_abc" }, c2: null });
  });
});

describe("Retro Actions: a carried-over action keeps its link", () => {
  it("carries the sourceRef to the next retro's copy", () => {
    const from = { tool: "parking-lot" as const, id: "parking_abc" };
    const copy = carriedOverCard(
      card("c1", "Fix the flaky deploy", { sourceRef: from }),
      ["start"],
      "n1"
    );
    expect(copy.sourceRef).toEqual(from);
    expect(carriedOverCard(card("c2", "No link"), ["start"], "n2")).not.toHaveProperty("sourceRef");
  });
});
