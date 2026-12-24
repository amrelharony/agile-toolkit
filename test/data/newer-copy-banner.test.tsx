import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

/**
 * Audit V3 DATA-09 (review follow-up): the notice that this browser held a
 * copy saved by a newer version. It used to be a toast fired while the
 * workspace loaded, before the page's toaster listened, so it was dropped
 * and never seen. It is now the shell's banner, read from the store after
 * mount, so a workspace that loaded first still shows it. It says the copy
 * is kept aside (or that there was no room) and offers it as a download, and
 * never that changes aren't saved: they are.
 *
 * The kept copy is offered on every later load too, until it's discarded
 * (with Undo): the first fix offered it only on the load that found it, so
 * after a reload it sat in storage unseen, out of backups and taking room.
 */

vi.mock("file-saver", () => ({ saveAs: vi.fn() }));
vi.mock("@/lib/utils/undoable", () => ({
  undoable: vi.fn((action: { apply: () => void }) => {
    action.apply();
    return 1;
  }),
}));

import { act, type ComponentType } from "react";
import { saveAs } from "file-saver";
import { NewerCopyBanner } from "@/components/data/newer-copy-banner";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { useNewerCopy } from "@/lib/stores/newer-copy";
import type { UndoableAction } from "@/lib/utils/undoable";
import { CAIRO_NEW_YEAR, NEW_YORK_EVENING, inZone } from "../utils/in-zone";

const KEY = "agile-toolkit:workspace";
const SIDE = `${KEY}:newer-copy`;
const saved = (version: number, state: Record<string, unknown>) =>
  JSON.stringify({ state, version });
const blobText = (blob: Blob) =>
  new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(blob);
  });

/** A reload: the modules load again, the workspace with them. */
async function reload() {
  vi.resetModules();
  const { NewerCopyBanner: Banner } = await import("@/components/data/newer-copy-banner");
  const { useWorkspaceStore: store } = await import("@/lib/stores/workspace-store");
  const { undoable } = await import("@/lib/utils/undoable");
  await store.persist.rehydrate();
  return { Banner: Banner as ComponentType, undoable: vi.mocked(undoable) };
}

beforeEach(async () => {
  localStorage.clear();
  await useWorkspaceStore.persist.rehydrate();
  localStorage.clear();
  useNewerCopy.setState({ found: null, dismissed: false });
  vi.mocked(saveAs).mockClear();
});

describe("the newer copy notice (DATA-09)", () => {
  it("shows after a load that ran before it mounted, and downloads the copy as saved", async () => {
    const newer = saved(2, { teamName: "Future", stories: [] });
    localStorage.setItem(KEY, newer);
    await useWorkspaceStore.persist.rehydrate(); // before the shell mounts

    render(<NewerCopyBanner />);
    const notice = screen.getByRole("status");
    expect(notice).toHaveTextContent(
      "This browser held a copy saved by a newer version of the app. It's kept aside until you discard it, and you can download it. Changes here save over the copy in use."
    );
    expect(notice).not.toHaveTextContent(/aren't saved|reload the page to get/i);

    fireEvent.click(screen.getByRole("button", { name: "Download the newer copy" }));
    expect(saveAs).toHaveBeenCalledTimes(1);
    const [blob, name] = vi.mocked(saveAs).mock.calls[0] as [Blob, string];
    expect(name).toMatch(/^agile-toolkit-newer-copy-\d{4}-\d{2}-\d{2}\.json$/);
    expect(await blobText(blob)).toBe(newer);
    // Downloading it leaves it kept aside.
    expect(localStorage.getItem(SIDE)).toBe(newer);

    fireEvent.click(screen.getByRole("button", { name: "Dismiss the newer copy notice" }));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("offers the kept copy again after a reload, until it's discarded, with Undo", async () => {
    const newer = saved(2, { teamName: "Future", stories: [] });
    localStorage.setItem(KEY, newer);
    await useWorkspaceStore.persist.rehydrate(); // the load that finds it
    expect(JSON.parse(localStorage.getItem(KEY) ?? "null")?.version).toBe(1);

    // The next load finds the copy in use at this build's version: only the
    // kept copy is newer, and it is offered again.
    let page = await reload();
    let view = render(<page.Banner />);
    const notice = screen.getByRole("status");
    expect(notice).toHaveTextContent(
      "A copy saved by a newer version of the app is kept aside in this browser. Download it or discard it."
    );
    expect(notice).not.toHaveTextContent(/held/);
    // Closing the notice closes it for this load only.
    fireEvent.click(screen.getByRole("button", { name: "Dismiss the newer copy notice" }));
    expect(screen.queryByRole("status")).toBeNull();
    view.unmount();

    page = await reload();
    view = render(<page.Banner />);
    expect(screen.getByRole("status")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Discard the newer copy" }));
    expect(localStorage.getItem(SIDE)).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();

    // Undo puts it back, notice and all.
    expect(page.undoable).toHaveBeenCalledTimes(1);
    const action = page.undoable.mock.calls[0][0] as UndoableAction;
    expect(action.label).toBe("Discarded the newer copy");
    act(() => action.revert());
    expect(localStorage.getItem(SIDE)).toBe(newer);
    expect(screen.getByRole("status")).toBeInTheDocument();

    // Discarded for good, a reload offers nothing.
    fireEvent.click(screen.getByRole("button", { name: "Discard the newer copy" }));
    view.unmount();
    page = await reload();
    render(<page.Banner />);
    expect(screen.queryByRole("status")).toBeNull();
    expect(localStorage.getItem(SIDE)).toBeNull();
  });

  it("says when there was no room to keep it aside, and still downloads it", async () => {
    localStorage.setItem("agile-toolkit:filler", "x".repeat(2_355_000));
    const newer = saved(2, { teamName: "Future", notes: "n".repeat(5_000), stories: [] });
    localStorage.setItem(KEY, newer);
    await useWorkspaceStore.persist.rehydrate();

    render(<NewerCopyBanner />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "There wasn't room to keep it aside, so download it before you reload."
    );
    // Nothing is kept to discard.
    expect(screen.queryByRole("button", { name: "Discard the newer copy" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Download the newer copy" }));
    const [blob] = vi.mocked(saveAs).mock.calls[0] as [Blob, string];
    expect(await blobText(blob)).toBe(newer);
  });

  it("(control) shows nothing for a current copy", async () => {
    localStorage.setItem(KEY, saved(1, { teamName: "Current", stories: [] }));
    await useWorkspaceStore.persist.rehydrate();
    render(<NewerCopyBanner />);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it.each([
    ["Africa/Cairo", CAIRO_NEW_YEAR, "2027-01-01"],
    ["America/New_York", NEW_YORK_EVENING, "2026-12-24"],
  ])("names the download with today's date in %s", (zone, now, day) =>
    inZone(zone, async () => {
      vi.useFakeTimers({ toFake: ["Date"], now: new Date(now) });
      try {
        localStorage.setItem(KEY, saved(2, { teamName: "Future", stories: [] }));
        await useWorkspaceStore.persist.rehydrate();
        render(<NewerCopyBanner />);
        fireEvent.click(screen.getByRole("button", { name: "Download the newer copy" }));
        expect(saveAs).toHaveBeenCalledWith(
          expect.anything(),
          `agile-toolkit-newer-copy-${day}.json`
        );
      } finally {
        vi.useRealTimers();
      }
    })
  );
});
