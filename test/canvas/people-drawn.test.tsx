/**
 * What the board draws of its people: pins, pointers, badges, roles. The
 * pictures say what the words beside them do, so they have to stay true.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { GuestIdentity, RoleTag } from "@/app/(guest)/guest/guest-identity";
import { CommentPins } from "@/app/(tools)/canvas/components/comment-pins";
import { CursorOverlay } from "@/app/(tools)/canvas/components/cursor-overlay";
import { DotVoteSheet } from "@/app/(tools)/canvas/components/dot-vote-sheet";
import { PresenceBadge } from "@/app/(tools)/canvas/components/presence-badge";
import { PrivateWritingSheet } from "@/app/(tools)/canvas/components/private-writing-sheet";
import { StampBadges } from "@/app/(tools)/canvas/components/stamp-badges";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { startBoardDotVote } from "@/app/(tools)/canvas/hooks/use-dot-vote";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { WhiteboardCommentThread, WhiteboardObject } from "@/lib/stores/workspace-types";
import { resetDotVoteStoreForTest, useDotVoteStore } from "@/lib/whiteboard/dot-vote-store";
import {
  closeBoardSession,
  openBoardSession,
  useBoardSessionStore,
} from "@/lib/whiteboard/session-store";

afterEach(cleanup);

const CAMERA = { x: 0, y: 0, zoom: 1 };

const thread = (
  id: string,
  messages: number,
  extra: Partial<WhiteboardCommentThread> = {}
): WhiteboardCommentThread => ({
  id,
  boardId: "b",
  x: 10,
  y: 10,
  comments: Array.from({ length: messages }, (_, i) => ({
    id: `${id}-${i}`,
    author: "Ana",
    text: "Hi",
    at: "2026-01-01T00:00:00.000Z",
  })),
  ...extra,
});

describe("a comment pin", () => {
  const pins = (threads: WhiteboardCommentThread[]) => {
    render(
      <CommentPins
        threads={threads}
        objectsById={new Map()}
        camera={CAMERA}
        activeThreadId={null}
        onPinClick={vi.fn()}
      />
    );
    return screen.getAllByRole("button").map((b) => b.querySelector("svg")!);
  };

  it("has its count of messages in it, and 99+ past two figures", () => {
    const drawn = pins([thread("a", 1), thread("b", 99), thread("c", 100)]);
    expect(drawn.map((p) => p.textContent)).toEqual(["1", "99", "99+"]);
    // The whole count is in its name, for whoever can't see the pin.
    expect(screen.getByRole("button", { name: /3 of 3 — 100 messages/ })).toBeInTheDocument();
  });

  it("has a tick and no count once it's resolved", () => {
    const [drawn] = pins([thread("a", 4, { resolved: true })]);
    expect(drawn).toHaveAttribute("data-comment-pin", "resolved");
    expect(drawn.textContent).toBe("");
  });
});

describe("a teammate's pointer", () => {
  it("has its tip on the very point they're at", () => {
    const { container } = render(
      <CursorOverlay
        members={[{ id: "sam", name: "Sam", color: "#fb923c", cursor: { x: 120, y: 80 } }]}
        selfId="me"
        camera={CAMERA}
        objectsById={new Map()}
      />
    );
    const pointer = container.querySelector<SVGSVGElement>("[data-remote-pointer]")!;
    const [minX, minY, w] = pointer.getAttribute("viewBox")!.split(" ").map(Number);
    // Drawn 1 to 1, and moved back by just the room its edge takes: 0, 0 is the tip.
    expect(Number(pointer.getAttribute("width"))).toBe(w);
    expect(pointer.style.left).toBe(`${minX}px`);
    expect(pointer.style.top).toBe(`${minY}px`);
    expect(pointer.querySelectorAll("path")[1]).toHaveAttribute("fill", "#fb923c");
  });
});

describe("a person's badge", () => {
  it("keeps their own colour, and says nothing the name beside it doesn't", () => {
    const { container } = render(<PresenceBadge name="ana ruiz" color="#00f0ff" />);
    const badge = container.querySelector("[data-presence-badge]")!;
    expect(badge).toHaveAttribute("aria-hidden", "true");
    expect(badge).toHaveTextContent(/^A$/);
    expect(badge.querySelector('path[fill="#00f0ff"]')).not.toBeNull();
    expect(badge.querySelector("[data-facilitator-star], [data-followed-eye]")).toBeNull();
  });

  it("wears a star when they facilitate and an eye when they're followed", () => {
    const { container } = render(<PresenceBadge name="Ben" color="#a855f7" star followed />);
    expect(container.querySelector("[data-facilitator-star]")).not.toBeNull();
    expect(container.querySelector("[data-followed-eye]")).not.toBeNull();
  });
});

describe("a stamp", () => {
  it("is a sticker on screen and its emoji on paper, where drawings are left out", () => {
    const object = {
      id: "s",
      type: "sticky",
      x: 0,
      y: 0,
      w: 160,
      h: 160,
      z: 1,
      boardId: "b",
      stamps: { ana: { e: ["\u{1F44D}"], at: 1, n: "Ana" } },
    } as unknown as WhiteboardObject;
    const { container } = render(<StampBadges object={object} selfId="me" onStamp={vi.fn()} />);
    expect(container.querySelector("[data-sticker]")).toHaveClass("print:hidden");
    expect(screen.getByText("\u{1F44D}")).toHaveClass("hidden", "print:inline");
    expect(screen.getByRole("button", { name: /1 stamp/ })).toBeInTheDocument();
  });
});

describe("many stamps", () => {
  it("go on in a second row at their object's width, never under the next one", () => {
    const row = (w: number) => {
      const object = { id: "s", type: "sticky", x: 0, y: 0, w, h: 160, z: 1, boardId: "b" };
      const stamps = { ana: { e: ["\u{1F44D}", "\u{2764}\u{FE0F}"], at: 1, n: "Ana" } };
      const { container, unmount } = render(
        <StampBadges object={{ ...object, stamps } as unknown as WhiteboardObject} selfId="me" />
      );
      const { flexWrap, maxWidth } =
        container.querySelector<HTMLElement>("[data-stamps] > div")!.style;
      unmount();
      return [flexWrap, maxWidth];
    };
    expect(row(200)).toEqual(["wrap", "194px"]);
    // A small object still gets two side by side.
    expect(row(60)).toEqual(["wrap", "136px"]);
  });
});

describe("a guest's role", () => {
  it("is its word, with a mark of its own", () => {
    const marks = (["editor", "commenter", "viewer"] as const).map((role) => {
      const { container, unmount } = render(<RoleTag role={role} />);
      expect(container).toHaveTextContent(new RegExp(`^${role}$`));
      const d = container.querySelector("path")!.getAttribute("d");
      unmount();
      return d;
    });
    expect(new Set(marks).size).toBe(3);
  });

  it("stays whole beside a name too long for its row", () => {
    const { container } = render(
      <GuestIdentity truncate name={"Priya ".repeat(20).trim()} color="#f472b6" role="commenter" />
    );
    expect(container.firstElementChild).toHaveClass("min-w-0", "max-w-full");
    expect(container.querySelector("[data-role-tag]")).toHaveClass("shrink-0");
  });
});

describe("a dot vote's sheet", () => {
  beforeEach(() => {
    openBoardSession({ boardId: "b", selfId: "me", anchorOwnerId: "me" });
    startBoardDotVote({ scope: { kind: "board", ids: [] }, budget: 5, stacking: true });
    const voteId = useBoardSessionStore.getState().session?.vote?.id ?? null;
    useDotVoteStore.setState({ voteId, voting: true });
  });
  afterEach(() => {
    act(() => {
      useBoardChromeStore.getState().closeSheet();
      closeBoardSession("b");
      resetDotVoteStoreForTest();
    });
  });

  const sheet = (voted: number, voters: number, left: number) => {
    render(
      <TooltipProvider>
        <DotVoteSheet
          boardId="b"
          canVote
          canEdit
          status={{ voted, voters, left } as never}
          onSortByVotes={vi.fn()}
          onSelectTop={vi.fn()}
        />
      </TooltipProvider>
    );
    act(() => useBoardChromeStore.getState().openSheet("dotVote"));
    return screen.getByTestId("dot-vote-sheet");
  };

  it("draws the dots left and the ones stuck on, and who has voted", () => {
    const drawn = sheet(3, 8, 2);
    const dots = drawn.querySelector('[data-budget-dots="2/5"]')!;
    expect(dots.children).toHaveLength(5);
    // The paint, its rim, and on the three spent a tick.
    expect(Array.from(dots.children).map((d) => d.childElementCount)).toEqual([2, 2, 3, 3, 3]);
    expect(drawn.querySelector('[data-tally="3/8"]')).not.toBeNull();
  });

  it("keeps the dots' row after Done voting, so the button stays under the pointer", () => {
    const drawn = sheet(3, 8, 2);
    const dots = () => drawn.querySelector("[data-budget-dots]")!;
    expect(dots()).toHaveClass("w-full");
    expect(dots()).not.toHaveClass("invisible");
    act(() => useDotVoteStore.setState({ voting: false }));
    expect(screen.getByRole("button", { name: "Vote" }).nextElementSibling).toBe(dots());
    expect(dots()).toHaveClass("invisible");
  });

  it("leaves a crowd to the words, never a full row with some still to vote", () => {
    const drawn = sheet(41, 60, 0);
    expect(drawn).toHaveTextContent("41 of 60 voted");
    expect(drawn.querySelector("[data-tally]")).toBeNull();
  });
});

describe("private writing's sheet", () => {
  afterEach(() => act(() => useBoardChromeStore.getState().closeSheet()));

  it("lays out the hidden notes face down, on a line of their own", () => {
    const at = { boardId: "b", leftHere: 0, leftGone: 0, onDeleteGone: vi.fn() };
    const { rerender, baseElement } = render(<PrivateWritingSheet on hidden={0} {...at} />);
    act(() => useBoardChromeStore.getState().openSheet("privateWriting"));
    expect(baseElement.querySelector("[data-tally]")).toBeNull();
    rerender(<PrivateWritingSheet on hidden={1} {...at} />);
    const notes = baseElement.querySelector('[data-tally="1/1"]');
    expect(notes).toHaveClass("flex");
    expect(notes).not.toHaveClass("inline-flex");
  });
});
