/**
 * useCloseWatcher: Back (and an Escape nothing else took) closes a surface
 * through the browser's CloseWatcher while it's open. One watcher per
 * opening, destroyed as it closes; a new onClose each render doesn't make
 * a new watcher (that would put it on top of newer ones). Where there's no
 * CloseWatcher it does nothing.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { useCloseWatcher } from "@/lib/layout/use-close-watcher";
import { closeWatcherCtor, watchClose } from "@/lib/layout/close-watcher";

type Fake = { onclose: ((e: Event) => void) | null; destroy: ReturnType<typeof vi.fn> };

function installCloseWatcher(opts: { throws?: boolean } = {}) {
  const made: Fake[] = [];
  class FakeCloseWatcher {
    onclose: ((e: Event) => void) | null = null;
    destroy = vi.fn();
    constructor() {
      // Chrome throws when a page makes watchers without a user activation
      // past its allowance; the helper treats that as no watcher.
      if (opts.throws) throw new Error("NotAllowedError");
      made.push(this as unknown as Fake);
    }
  }
  (window as { CloseWatcher?: unknown }).CloseWatcher = FakeCloseWatcher;
  return made;
}

afterEach(() => {
  delete (window as { CloseWatcher?: unknown }).CloseWatcher;
});

describe("closeWatcherCtor / watchClose", () => {
  it("finds the browser's CloseWatcher, or null where there is none", () => {
    expect(closeWatcherCtor()).toBeNull();
    installCloseWatcher();
    expect(closeWatcherCtor()).toBe((window as { CloseWatcher?: unknown }).CloseWatcher);
  });

  it("returns null when the watcher can't be made", () => {
    installCloseWatcher({ throws: true });
    expect(watchClose(closeWatcherCtor()!, () => {})).toBeNull();
  });
});

describe("useCloseWatcher", () => {
  it("makes a watcher while active, whose close calls the latest onClose", () => {
    const made = installCloseWatcher();
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = renderHook(({ active, onClose }) => useCloseWatcher(active, onClose), {
      initialProps: { active: true, onClose: first },
    });
    expect(made).toHaveLength(1);
    // A new function on a later render: the same watcher, the new handler.
    rerender({ active: true, onClose: second });
    expect(made).toHaveLength(1);
    made[0].onclose?.(new Event("close"));
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("destroys the watcher as the surface closes or unmounts", () => {
    const made = installCloseWatcher();
    const onClose = vi.fn();
    const { rerender, unmount } = renderHook(({ active }) => useCloseWatcher(active, onClose), {
      initialProps: { active: true },
    });
    rerender({ active: false });
    expect(made[0].destroy).toHaveBeenCalledTimes(1);
    // Opening again makes a fresh one, on top of any made meanwhile.
    rerender({ active: true });
    expect(made).toHaveLength(2);
    unmount();
    expect(made[1].destroy).toHaveBeenCalledTimes(1);
  });

  it("makes nothing while inactive", () => {
    const made = installCloseWatcher();
    renderHook(() => useCloseWatcher(false, vi.fn()));
    expect(made).toHaveLength(0);
  });

  it("does nothing where the browser has no CloseWatcher", () => {
    const onClose = vi.fn();
    const { unmount } = renderHook(() => useCloseWatcher(true, onClose));
    unmount();
    expect(onClose).not.toHaveBeenCalled();
  });
});
