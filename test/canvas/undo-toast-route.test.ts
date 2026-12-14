/**
 * The undo's step toast on the board's own route (Canvas round 2, PR 11).
 * /canvas is a quiet route (a ceremony run live with a team), where the
 * notification policy holds an info toast for the next page: the step's
 * toast is of the undo kind, so it shows at once, as the board changes,
 * and closing it never mutes it. The real notify, with sonner mocked.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";

const h = vi.hoisted(() => {
  const shown = (_m: unknown, o?: { id?: string | number }) => o?.id ?? "x";
  const sonner = Object.assign(vi.fn(shown), {
    success: vi.fn(shown),
    error: vi.fn(shown),
    info: vi.fn(shown),
    warning: vi.fn(shown),
    message: vi.fn(shown),
    loading: vi.fn(shown),
    promise: vi.fn(),
    dismiss: vi.fn(),
  });
  return { sonner };
});
vi.mock("sonner", () => ({ toast: h.sonner }));
vi.mock("@/lib/sonification/emit", () => ({ emitFeedback: vi.fn() }));

import {
  __resetNotifyForTests,
  __setPolicyContextForTests,
  pendingCount,
  setNotifyPathname,
} from "@/lib/notify/notify";
import { UNDO_STEP_TOAST_ID, useUndoFeedback } from "@/app/(tools)/canvas/hooks/use-undo-feedback";
import type { UndoOutcome } from "@/app/(tools)/canvas/use-undo-stack";

const kept: UndoOutcome = {
  label: "moved a sticky",
  restored: [],
  kept: [{ id: "a", by: "sam" }],
  changed: true,
};

function sayUndo(outcome: UndoOutcome) {
  const { result } = renderHook(() =>
    useUndoFeedback({
      boardId: "b",
      viewportRef: { current: null },
      size: { w: 800, h: 600 },
      nameOf: (id) => (id === "sam" ? "Sam" : null),
    })
  );
  result.current(outcome, "undo");
}

beforeEach(() => {
  vi.clearAllMocks();
  __resetNotifyForTests();
  __setPolicyContextForTests(null);
  setNotifyPathname("/canvas");
});

describe("the undo's step toast on /canvas", () => {
  it("shows at once, though the board's route is a quiet one", () => {
    sayUndo(kept);
    expect(h.sonner.info).toHaveBeenCalledWith(
      "Undone: moved a sticky · 1 kept: Sam changed it",
      expect.objectContaining({ id: UNDO_STEP_TOAST_ID, duration: 4000 })
    );
    expect(pendingCount()).toBe(0);
  });

  it("is never muted, however often it was closed", () => {
    __setPolicyContextForTests({
      quiet: { quiet: true, reason: "ceremony" },
      mutedKeys: [UNDO_STEP_TOAST_ID],
    });
    sayUndo(kept);
    expect(h.sonner.info).toHaveBeenCalledTimes(1);
  });
});
