import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Audit V3 FLOW-02: a send whose source refused to save its link (a row at
 * its size limit, or an item gone since) still reported success, and left
 * the new item with no link back, so a second send made a duplicate. A
 * store's setLinks now returns false when it refused the write: the send
 * takes its item back, shows no success or Undo, says it couldn't send, and
 * returns nothing.
 */

const undo = vi.hoisted(() => ({ toasts: 0 }));
vi.mock("@/lib/utils/undoable", () => ({
  undoable: (a: { apply: () => void }) => {
    a.apply();
    undo.toasts += 1;
  },
}));
const toastSpy = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));

import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { HandoffLink } from "@/lib/stores/workspace-types";
import { sendHandoff, sendHandoffBatch, type HandoffLinkStore } from "@/lib/handoffs/send";

/** A link store that saves its links, or refuses every write when `refuse` is set. */
function linkStore(refuse = false): HandoffLinkStore & { links: HandoffLink[] } {
  const s = {
    links: [] as HandoffLink[],
    getLinks: () => s.links,
    setLinks: (update: (l: readonly HandoffLink[] | undefined) => HandoffLink[]) => {
      const next = update(s.links);
      if (refuse) return false;
      s.links = next;
    },
  };
  return s;
}

const src = (title: string) => ({ title, sourceRef: { tool: "example-mapping", id: title } });
const stories = () => useWorkspaceStore.getState().stories;

beforeEach(() => {
  undo.toasts = 0;
  toastSpy.error.mockClear();
  useWorkspaceStore.setState({ stories: [] });
});

describe("sendHandoff when the source refuses its link (FLOW-02)", () => {
  it("(control) a store that saves the link sends as before", () => {
    const store = linkStore();
    const link = sendHandoff("backlog-story", src("Checkout"), store);
    expect(link).not.toBeNull();
    expect(stories()).toHaveLength(1);
    expect(store.links).toEqual([link]);
    expect(undo.toasts).toBe(1);
    expect(toastSpy.error).not.toHaveBeenCalled();
  });

  it("takes the new item back and says it couldn't send, with no success", () => {
    const store = linkStore(true);
    expect(sendHandoff("backlog-story", src("Checkout"), store)).toBeNull();
    expect(stories()).toHaveLength(0);
    expect(store.links).toEqual([]);
    expect(undo.toasts).toBe(0);
    expect(toastSpy.error).toHaveBeenCalledTimes(1);
    expect(toastSpy.error).toHaveBeenCalledWith("Couldn't send “Checkout”", {
      description:
        "It couldn't keep a link to the new item (it may be at its size limit, or gone), so nothing was made.",
    });

    // A second try makes no duplicate either.
    expect(sendHandoff("backlog-story", src("Checkout"), store)).toBeNull();
    expect(stories()).toHaveLength(0);
  });
});

describe("sendHandoffBatch when a source refuses its link (FLOW-02)", () => {
  it("takes back every item it made and says it couldn't send", () => {
    const ok = linkStore();
    const refusing = linkStore(true);
    const sent = sendHandoffBatch("backlog-story", [
      { src: src("Pay by card"), links: ok },
      { src: src("Pay by voucher"), links: refusing },
    ]);
    expect(sent).toEqual([]);
    expect(stories()).toHaveLength(0);
    expect(ok.links).toEqual([]);
    expect(undo.toasts).toBe(0);
    expect(toastSpy.error).toHaveBeenCalledTimes(1);
    expect(toastSpy.error.mock.calls[0][0]).toBe("Couldn't send 2 items");
  });
});
