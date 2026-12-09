/**
 * The presence chips' room. The board viewport is its own stacking
 * context (`isolate`), so the chips (inside it) paint under the stage's
 * board toolbar wherever the two meet; on a tablet that hid Bring all and
 * the peer chips. The chips publish the room they take from the stage's
 * right edge, and the toolbar stops short of it (board-toolbar-phone has
 * its classes).
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import {
  PRESENCE_ROOM_GAP_PX,
  PRESENCE_ROOM_VAR,
  PresenceChips,
} from "@/app/(tools)/canvas/components/canvas-overlays";

const STAGE = { left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 };
let cluster = { left: 612, top: 12, right: 788, bottom: 38, width: 176, height: 26 };

let restoreRect: () => void;
beforeEach(() => {
  const original = HTMLElement.prototype.getBoundingClientRect;
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    const box = this.classList.contains("board-stage")
      ? STAGE
      : this.querySelector("[aria-label='Spotlight']")
        ? cluster
        : { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
    return { ...box, x: box.left, y: box.top, toJSON: () => box } as DOMRect;
  };
  restoreRect = () => {
    HTMLElement.prototype.getBoundingClientRect = original;
  };
});
afterEach(() => {
  cleanup();
  restoreRect();
  cluster = { left: 612, top: 12, right: 788, bottom: 38, width: 176, height: 26 };
});

const noop = () => {};
function Board({ members }: { members: { id: string; name: string; color: string }[] }) {
  return (
    <div className="board-stage" data-testid="stage">
      <div className="relative isolate">
        <PresenceChips
          members={members}
          selfId="me"
          followUserId={null}
          setFollowUserId={noop}
          camera={{ x: 0, y: 0, zoom: 1 }}
          size={{ w: 800, h: 600 }}
          broadcastFocus={noop}
          selectionBbox={null}
          selection={[]}
          logActivity={noop}
        />
      </div>
    </div>
  );
}

const ME = { id: "me", name: "Me", color: "#fff" };
const SAM = { id: "sam", name: "Sam", color: "#f80" };
const room = (stage: HTMLElement) => stage.style.getPropertyValue(PRESENCE_ROOM_VAR);

describe("the presence chips' room", () => {
  it("is set on the stage while they show: from their left edge to its right one, plus a gap", () => {
    const { getByTestId } = render(<Board members={[ME, SAM]} />);
    expect(room(getByTestId("stage"))).toBe(`${800 - 612 + PRESENCE_ROOM_GAP_PX}px`);
  });

  it("matches the variable the toolbar's classes read", () => {
    expect(PRESENCE_ROOM_VAR).toBe("--board-presence-room");
  });

  it("is unset with no one there, and when they go", () => {
    const { getByTestId, rerender, unmount } = render(<Board members={[]} />);
    const stage = getByTestId("stage");
    expect(room(stage)).toBe("");
    rerender(<Board members={[ME, SAM]} />);
    expect(room(stage)).not.toBe("");
    rerender(<Board members={[]} />);
    expect(room(stage)).toBe("");
    rerender(<Board members={[ME, SAM]} />);
    unmount();
    expect(room(stage)).toBe("");
  });

  it("is unset while CSS hides them (no box)", () => {
    cluster = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
    const { getByTestId } = render(<Board members={[ME, SAM]} />);
    expect(room(getByTestId("stage"))).toBe("");
  });

  it("follows a window resize", () => {
    const { getByTestId } = render(<Board members={[ME, SAM]} />);
    cluster = { ...cluster, left: 500, width: 288 };
    window.dispatchEvent(new Event("resize"));
    expect(room(getByTestId("stage"))).toBe(`${800 - 500 + PRESENCE_ROOM_GAP_PX}px`);
  });
});
