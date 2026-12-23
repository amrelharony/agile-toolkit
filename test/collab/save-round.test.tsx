/**
 * Save round's hook. A vote round is saved once by its id (its totals are
 * frozen once shown). A wall round keeps changing after a save, so the wall
 * passes a `revision`: a change since the save makes the round unsaved
 * again, Save round hands the tool the whole round again, and Undo puts the
 * round back as it stood.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), success: vi.fn(), error: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));

import { useSaveRound, type SaveRound } from "@/components/collab/vote-room/save-round";

interface Round {
  roundId: string;
  closedAt: string;
  posts: string[];
}

const round = (posts: string[], roundId = "r1"): Round => ({
  roundId,
  closedAt: new Date().toISOString(),
  posts,
});
const revision = (r: Round) => JSON.stringify({ ...r, closedAt: null });
const undos = () =>
  toastSpy.mock.calls
    .filter((c) => c[0] === "Saved the round")
    .map((c) => (c[1] as { action: { onClick: () => void } }).action.onClick);

beforeEach(() => toastSpy.mockReset());

describe("useSaveRound without a revision (vote rounds)", () => {
  it("saves a round once by its id, as before", () => {
    const onSave = vi.fn<SaveRound<Round>>(() => () => {});
    const { result } = renderHook(() => useSaveRound(onSave));
    act(() => result.current.save(round(["a"])));
    act(() => result.current.save(round(["a", "b"])));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(result.current.isSaved("r1")).toBe(true);
    expect(result.current.isSavedAsIs(round(["a", "b"]))).toBe(true);
    act(() => undos()[0]());
    expect(result.current.isSaved("r1")).toBe(false);
  });
});

describe("useSaveRound with a revision (wall rounds)", () => {
  it("makes a round unsaved again once it changes, and saves the whole round again", () => {
    const onSave = vi.fn<SaveRound<Round>>(() => undefined);
    const { result } = renderHook(() => useSaveRound(onSave, revision));
    act(() => result.current.save(round(["a"])));
    // Another render's closedAt is no change.
    expect(result.current.isSavedAsIs(round(["a"]))).toBe(true);
    expect(result.current.isSavedAsIs(round(["a", "b"]))).toBe(false);
    expect(result.current.isSaved("r1")).toBe(true);
    act(() => {
      // A double click in one tick stores it once.
      result.current.save(round(["a", "b"]));
      result.current.save(round(["a", "b"]));
    });
    expect(onSave).toHaveBeenCalledTimes(2);
    expect(onSave.mock.calls[1][0].posts).toEqual(["a", "b"]);
    expect(result.current.isSavedAsIs(round(["a", "b"]))).toBe(true);
  });

  it("keeps the earlier save when the tool refuses the save again", () => {
    const onSave = vi.fn<SaveRound<Round>>(() => undefined);
    const { result } = renderHook(() => useSaveRound(onSave, revision));
    act(() => result.current.save(round(["a"])));
    onSave.mockReturnValueOnce(false);
    act(() => result.current.save(round(["a", "b"])));
    expect(result.current.isSavedAsIs(round(["a", "b"]))).toBe(false);
    expect(result.current.isSavedAsIs(round(["a"]))).toBe(true);
  });

  it("Undo of a save again puts the earlier save back; Undo of the first then unsaves the round", () => {
    const taken: string[] = [];
    const onSave = vi.fn<SaveRound<Round>>((r) => () => taken.push(r.posts.join("+")));
    const { result } = renderHook(() => useSaveRound(onSave, revision));
    act(() => result.current.save(round(["a"])));
    act(() => result.current.save(round(["a", "b"])));
    act(() => undos()[1]());
    expect(taken).toEqual(["a+b"]);
    expect(result.current.isSavedAsIs(round(["a"]))).toBe(true);
    expect(result.current.isSavedAsIs(round(["a", "b"]))).toBe(false);
    act(() => undos()[0]());
    expect(taken).toEqual(["a+b", "a"]);
    expect(result.current.isSaved("r1")).toBe(false);
  });

  it("Undo of the first save after a save again leaves the round unsaved", () => {
    const onSave = vi.fn<SaveRound<Round>>(() => () => {});
    const { result } = renderHook(() => useSaveRound(onSave, revision));
    act(() => result.current.save(round(["a"])));
    act(() => result.current.save(round(["a", "b"])));
    act(() => undos()[0]());
    expect(result.current.isSaved("r1")).toBe(false);
    expect(result.current.isSavedAsIs(round(["a", "b"]))).toBe(false);
    // The later Undo, after that, changes nothing.
    act(() => undos()[1]());
    expect(result.current.isSaved("r1")).toBe(false);
  });
});
