import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

vi.mock("file-saver", () => ({ saveAs: vi.fn() }));

import { saveAs } from "file-saver";
import { StorageHealthBanner } from "@/components/data/storage-health-banner";
import { reportStorageWriteFailure, useStorageHealth } from "@/lib/stores/storage-health";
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
    "A restore changed your account, so this page has stopped syncing with it. Reload this page before you change anything on it. On the reload, your account's copy replaces changes made here, except workspace items added or edited here: those go to your account, over what the restore put there.";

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
