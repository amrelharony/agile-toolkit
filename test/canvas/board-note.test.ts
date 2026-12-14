import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import {
  NOTE_ACTION_MS,
  NOTE_MS,
  dismissBoardNote,
  getBoardNote,
  holdBoardNote,
  releaseBoardNote,
  sayBoardNote,
  useBoardNote,
} from "@/app/(tools)/canvas/lib/board-note";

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
    sayBoardNote("Remove from sprint in Sprint Planning");
    sayBoardNote("Live cards lock only with their whole board");
    sayBoardNote("Remove from sprint in Sprint Planning");
    await taskEnds();
    expect(getBoardNote()?.text).toBe(
      "Remove from sprint in Sprint Planning · Live cards lock only with their whole board"
    );
  });

  it("keeps the first action said in the task", async () => {
    const first = { label: "Tidy up instead", name: "Tidy up instead", onClick: vi.fn() };
    const second = { label: "Undo", name: "Undo", onClick: vi.fn() };
    sayBoardNote("Already tidy");
    sayBoardNote("No room to space these out: they overlap", first);
    sayBoardNote("No room to space these across", second);
    await taskEnds();
    expect(getBoardNote()?.action).toBe(first);
    getBoardNote()?.action?.onClick();
    expect(first.onClick).toHaveBeenCalledTimes(1);
    expect(second.onClick).not.toHaveBeenCalled();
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
