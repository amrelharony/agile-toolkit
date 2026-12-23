import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import {
  NOTE_ACTION_MS,
  NOTE_LINE_CHARS,
  NOTE_MS,
  NOTE_NAME_MAX,
  dismissBoardNote,
  getBoardNote,
  holdBoardNote,
  noteFits,
  noteLines,
  noteName,
  releaseBoardNote,
  sayBoardNote,
  useBoardNote,
} from "@/app/(tools)/canvas/lib/board-note";
import { keptLockedNote } from "@/app/(tools)/canvas/lib/locked-background";
import { keptLiveNote } from "@/app/(tools)/canvas/lib/live-boards";

/**
 * The board's notes (lib/board-note, canvas round 2): what a press did to
 * the board, or why it did nothing, said in the board's status slot
 * rather than a toast, which /canvas (a quiet route) holds until the
 * visitor leaves the page. Notes said in one task are one line; each shows
 * for a few seconds, a newer one in its place.
 */

/** The task ends: what it said shows. */
const taskEnds = () => Promise.resolve();

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  dismissBoardNote();
  vi.useRealTimers();
});

describe("a board note", () => {
  it("shows once the task that said it ends", async () => {
    sayBoardNote("Already tidy");
    expect(getBoardNote()).toBeNull();
    await taskEnds();
    expect(getBoardNote()).toEqual({ text: "Already tidy", seq: expect.any(Number) });
  });

  it("is a new note each time, the same words too", async () => {
    sayBoardNote("Already tidy");
    await taskEnds();
    const first = getBoardNote()!;
    sayBoardNote("Already tidy");
    await taskEnds();
    const again = getBoardNote()!;
    // Tidy pressed twice: the board's live region says it twice.
    expect(again.text).toBe(first.text);
    expect(again).not.toBe(first);
    expect(again.seq).toBeGreaterThan(first.seq);
  });

  it("joins what one task says into one line, each text once", async () => {
    sayBoardNote(keptLockedNote(2));
    sayBoardNote("Already tidy");
    sayBoardNote(keptLockedNote(2));
    await taskEnds();
    expect(getBoardNote()?.text).toBe("Kept 2 locked · Already tidy");
  });

  it("says what doesn't fit two lines beside it as the next note, never a clamped line (PR 17)", async () => {
    // Delete with locked and live cards among the selection: on one line
    // it took three on a 320 px phone, and the slot cut its end.
    sayBoardNote(keptLockedNote(12));
    sayBoardNote("Kept 3 being edited by a teammate");
    sayBoardNote(keptLiveNote("sprint"));
    const kept = "Kept 12 locked · Kept 3 being edited by a teammate";
    expect(noteFits(kept)).toBe(true);
    expect(noteFits(`${kept} · ${keptLiveNote("sprint")}`)).toBe(false);
    await taskEnds();
    const first = getBoardNote()!;
    expect(first.text).toBe(kept);
    vi.advanceTimersByTime(NOTE_MS);
    // A note of its own: the board's live region says it as it shows.
    const next = getBoardNote()!;
    expect(next.text).toBe("Remove from sprint in Sprint Planning");
    expect(next.seq).toBeGreaterThan(first.seq);
    vi.advanceTimersByTime(NOTE_MS);
    expect(getBoardNote()).toBeNull();
  });

  it("shows the next as the one before is put away with its OK", async () => {
    sayBoardNote("Remove from sprint in Sprint Planning");
    sayBoardNote("Live cards lock only with their whole board");
    await taskEnds();
    dismissBoardNote(getBoardNote()!);
    expect(getBoardNote()?.text).toBe("Live cards lock only with their whole board");
    dismissBoardNote(getBoardNote()!);
    expect(getBoardNote()).toBeNull();
  });

  it("drops what waits as a newer note comes, or the board goes", async () => {
    sayBoardNote(keptLockedNote(12));
    sayBoardNote(keptLiveNote("story-map"));
    await taskEnds();
    sayBoardNote("Already tidy");
    await taskEnds();
    expect(getBoardNote()?.text).toBe("Already tidy");
    vi.advanceTimersByTime(NOTE_MS);
    expect(getBoardNote()).toBeNull();
    sayBoardNote(keptLockedNote(12));
    sayBoardNote(keptLiveNote("story-map"));
    await taskEnds();
    dismissBoardNote();
    expect(getBoardNote()).toBeNull();
    vi.advanceTimersByTime(NOTE_ACTION_MS);
    expect(getBoardNote()).toBeNull();
    // An action that says a note of its own as its note goes: that one.
    sayBoardNote(keptLockedNote(12));
    sayBoardNote(keptLiveNote("story-map"));
    await taskEnds();
    const pressed = getBoardNote()!;
    sayBoardNote("Already tidy");
    dismissBoardNote(pressed);
    await taskEnds();
    expect(getBoardNote()?.text).toBe("Already tidy");
    vi.advanceTimersByTime(NOTE_MS);
    expect(getBoardNote()).toBeNull();
  });

  it("keeps each action with its words: the first said of those that show together", async () => {
    const first = { label: "Tidy up instead", name: "Tidy up instead", onClick: vi.fn() };
    const second = { label: "Undo", name: "Undo", onClick: vi.fn() };
    sayBoardNote("Already tidy");
    sayBoardNote("No room to space these down", first);
    sayBoardNote("No room to space these across", second);
    await taskEnds();
    expect(getBoardNote()?.text).toBe("Already tidy · No room to space these down");
    expect(getBoardNote()?.action).toBe(first);
    getBoardNote()?.action?.onClick();
    expect(first.onClick).toHaveBeenCalledTimes(1);
    expect(second.onClick).not.toHaveBeenCalled();
    // The second action's words come next, with it.
    vi.advanceTimersByTime(NOTE_ACTION_MS);
    expect(getBoardNote()?.text).toBe("No room to space these across");
    expect(getBoardNote()?.action).toBe(second);
  });

  it("shows for NOTE_MS, or NOTE_ACTION_MS with an action to press", async () => {
    sayBoardNote("Already tidy");
    await taskEnds();
    vi.advanceTimersByTime(NOTE_MS - 1);
    expect(getBoardNote()?.text).toBe("Already tidy");
    vi.advanceTimersByTime(1);
    expect(getBoardNote()).toBeNull();

    sayBoardNote("No room to space these down", {
      label: "Tidy up instead",
      name: "Tidy up instead",
      onClick: () => {},
    });
    await taskEnds();
    vi.advanceTimersByTime(NOTE_MS);
    expect(getBoardNote()?.text).toBe("No room to space these down");
    vi.advanceTimersByTime(NOTE_ACTION_MS - NOTE_MS);
    expect(getBoardNote()).toBeNull();
    expect(NOTE_MS).toBe(5000);
    expect(NOTE_ACTION_MS).toBe(8000);
  });

  it("gives way to a newer note, which starts the clock again", async () => {
    sayBoardNote("Already tidy");
    await taskEnds();
    vi.advanceTimersByTime(3000);
    sayBoardNote("Already evenly spaced");
    await taskEnds();
    expect(getBoardNote()?.text).toBe("Already evenly spaced");
    // The first note's clock would have run out by now; the second's hasn't.
    vi.advanceTimersByTime(3000);
    expect(getBoardNote()?.text).toBe("Already evenly spaced");
    vi.advanceTimersByTime(NOTE_MS - 3000);
    expect(getBoardNote()).toBeNull();
  });

  it("stays while held, then runs on with the time it had left", async () => {
    sayBoardNote("No room to space these down", {
      label: "Tidy up instead",
      name: "Tidy up instead",
      onClick: () => {},
    });
    await taskEnds();
    vi.advanceTimersByTime(3000);
    // The pointer on the slot, or focus on its button: the clock stops.
    holdBoardNote();
    vi.advanceTimersByTime(NOTE_ACTION_MS * 2);
    expect(getBoardNote()?.text).toBe("No room to space these down");
    releaseBoardNote();
    vi.advanceTimersByTime(NOTE_ACTION_MS - 3000 - 1);
    expect(getBoardNote()?.text).toBe("No room to space these down");
    vi.advanceTimersByTime(1);
    expect(getBoardNote()).toBeNull();
  });

  it("starts a newer note's own clock while the last one is held", async () => {
    sayBoardNote("Already tidy");
    await taskEnds();
    holdBoardNote();
    sayBoardNote("Already evenly spaced");
    await taskEnds();
    vi.advanceTimersByTime(NOTE_MS);
    expect(getBoardNote()).toBeNull();
    // A release with nothing held changes nothing.
    releaseBoardNote();
    expect(getBoardNote()).toBeNull();
  });

  it("goes when dismissed, and so does one said but not yet shown", async () => {
    sayBoardNote("Already tidy");
    await taskEnds();
    dismissBoardNote();
    expect(getBoardNote()).toBeNull();
    // Said, then the board went in the same task: it never shows.
    sayBoardNote("Already evenly spaced");
    dismissBoardNote();
    await taskEnds();
    expect(getBoardNote()).toBeNull();
    // And a dismissed note's clock is stopped: nothing comes or goes later.
    vi.advanceTimersByTime(NOTE_ACTION_MS);
    expect(getBoardNote()).toBeNull();
  });

  it("dismisses a given note only while it still shows", async () => {
    sayBoardNote("No room to space these out: they overlap");
    await taskEnds();
    const pressed = getBoardNote()!;
    // Its action said a note of its own, which took its place.
    sayBoardNote("Already tidy");
    await taskEnds();
    dismissBoardNote(pressed);
    expect(getBoardNote()?.text).toBe("Already tidy");
    dismissBoardNote(getBoardNote()!);
    expect(getBoardNote()).toBeNull();
  });

  it("re-renders the board as notes come and go", async () => {
    const { result } = renderHook(() => useBoardNote());
    expect(result.current).toBeNull();
    await act(async () => {
      sayBoardNote("Nothing to tidy");
      await taskEnds();
    });
    expect(result.current?.text).toBe("Nothing to tidy");
    act(() => {
      vi.advanceTimersByTime(NOTE_MS);
    });
    expect(result.current).toBeNull();
  });
});

