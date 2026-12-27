import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

vi.mock("file-saver", () => ({ saveAs: vi.fn() }));

import { saveAs } from "file-saver";
import { StorageHealthBanner } from "@/components/data/storage-health-banner";
import {
  reportStorageWriteFailure,
  reportStorageWriteSuccess,
  unsavedStorageValues,
  useStorageHealth,
} from "@/lib/stores/storage-health";
import { safeJSONStorage } from "@/lib/stores/safe-storage";

beforeEach(() => {
  useStorageHealth.setState({ writeFailed: false, dismissed: false });
});

describe("storage health", () => {
  it("is silent while saving works", () => {
    const { container } = render(<StorageHealthBanner />);
    expect(container).toBeEmptyDOMElement();
  });

  it("raises the banner when a store can't write", () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    safeJSONStorage("test")?.setItem("k", { state: {}, version: 0 });
    setItem.mockRestore();
    expect(useStorageHealth.getState().writeFailed).toBe(true);
  });

  it("offers a backup download and can be dismissed", () => {
    reportStorageWriteFailure("agile-toolkit:retro", "{}");
    render(<StorageHealthBanner />);
    expect(screen.getByRole("alert")).toHaveTextContent("stopped saving");
    fireEvent.click(screen.getByRole("button", { name: /Download backup/ }));
    expect(saveAs).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss storage warning" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("once there is room again", () => {
  const KEYS = ["agile-toolkit:retro", "agile-toolkit:team-mixer", "agile-toolkit:odd"];
  // Every test starts with nothing left unsaved by the ones before.
  beforeEach(() =>
    [...KEYS, ...Array.from(unsavedStorageValues().keys())].forEach((k) =>
      reportStorageWriteSuccess(k)
    )
  );

  it("takes the warning down when everything that failed has been saved, not before", () => {
    reportStorageWriteFailure(KEYS[0], "{}");
    reportStorageWriteFailure(KEYS[1], "{}");
    render(<StorageHealthBanner />);
    expect(screen.getByRole("alert")).toHaveTextContent("stopped saving");

    act(() => reportStorageWriteSuccess(KEYS[0]));
    expect(screen.getByRole("alert")).toHaveTextContent("stopped saving");
    // Another tool's save says nothing about the one still unsaved.
    act(() => reportStorageWriteSuccess("agile-toolkit:something-else"));
    expect(screen.getByRole("alert")).toBeInTheDocument();

    act(() => reportStorageWriteSuccess(KEYS[1]));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(useStorageHealth.getState().writeFailed).toBe(false);
  });

  it("warns again at the next failure, though the last warning was dismissed", () => {
    reportStorageWriteFailure(KEYS[0], "{}");
    render(<StorageHealthBanner />);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss storage warning" }));
    act(() => reportStorageWriteSuccess(KEYS[0]));
    expect(screen.queryByRole("alert")).toBeNull();
    act(() => reportStorageWriteFailure(KEYS[0], "{}"));
    expect(screen.getByRole("alert")).toHaveTextContent("stopped saving");
  });

  it("stays up for a value that couldn't be turned into text until its key is saved", () => {
    reportStorageWriteFailure(KEYS[2], undefined);
    reportStorageWriteSuccess(KEYS[0]);
    expect(useStorageHealth.getState().writeFailed).toBe(true);
    reportStorageWriteSuccess(KEYS[2]);
    expect(useStorageHealth.getState().writeFailed).toBe(false);
  });
});

describe("a page a restore left stopped syncing until it reloads", () => {
  /** A page's own banner and engine: the hold lasts as long as the module does. */
  async function freshPage() {
    vi.resetModules();
    const { StorageHealthBanner: Banner } = await import("@/components/data/storage-health-banner");
    const { syncEngine } = await import("@/lib/sync/engine");
    return { Banner, syncEngine };
  }

  /** What a banner row says, without its buttons. */
  const said = (row: HTMLElement) => row.querySelector("p")?.textContent;

  const HELD =
    "A restore changed your account, so this page has stopped syncing with it. Reload this page before you change anything on it. A change made here now may be lost on the reload, or go to your account over what the restore put there.";

  it("says so at the top of the page from the moment the hold starts, with a way to reload and none to dismiss it", async () => {
    const { Banner, syncEngine } = await freshPage();
    render(<Banner />);
    expect(screen.queryByRole("alert")).toBeNull();

    act(() => syncEngine.holdUntilReload());
    expect(said(screen.getByRole("alert"))).toBe(HELD);
    expect(screen.getByRole("button", { name: "Reload page" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Dismiss/ })).toBeNull();
  });

  it("says it beside a storage warning, which can still be dismissed alone", async () => {
    const { Banner, syncEngine } = await freshPage();
    const health = await import("@/lib/stores/storage-health");
    syncEngine.holdUntilReload();
    health.reportStorageWriteFailure("agile-toolkit:retro", "{}");
    render(<Banner />);
    const [held, notSaving, ...more] = screen.getAllByRole("alert");
    expect(said(held)).toBe(HELD);
    expect(notSaving).toHaveTextContent("This browser stopped saving your work.");
    expect(more).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss storage warning" }));
    expect(said(screen.getByRole("alert"))).toBe(HELD);
  });
});
