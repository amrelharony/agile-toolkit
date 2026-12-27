import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * "Not undone: …" answers a press of Undo, so it shows at once. As a plain
 * toast it waited for Focus, quiet hours, a dialog or a ceremony to end, and
 * the button seemed to do nothing.
 */

const sonner = vi.hoisted(() => {
  const show = () => vi.fn((_m: unknown, o?: { id?: string | number }) => o?.id ?? "x");
  return Object.assign(show(), {
    success: show(),
    error: show(),
    info: show(),
    warning: show(),
    message: show(),
    loading: show(),
    promise: vi.fn(),
    dismiss: vi.fn(),
  });
});
vi.mock("sonner", () => ({ toast: sonner }));
vi.mock("@/lib/sonification/emit", () => ({ emitFeedback: vi.fn() }));

import { __resetNotifyForTests, __setPolicyContextForTests } from "@/lib/notify/notify";
import type { PolicyContext } from "@/lib/notify/types";
import { toast } from "@/lib/utils/toast";
import { undoNote } from "@/lib/utils/undo-note";

const CALM: Partial<PolicyContext> = {
  quiet: { quiet: false, reason: null },
  dialogOpen: false,
  typing: false,
  phone: false,
  touch: false,
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  __resetNotifyForTests();
});
afterEach(() => {
  __resetNotifyForTests();
  vi.useRealTimers();
});

describe("undoNote", () => {
  it.each([
    ["a ceremony", { quiet: { quiet: true, reason: "ceremony" } }],
    ["an open dialog", { dialogOpen: true }],
  ] as [string, Partial<PolicyContext>][])("shows at once during %s", (_when, over) => {
    __setPolicyContextForTests({ ...CALM, ...over });
    toast("Saved nothing");
    expect(sonner).not.toHaveBeenCalled();
    undoNote("Not undone: the vote changed again since.");
    expect(sonner.mock.calls.map(([m]) => m)).toEqual([
      "Not undone: the vote changed again since.",
    ]);
  });
});