describe("a note's fit on a 320 px phone", () => {
  it("counts the lines a note wraps to, 39 characters a line, broken at spaces", () => {
    expect(NOTE_LINE_CHARS).toBe(39);
    expect(noteLines("Nothing to tidy: a group moves as one")).toBe(1);
    expect(noteLines("Someone wrote in it first: yours is a new note")).toBe(2);
    // A word longer than a line breaks inside it (break-words).
    expect(noteLines("x".repeat(50))).toBe(2);
    expect(noteLines("Undone · 1 kept: " + "y".repeat(50))).toBe(3);
    expect(noteFits("Kept 2 locked · Already tidy")).toBe(true);
    expect(noteFits("z ".repeat(60))).toBe(false);
  });

  it("cuts a teammate's long name short with an ellipsis", () => {
    expect(NOTE_NAME_MAX).toBe(10);
    expect(noteName("Sam")).toBe("Sam");
    expect(noteName("Alexandria")).toBe("Alexandria");
    expect(noteName("Alexandra Montgomery-Smith")).toBe("Alexandra…");
    // Never an ellipsis after a space, nor half a character.
    expect(noteName("Mary Ann Lee")).toBe("Mary Ann…");
    expect(noteName("Jo Ann Smithers")).toBe("Jo Ann Sm…");
    expect(noteName("Zoë 🦊🦊🦊🦊🦊🦊🦊")).toBe("Zoë 🦊🦊🦊🦊🦊…");
  });
});
