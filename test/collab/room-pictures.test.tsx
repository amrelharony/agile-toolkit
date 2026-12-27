/**
 * What Amr shows beside a live room's own messages: the picture follows the
 * state, someone removed or shut out gets the plain words, and the line that
 * says who the room waits for stays one live region as he comes.
 */

import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { RoomClosedPanel, signedRoomClosedCopy } from "@/components/collab/room-closed-panel";
import { RoomWaitingLine } from "@/components/collab/room-waiting-line";
import { ResultsIntro } from "@/components/collab/vote-room/results-intro";
import { PassScreen } from "@/app/(tools)/planning-poker/facilitator-controls";
import type { Participant } from "@/app/(tools)/planning-poker/types";
import { AMR_BROKEN_LINK } from "@/lib/mascot/pictures/broken-link";
import { AMR_HIDDEN_UNTIL_REVEAL } from "@/lib/mascot/pictures/hidden-until-reveal";
import { AMR_KEPT_PRIVATE } from "@/lib/mascot/pictures/kept-private";
import { AMR_LEFT_ROOM } from "@/lib/mascot/pictures/left-room";
import { AMR_NOBODY_HOSTING } from "@/lib/mascot/pictures/nobody-hosting";
import { AMR_PASS_IT_ON } from "@/lib/mascot/pictures/pass-it-on";
import { AMR_RESULTS_ARE_IN } from "@/lib/mascot/pictures/results-are-in";
import { AMR_THAT_IS_A_WRAP } from "@/lib/mascot/pictures/that-is-a-wrap";
import { AMR_WAITING_FOR_HOST } from "@/lib/mascot/pictures/waiting-for-host";

/** The pictures on screen, each silent for a screen reader. */
function shown(root: ParentNode): (string | null)[] {
  return Array.from(root.querySelectorAll("img"), (img) => {
    expect(img.getAttribute("alt")).toBe("");
    return img.getAttribute("src");
  });
}

describe("a closed room", () => {
  it.each([
    ["ended", null, AMR_THAT_IS_A_WRAP],
    ["ended", "idle", AMR_LEFT_ROOM],
    ["expired", null, AMR_LEFT_ROOM],
    ["left", null, AMR_LEFT_ROOM],
    ["host-left", null, AMR_NOBODY_HOSTING],
    ["no-host", null, AMR_NOBODY_HOSTING],
    ["bad-link", null, AMR_BROKEN_LINK],
  ] as const)("%s (%s) shows its own picture beside the words", (status, reason, picture) => {
    const { container } = render(<RoomClosedPanel {...signedRoomClosedCopy(status, reason)} />);
    expect(shown(container)).toEqual([picture.src]);
    expect(screen.getByRole("heading")).toHaveFocus();
  });

  it.each([
    ["kicked", null],
    ["full", null],
    ["unavailable", null],
    ["unavailable", "refused"],
  ] as const)("%s (%s) keeps to the words", (status, reason) => {
    const { container } = render(<RoomClosedPanel {...signedRoomClosedCopy(status, reason)} />);
    expect(shown(container)).toEqual([]);
    expect(screen.getByRole("heading")).toHaveFocus();
  });
});

describe("the waiting line", () => {
  it("shows him only once the wait is the host's, in the same live region", () => {
    const { container, rerender } = render(
      <RoomWaitingLine waiting={false}>Connecting…</RoomWaitingLine>
    );
    const line = screen.getByRole("status");
    expect(shown(container)).toEqual([]);
    rerender(<RoomWaitingLine waiting>Waiting for the host…</RoomWaitingLine>);
    expect(screen.getByRole("status")).toBe(line);
    expect(line).toHaveTextContent("Waiting for the host…");
    expect(shown(container)).toEqual([AMR_WAITING_FOR_HOST.src]);
  });
});

describe("a round's results", () => {
  it("opens the curtain on a reveal, guards what was withheld, and is plain when saved", () => {
    const { container, rerender } = render(<ResultsIntro amr>Results</ResultsIntro>);
    expect(shown(container)).toEqual([AMR_RESULTS_ARE_IN.src]);
    rerender(
      <ResultsIntro amr withheld>
        Results
      </ResultsIntro>
    );
    expect(shown(container)).toEqual([AMR_KEPT_PRIVATE.src]);
    rerender(<ResultsIntro amr={false}>Results</ResultsIntro>);
    expect(shown(container)).toEqual([]);
  });
});

describe("passing the screen in Planning Poker", () => {
  it("hands the tablet on, then draws the curtain once every vote is in", () => {
    const next = { id: "b", name: "Lee" } as Participant;
    const props = { last: { name: "Priya", voted: true }, onNext: () => {}, onDone: () => {} };
    const { container, rerender } = render(<PassScreen {...props} next={next} />);
    expect(shown(container)).toEqual([AMR_PASS_IT_ON.src]);
    rerender(<PassScreen {...props} next={null} />);
    expect(shown(container)).toEqual([AMR_HIDDEN_UNTIL_REVEAL.src]);
  });
});
