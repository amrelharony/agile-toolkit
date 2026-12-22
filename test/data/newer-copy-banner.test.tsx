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
 */

vi.mock("file-saver", () => ({ saveAs: vi.fn() }));

import { saveAs } from "file-saver";
import { NewerCopyBanner } from "@/components/data/newer-copy-banner";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { useNewerCopy } from "@/lib/stores/newer-copy";

const KEY = "agile-toolkit:workspace";
const saved = (version: number, state: Record<string, unknown>) =>
  JSON.stringify({ state, version });
const blobText = (blob: Blob) =>
  new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(blob);
  });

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
      "This browser held a copy saved by a newer version of the app. It's kept aside, and you can download it. Changes here save over the copy in use."
    );
    expect(notice).not.toHaveTextContent(/aren't saved|reload the page to get/i);

    fireEvent.click(screen.getByRole("button", { name: "Download the newer copy" }));
    expect(saveAs).toHaveBeenCalledTimes(1);
    const [blob, name] = vi.mocked(saveAs).mock.calls[0] as [Blob, string];
    expect(name).toMatch(/^agile-toolkit-newer-copy-\d{4}-\d{2}-\d{2}\.json$/);
    expect(await blobText(blob)).toBe(newer);

    fireEvent.click(screen.getByRole("button", { name: "Dismiss the newer copy notice" }));
    expect(screen.queryByRole("status")).toBeNull();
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
});
