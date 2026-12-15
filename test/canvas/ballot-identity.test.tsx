/**
 * Whose ballot a vote takes (Canvas round 2, PR 13, a fix). A ballot was
 * keyed by presence's id, pinned at the board's first render: on /canvas
 * that is the device's placeholder from before the owner's sign-in, while
 * every patch the board sends carries the signed-in room id, and a peer
 * takes a sender's writes to its own ballot only (diff-sync). So the
 * owner's ballots never reached anyone. A ballot is the room id's now:
 * the id its patches carry, its objects' maker and its slot. Checked for
 * the owner, a signed-in guest and an anonymous visitor, and a ballot
 * cast under the old key still reads as this client's.
 */
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { stubBoardLayout } from "./touch-harness";
import { votingFixture } from "./object-fixtures";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { PresenceIdentityProvider, type PresenceIdentity } from "@/lib/realtime/presence-identity";
import type { WhiteboardVoting } from "@/lib/stores/workspace-types";

const BOARD = "board-ballots";

let restoreLayout: () => void;
let signIn: (identity: PresenceIdentity | null) => void = () => {};

function setVote(votes: Record<string, string> = {}) {
  useWorkspaceStore.setState({
    whiteboardObjects: [votingFixture({ id: "v", boardId: BOARD, x: 100, y: 100, votes })],
    whiteboards: [{ id: BOARD, name: "Board", createdAt: "2026-12-01", updatedAt: "2026-12-01" }],
  });
}

const vote = () =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).find(
    (o): o is WhiteboardVoting => o.id === "v" && o.type === "voting"
  )!;

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  localStorage.clear();
  // The device's placeholder identity (use-room's getOrCreateUser).
  localStorage.setItem("agile-toolkit:user", JSON.stringify({ id: "device-1", name: "Player 1" }));
  useBoardChromeStore.setState({ sheet: null });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection: [],
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    presentationFrameIndex: null,
  });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  restoreLayout();
});

/** The owner's page: the presence identity comes once sign-in resolves. */
function OwnerPage() {
  const [identity, setIdentity] = useState<PresenceIdentity | null>(null);
  signIn = setIdentity;
  return (
    <PresenceIdentityProvider identity={identity}>
      <WhiteboardCanvas boardId={BOARD} />
    </PresenceIdentityProvider>
  );
}

describe("a ballot is the room id's", () => {
  it("the owner's: the signed-in id, not the device's from before the sign-in", () => {
    setVote();
    render(<OwnerPage />);
    act(() => signIn({ id: "owner-1", name: "Mona Owner" }));
    fireEvent.click(screen.getByRole("button", { name: "Vote 3" }));
    expect(vote().votes).toEqual({ "owner-1": "3" });
    expect(screen.getByRole("button", { name: "Vote 3" })).toHaveAttribute("aria-pressed", "true");
  });

  it("a signed-in guest's: their guest profile's id", () => {
    setVote();
    render(
      <PresenceIdentityProvider identity={{ id: "guest-7", name: "Gus" }}>
        <WhiteboardCanvas boardId={BOARD} isGuest ownerId="owner-1" />
      </PresenceIdentityProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "Vote 5" }));
    expect(vote().votes).toEqual({ "guest-7": "5" });
  });

  it("an anonymous visitor's: the device's own id, the one its patches carry", () => {
    setVote();
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent.click(screen.getByRole("button", { name: "Vote 8" }));
    expect(vote().votes).toEqual({ "device-1": "8" });
  });

  it("a ballot cast under the old key still reads as the owner's, and moves with the next press", () => {
    setVote({ "device-1": "5", ana: "3" });
    render(<OwnerPage />);
    act(() => signIn({ id: "owner-1", name: "Mona Owner" }));
    expect(screen.getByRole("button", { name: "Vote 5" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Vote 2" }));
    expect(vote().votes).toEqual({ "owner-1": "2", ana: "3" });
    // A press on the same option takes it back, under either key.
    fireEvent.click(screen.getByRole("button", { name: "Vote 2" }));
    expect(vote().votes).toEqual({ ana: "3" });
  });
});
