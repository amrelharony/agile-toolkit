import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

// Owner state comes from useAuthOptional (via useOwnerState).
const h = vi.hoisted(() => ({
  auth: null as { status: string; user: { id: string } | null; error?: string } | null,
  toAccount: vi.fn(),
  remember: vi.fn(),
  announced: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => h.auth,
}));

vi.mock("@/lib/utils/toast", async (importOriginal) => {
  const { toast } = await importOriginal<typeof import("@/lib/utils/toast")>();
  return { toast: Object.assign(toast, { error: h.toastError }) };
});

// The account side has its own tests (test/sync/owner-restore.test.ts).
vi.mock("@/lib/sync/restore-account", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/sync/restore-account")>()),
  restoreBackupToAccount: h.toAccount,
  rememberRestoredEntities: h.remember,
}));

vi.mock("@/lib/data/backup-meta", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/data/backup-meta")>()),
  announceRestored: h.announced,
}));

import { YourDataDialog } from "@/components/data/your-data-dialog";
import { syncEngine } from "@/lib/sync/engine";
import { useOwnerSyncGateStore } from "@/lib/sync/owner-sync-gate";
import { AMR_BACKUP } from "@/lib/mascot/pictures/backup";
import { AMR_KEEP_SAFE } from "@/lib/mascot/pictures/keep-safe";
import { AMR_WRONG_FIT } from "@/lib/mascot/pictures/wrong-fit";
import {
  PAGE_SYNC_HELD,
  RESTORE_ALREADY_IN_ACCOUNT,
  RESTORE_HELD,
  RESTORE_NOT_RESENT,
  RESTORE_PARTLY,
  RESTORE_UNREADABLE,
} from "@/lib/sync/restore-account";

/** Said with every message, and on its own, in a page a restore left stopped until the reload. */
const HELD =
  "Reload this page before you change anything on it. A change made here now may be lost on the reload, or go to your account over what the restore put there.";
/** The owner's description there, instead of saying the work syncs. */
const PAGE_HELD = "A restore changed your account, so this page has stopped syncing with it.";

const COUNTS =
  "The comics and kudos pages do send anonymous counts: which printed piece brought you there, if any, and on a weekly story whether you opened and finished it, roughly how long you read, and your answers, love, share, retro hand-off or click on its tool.";
const COUNTS_ANON = "Those counts don't say who you are.";

function description(): string {
  render(<YourDataDialog open onOpenChange={() => {}} />);
  const dialog = screen.getByRole("dialog", { name: "Your data" });
  const id = dialog.getAttribute("aria-describedby");
  return document.getElementById(id ?? "")?.textContent ?? "";
}

const ROOMS =
  "If you start or join a live room, what you type there passes through our realtime provider (Supabase) to everyone with the link, and we don't store it.";
const AI =
  "If you press Ask Amr in a tool, what you type and the tool content you choose or Amr reads to answer are sent to write the reply, and the site keeps only a daily count of AI uses. A tool sends nothing until you press Ask Amr.";

// What the dialog tells a visitor must stay true when live rooms or visitor AI
// are on: both send what the visitor types off this browser.
describe("YourDataDialog: what a visitor is told", () => {
  beforeEach(() => {
    h.auth = null;
    vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("with live rooms and visitor AI both off, says nothing is sent to the servers", () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "");
    expect(description()).toBe(
      `Everything you make in the toolkit is saved in this browser only, and none of it is sent to our servers. ${COUNTS} None of it says who you are.`
    );
  });

  it("with visitor AI on, names the Ask Amr buttons and drops the absolute", () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "1");
    const text = description();
    expect(text).toBe(
      `Everything you make in the toolkit is saved in this browser only. ${AI} ${COUNTS} ${COUNTS_ANON}`
    );
    expect(text).not.toContain("none of it is sent to our servers");
  });

  it("with live rooms on and visitor AI off, names the rooms and drops the absolute", () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "");
    vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "1");
    const text = description();
    expect(text).toBe(
      `Everything you make in the toolkit is saved in this browser only. ${ROOMS} ${COUNTS} ${COUNTS_ANON}`
    );
    expect(text).not.toContain("none of it is sent to our servers");
  });

  it("with both on, names the rooms and then the Ask Amr buttons", () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "1");
    vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "1");
    expect(description()).toBe(
      `Everything you make in the toolkit is saved in this browser only. ${ROOMS} ${AI} ${COUNTS} ${COUNTS_ANON}`
    );
  });

  it("says that a backup still depends on a click", () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "");
    render(<YourDataDialog open onOpenChange={() => {}} />);
    expect(
      screen.getByText(
        /Nothing is backed up on its own: the file is only as new as your last download\./
      )
    ).toBeInTheDocument();
  });

  it("with visitor AI on, leaves the owner's text as it was", () => {
    h.auth = { status: "authenticated", user: { id: "u1" } };
    vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "1");
    expect(description()).toBe("Your work syncs to your account and is also kept in this browser.");
  });
});

const WS = "agile-toolkit:workspace";
const BACKUP = JSON.stringify({
  format: "agile-toolkit-backup",
  version: 1,
  createdAt: "2026-12-01T10:00:00.000Z",
  keys: { [WS]: '{"state":{"teamName":"Backup team"},"version":1}' },
});

/** Made while storage couldn't be read (lib/data/backup.ts): only what failed to save. */
const PARTIAL = JSON.stringify({ ...JSON.parse(BACKUP), partial: true });
/** The same, with two items that failed to save. */
const PARTIAL_TWO = JSON.stringify({
  ...JSON.parse(PARTIAL),
  keys: { ...JSON.parse(BACKUP).keys, "agile-toolkit:retro": '{"state":{},"version":0}' },
});

/** The open dialog, from the last pickBackup / openAndChoose. */
let view: ReturnType<typeof render>;

/** Open the dialog and choose a backup file in it. */
function openAndChoose(text = BACKUP) {
  view = render(<YourDataDialog open onOpenChange={() => {}} />);
  const input = document.getElementById("restore-backup-file") as HTMLInputElement;
  const file = new File([text], "backup.json", { type: "application/json" });
  fireEvent.change(input, { target: { files: [file] } });
}

/** Pick the file in the dialog and wait for the confirmation. */
async function pickBackup(text = BACKUP) {
  openAndChoose(text);
  return screen.findByRole("dialog", { name: "Replace this browser's data?" });
}

const OWNER = { status: "authenticated", user: { id: "u1" } };
const UNVERIFIED = { status: "error", user: null, error: "owner_unverified" };

describe("YourDataDialog: restoring a backup", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(WS, '{"state":{"teamName":"Current team"},"version":1}');
    h.toAccount.mockReset();
    h.remember.mockReset();
    h.announced.mockReset();
    h.toastError.mockReset();
  });

  afterEach(() => {
    useOwnerSyncGateStore.setState({ decision: "unchecked", promptOpen: false });
    vi.restoreAllMocks();
  });

  const storedTeam = () => JSON.parse(localStorage.getItem(WS) ?? "null")?.state?.teamName;

  it("counts the toolkit's saved text even when the browser quota API omits localStorage", async () => {
    h.auth = null;
    localStorage.setItem(WS, "a".repeat(4096));
    localStorage.setItem("unrelated", "x".repeat(9999));
    localStorage.setItem("agile-toolkit:llm", "x".repeat(9999));
    render(<YourDataDialog open onOpenChange={() => {}} />);
    expect(await screen.findByText("4 KB")).toBeInTheDocument();
  });

  it("requires review when the preview changes after a storage event", async () => {
    h.auth = null;
    const confirm = await pickBackup();
    const restore = within(confirm).getByRole("button", { name: "Restore backup" });
    const next = JSON.stringify({
      state: { teamName: "Later", sprints: [{ id: "one" }, { id: "two" }] },
      version: 1,
    });
    localStorage.setItem(WS, next);
    fireEvent(window, new StorageEvent("storage", { key: WS, newValue: next }));
    expect(await within(confirm).findByRole("alert")).toHaveTextContent(/changed/i);
    expect(within(confirm).getByText("2")).toBeInTheDocument();
    expect(restore).toBeDisabled();
    fireEvent.click(within(confirm).getByRole("button", { name: "I reviewed the changes" }));
    expect(restore).toBeEnabled();
    fireEvent.click(restore);
    expect(storedTeam()).toBe("Backup team");
  });

  it.each([null, OWNER])(
    "checks values at the last instant, even for a same-count edit (%j)",
    async (who) => {
      h.auth = who;
      const confirm = await pickBackup();
      localStorage.setItem(
        WS,
        JSON.stringify({ state: { teamName: "Changed since preview" }, version: 1 })
      );
      fireEvent.click(within(confirm).getByRole("button", { name: "Restore backup" }));
      expect(storedTeam()).toBe("Changed since preview");
      expect(h.toAccount).not.toHaveBeenCalled();
      expect(h.announced).not.toHaveBeenCalled();
      expect(await within(confirm).findByRole("alert")).toHaveTextContent(/changed/i);
    }
  );

  function slowPick() {
    h.auth = null;
    const dialog = render(<YourDataDialog open onOpenChange={() => {}} />);
    let finish!: (text: string) => void;
    let fail!: (err: Error) => void;
    const reading = new Promise<string>((resolve, reject) => {
      finish = resolve;
      fail = reject;
    });
    const choose = (file: File) =>
      fireEvent.change(document.getElementById("restore-backup-file")!, {
        target: { files: [file] },
      });
    const older = new File([], "earlier.json");
    vi.spyOn(older, "text").mockReturnValue(reading);
    choose(older);
    return { dialog, choose, finish, fail };
  }

  it("keeps the latest backup choice when the earlier file finishes reading last", async () => {
    const { choose, finish } = slowPick();
    choose(new File([BACKUP.replace("Backup team", "Latest team")], "latest.json"));
    const confirm = await screen.findByRole("dialog", { name: "Replace this browser's data?" });
    await act(async () => finish(BACKUP));
    expect(confirm).toHaveTextContent("latest.json");
    expect(confirm).not.toHaveTextContent("earlier.json");
    fireEvent.click(within(confirm).getByRole("button", { name: "Restore backup" }));
    expect(storedTeam()).toBe("Latest team");
    expect(h.announced).toHaveBeenCalledTimes(1);
  });

  it("keeps the first new selection after reopening even if an old read finishes", async () => {
    const { dialog, choose, finish } = slowPick();
    dialog.rerender(<YourDataDialog open={false} onOpenChange={() => {}} />);
    dialog.rerender(<YourDataDialog open onOpenChange={() => {}} />);
    choose(new File([BACKUP.replace("Backup team", "New team")], "earlier.json"));
    await screen.findByRole("dialog", { name: "Replace this browser's data?" });
    await act(async () => finish(BACKUP));
    const confirm = screen.getByRole("dialog", { name: "Replace this browser's data?" });
    fireEvent.click(within(confirm).getByRole("button", { name: "Restore backup" }));
    expect(storedTeam()).toBe("New team");
    expect(h.announced).toHaveBeenCalledTimes(1);
  });

  it("does not open an old backup when the latest choice is unreadable", async () => {
    const { choose, finish } = slowPick();
    choose(new File(["unreadable"], "bad.json"));
    await screen.findByRole("alert");
    await act(async () => finish(BACKUP));
    expect(
      screen.queryByRole("dialog", { name: "Replace this browser's data?" })
    ).not.toBeInTheDocument();
    expect(storedTeam()).toBe("Current team");
  });

  it.each(["read", "error"])(
    "ignores a pending file %s after closing and reopening the dialog",
    async (result) => {
      const { dialog, finish, fail } = slowPick();
      dialog.rerender(<YourDataDialog open={false} onOpenChange={() => {}} />);
      dialog.rerender(<YourDataDialog open onOpenChange={() => {}} />);
      await act(async () => {
        if (result === "read") finish(BACKUP);
        else fail(new Error("Read failed"));
      });
      expect(
        screen.queryByRole("dialog", { name: "Replace this browser's data?" })
      ).not.toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(storedTeam()).toBe("Current team");
    }
  );

  it("does not invalidate a confirmation just because a backup was downloaded", async () => {
    h.auth = null;
    const confirm = await pickBackup();
    localStorage.setItem("agile-toolkit:backup:last", new Date().toISOString());
    fireEvent(window, new Event("focus"));
    fireEvent.click(within(confirm).getByRole("button", { name: "Restore backup" }));
    expect(storedTeam()).toBe("Backup team");
  });

  it("shows Amr once: keeping it safe, then with what doesn't fit while a file is refused", async () => {
    h.auth = { status: "anonymous", user: null };
    openAndChoose("not a backup");
    const dialog = screen.getByRole("dialog", { name: "Your data" });
    const shown = () => Array.from(dialog.querySelectorAll("img"), (i) => i.getAttribute("src"));
    expect(shown()).toEqual([AMR_KEEP_SAFE.src]);
    await screen.findByRole("alert");
    expect(shown()).toEqual([AMR_WRONG_FIT.src]);

    // A good file: the refusal goes, and the question shows him with a second copy.
    fireEvent.change(document.getElementById("restore-backup-file")!, {
      target: { files: [new File([BACKUP], "backup.json", { type: "application/json" })] },
    });
    const question = await screen.findByRole("dialog", { name: "Replace this browser's data?" });
    expect(question.querySelector("img")).toHaveAttribute("src", AMR_BACKUP.src);
    expect(shown()).toEqual([AMR_KEEP_SAFE.src]);
  });

  it("tells the owner the account is replaced too, workspace deletions and all", async () => {
    h.auth = OWNER;
    const confirm = await pickBackup();
    expect(confirm).toHaveTextContent(
      "will replace what's here now and the same data in your account. Workspace items added since the backup are deleted, and ones deleted since come back. A tool first used after the backup keeps its data. This page reloads afterwards, and so does every other tab with the toolkit open: finish anything you're typing there first."
    );
  });

  it("tells the owner a partial file changes only what it holds, here and in the account", async () => {
    h.auth = OWNER;
    const confirm = await pickBackup(PARTIAL);
    expect(confirm).toHaveTextContent(
      "holds only part of your data (1 item). That item will replace what's here now and in your account, and everything else stays as it is. This page reloads afterwards, and so does every other tab with the toolkit open: finish anything you're typing there first."
    );
    expect(confirm).not.toHaveTextContent("Workspace items added since the backup are deleted");
  });

  it("tells a visitor a partial file changes only what it holds", async () => {
    h.auth = null;
    const confirm = await pickBackup(PARTIAL);
    expect(confirm).toHaveTextContent(
      "holds only part of your data (1 item). That item will replace what's here now, and everything else stays as it is. This page reloads afterwards, and so does every other tab with the toolkit open: finish anything you're typing there first."
    );
  });

  it("counts a partial file's items in the plural when there are more", async () => {
    h.auth = null;
    const confirm = await pickBackup(PARTIAL_TWO);
    expect(confirm).toHaveTextContent(
      "holds only part of your data (2 items). Those items will replace what's here now,"
    );
  });

  it("restores nothing while the owner check is unanswered, since sync would merge it later", async () => {
    h.auth = UNVERIFIED;
    openAndChoose();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Owner access is still being checked, so nothing was restored. Try again once it's confirmed."
    );
    expect(screen.queryByRole("dialog", { name: "Replace this browser's data?" })).toBeNull();
    expect(h.toAccount).not.toHaveBeenCalled();
    expect(storedTeam()).toBe("Current team");
  });

  const SYNC_PAUSED =
    "Cloud sync is paused until you choose what to do with work created while signed out, so nothing was restored.";

  it("restores nothing for the owner while sync waits on the signed-out work answer, and says so first", async () => {
    h.auth = OWNER;
    useOwnerSyncGateStore.setState({ decision: "pending", promptOpen: false });
    openAndChoose();
    expect(await screen.findByRole("alert")).toHaveTextContent(SYNC_PAUSED);
    // No confirmation promising to replace the account.
    expect(screen.queryByRole("dialog", { name: "Replace this browser's data?" })).toBeNull();
    expect(h.toAccount).not.toHaveBeenCalled();
    expect(storedTeam()).toBe("Current team");
  });

  it("restores nothing for the owner when sync starts waiting on that answer after the file was picked", async () => {
    h.auth = OWNER;
    const confirm = await pickBackup();
    act(() => useOwnerSyncGateStore.setState({ decision: "pending", promptOpen: false }));
    fireEvent.click(within(confirm).getByRole("button", { name: "Restore backup" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(SYNC_PAUSED);
    expect(h.toAccount).not.toHaveBeenCalled();
    expect(storedTeam()).toBe("Current team");
  });

  it("for the owner, writes this browser's copy only once the account has taken the backup", async () => {
    h.auth = { status: "authenticated", user: { id: "u1" } };
    let finish!: (r: { ok: true }) => void;
    h.toAccount.mockReturnValue(new Promise((r) => (finish = r)));
    const confirm = await pickBackup();
    fireEvent.click(within(confirm).getByRole("button", { name: "Restore backup" }));

    expect(h.toAccount).toHaveBeenCalledWith(
      { [WS]: expect.stringContaining("Backup team") },
      { partial: false }
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Replacing the copy in your account."
    );
    expect(screen.getByRole("button", { name: "Restoring…" })).toBeDisabled();
    expect(storedTeam()).toBe("Current team");

    // What the account acknowledged is stored once this browser holds the backup.
    let teamWhenRemembered: unknown;
    h.remember.mockImplementation(() => {
      teamWhenRemembered = storedTeam();
    });
    finish({ ok: true });
    await waitFor(() => expect(h.announced).toHaveBeenCalledTimes(1));
    expect(storedTeam()).toBe("Backup team");
    expect(h.remember).toHaveBeenCalledTimes(1);
    expect(teamWhenRemembered).toBe("Backup team");
  });

  it("for the owner, leaves this browser alone and says why when the account didn't take it", async () => {
    h.auth = { status: "authenticated", user: { id: "u1" } };
    h.toAccount.mockResolvedValue({ ok: false, error: "The account said no." });
    const confirm = await pickBackup();
    fireEvent.click(within(confirm).getByRole("button", { name: "Restore backup" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("The account said no.");
    expect(storedTeam()).toBe("Current team");
    expect(h.announced).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Restore from file…" })).toBeEnabled();
    // Said in the open dialog: no toast as well.
    expect(h.toastError).not.toHaveBeenCalled();
  });

  it("for the owner, still says the account didn't take it when the dialog was closed meanwhile", async () => {
    h.auth = OWNER;
    let finish!: (r: { ok: false; error: string }) => void;
    h.toAccount.mockReturnValue(new Promise((r) => (finish = r)));
    const confirm = await pickBackup();
    fireEvent.click(within(confirm).getByRole("button", { name: "Restore backup" }));
    await screen.findByRole("status");
    // The Account menu drops the dialog when it closes.
    view.unmount();

    finish({ ok: false, error: "The account said no." });
    await waitFor(() =>
      expect(h.toastError).toHaveBeenCalledWith("Restoring the backup didn't finish", {
        description: "The account said no.",
      })
    );
    expect(storedTeam()).toBe("Current team");
  });

  it("for the owner, says so and stops when this browser can't be written after the account took it", async () => {
    h.auth = OWNER;
    h.toAccount.mockResolvedValue({ ok: true });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const confirm = await pickBackup();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    });
    fireEvent.click(within(confirm).getByRole("button", { name: "Restore backup" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      `Your account has the backup now, but this browser couldn't save it, perhaps because its storage is full. Free up space, then restore the file again. ${HELD}`
    );
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByRole("button", { name: "Restore from file…" })).toBeEnabled();
    expect(h.announced).not.toHaveBeenCalled();
    // The account's record is stored all the same: it counts this browser's
    // copies from before the restore as clean too, whatever the write reached.
    expect(h.remember).toHaveBeenCalledTimes(1);
  });

  describe("in a page whose sync a restore left stopped until the reload", () => {
    beforeEach(() => {
      h.auth = OWNER;
      vi.spyOn(syncEngine, "isHeldUntilReload").mockReturnValue(true);
      vi.spyOn(console, "warn").mockImplementation(() => {});
    });

    /** The dialog's one message, once it reads `text`. */
    const alertSays = (text: string) =>
      waitFor(() => expect(screen.getByRole("alert").textContent).toBe(text));

    it("says what the reload does with changes made there", () => {
      expect(RESTORE_HELD).toBe(HELD);
      expect(PAGE_SYNC_HELD).toBe(PAGE_HELD);
    });

    it("says so after whatever stopped the next try", async () => {
      h.toAccount.mockResolvedValue({ ok: false, error: RESTORE_UNREADABLE });
      const confirm = await pickBackup();
      fireEvent.click(within(confirm).getByRole("button", { name: "Restore backup" }));
      await alertSays(`Part of this backup can't be read, so nothing was restored. ${HELD}`);
    });

    it("says so when the file picked for the next try isn't a backup", async () => {
      openAndChoose("not a backup");
      await alertSays(`This file isn't valid JSON. Choose a toolkit backup (.json). ${HELD}`);
      expect(screen.queryByRole("dialog", { name: "Replace this browser's data?" })).toBeNull();
    });

    it("says it once when the message already does", async () => {
      h.toAccount.mockResolvedValue({ ok: false, error: RESTORE_PARTLY });
      const confirm = await pickBackup();
      fireEvent.click(within(confirm).getByRole("button", { name: "Restore backup" }));
      await alertSays(RESTORE_PARTLY);
      expect(screen.getByRole("alert").textContent?.split(HELD)).toHaveLength(2);
    });

    it("says so whenever the dialog opens there, and never that the work syncs", () => {
      render(<YourDataDialog open onOpenChange={() => {}} />);
      expect(screen.getByRole("alert").textContent).toBe(HELD);
      const dialog = screen.getByRole("dialog", { name: "Your data" });
      const said = document.getElementById(dialog.getAttribute("aria-describedby") ?? "");
      expect(said?.textContent).toBe(PAGE_HELD);
      expect(dialog).not.toHaveTextContent("Your work syncs to your account");
    });

    it("keeps saying so once a try's message is gone: the dialog opened again, or a file picked and not restored", async () => {
      h.toAccount.mockResolvedValue({ ok: false, error: RESTORE_PARTLY });
      const confirm = await pickBackup();
      fireEvent.click(within(confirm).getByRole("button", { name: "Restore backup" }));
      await alertSays(RESTORE_PARTLY);

      // Closed and opened again where the dialog stays mounted (the Saved chip).
      view.rerender(<YourDataDialog open={false} onOpenChange={() => {}} />);
      view.rerender(<YourDataDialog open onOpenChange={() => {}} />);
      await alertSays(HELD);

      // Another file picked, then its confirmation cancelled.
      const input = document.getElementById("restore-backup-file") as HTMLInputElement;
      fireEvent.change(input, {
        target: { files: [new File([BACKUP], "backup.json", { type: "application/json" })] },
      });
      const again = await screen.findByRole("dialog", { name: "Replace this browser's data?" });
      fireEvent.click(within(again).getByRole("button", { name: "Cancel" }));
      await alertSays(HELD);
      expect(h.toAccount).toHaveBeenCalledTimes(1);
    });

    it("says what the account holds after a try that didn't all arrive, and that this page doesn't show it", async () => {
      // An earlier try sent this file whole.
      h.toAccount.mockResolvedValueOnce({ ok: false, error: RESTORE_ALREADY_IN_ACCOUNT });
      fireEvent.click(within(await pickBackup()).getByRole("button", { name: "Restore backup" }));
      await alertSays(
        `The backup didn't all reach your account this time, but your account already has it from an earlier try. This page doesn't show it yet: check your connection, then restore the file again. ${HELD}`
      );
      view.unmount();

      // An earlier try sent part of it, or another file.
      h.toAccount.mockResolvedValueOnce({ ok: false, error: RESTORE_NOT_RESENT });
      fireEvent.click(within(await pickBackup()).getByRole("button", { name: "Restore backup" }));
      await alertSays(
        `The backup couldn't reach your account this time. Your account still has what reached it on an earlier try, but this page doesn't show it yet. Check your connection, then restore the file again. ${HELD}`
      );
    });

    it("says so in the toast when the dialog was closed meanwhile", async () => {
      let finish!: (r: { ok: false; error: string }) => void;
      h.toAccount.mockReturnValue(new Promise((r) => (finish = r)));
      const confirm = await pickBackup();
      fireEvent.click(within(confirm).getByRole("button", { name: "Restore backup" }));
      await screen.findByRole("status");
      view.unmount();

      finish({ ok: false, error: RESTORE_UNREADABLE });
      await waitFor(() =>
        expect(h.toastError).toHaveBeenCalledWith("Restoring the backup didn't finish", {
          description: `${RESTORE_UNREADABLE} ${HELD}`,
        })
      );
    });
  });

  it("for a visitor, replaces this browser's copy alone, as before", async () => {
    h.auth = null;
    const confirm = await pickBackup();
    expect(confirm).toHaveTextContent(
      "(1 item) will replace what's here now. This page reloads afterwards, and so does every other tab with the toolkit open: finish anything you're typing there first."
    );
    fireEvent.click(within(confirm).getByRole("button", { name: "Restore backup" }));
    expect(h.toAccount).not.toHaveBeenCalled();
    expect(storedTeam()).toBe("Backup team");
    expect(h.announced).toHaveBeenCalledTimes(1);
    expect(h.remember).not.toHaveBeenCalled();
  });

  /** A file whose workspace is damaged inside (audit DATA-02), with an API key in it too. */
  const DAMAGED = JSON.stringify({
    ...JSON.parse(BACKUP),
    keys: {
      [WS]: "incomplete {",
      "agile-toolkit:retro": '{"state":{},"version":0}',
      "agile-toolkit:llm": "{}",
    },
  });

  it("names what the file holds but can't be read, and keeps this browser's copy of it", async () => {
    h.auth = null;
    const confirm = await pickBackup(DAMAGED);
    expect(confirm).toHaveTextContent(
      "1 item in the file can't be read, so this browser keeps its own: Workspace."
    );
    expect(confirm).toHaveTextContent(
      "1 other entry is left out: a restore never brings back what each browser keeps for itself, such as AI keys, or another site's data."
    );
    fireEvent.click(within(confirm).getByRole("button", { name: "Restore backup" }));
    expect(storedTeam()).toBe("Current team");
    expect(localStorage.getItem("agile-toolkit:retro")).toBe('{"state":{},"version":0}');
  });

  it("for the owner, leaves what can't be read as the account has it too", async () => {
    h.auth = OWNER;
    h.toAccount.mockReturnValue(new Promise(() => {}));
    const confirm = await pickBackup(DAMAGED);
    expect(confirm).toHaveTextContent(
      "1 item in the file can't be read, so this browser and your account keep their own: Workspace."
    );
    // The workspace stays as it is, so the summary doesn't say its items come and go.
    expect(confirm).toHaveTextContent(
      "will replace what's here now and the same data in your account. A tool first used after the backup keeps its data."
    );
    expect(confirm).not.toHaveTextContent("Workspace items added since the backup are deleted");
    fireEvent.click(within(confirm).getByRole("button", { name: "Restore backup" }));
    expect(h.toAccount).toHaveBeenCalledWith(
      { "agile-toolkit:retro": '{"state":{},"version":0}' },
      { partial: false, unreadable: [WS] }
    );
  });

  it("for a visitor, says so and changes nothing when this browser can't fit the backup", async () => {
    h.auth = null;
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const confirm = await pickBackup();
    const real = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key: string,
      value: string
    ) {
      // The backup's workspace doesn't fit; putting the old one back does.
      if (value.includes("Backup team")) {
        throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      }
      return real.call(this, key, value);
    });
    fireEvent.click(within(confirm).getByRole("button", { name: "Restore backup" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This browser couldn't save the backup, perhaps because its storage is full, so nothing was changed. Free up space, then restore the file again."
    );
    expect(storedTeam()).toBe("Current team");
    expect(h.announced).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog", { name: "Replace this browser's data?" })).toBeNull();
  });

  it("calls a backup without a readable date undated, not one 'from never'", async () => {
    h.auth = null;
    for (const createdAt of [undefined, "", "not a date"]) {
      const confirm = await pickBackup(JSON.stringify({ ...JSON.parse(BACKUP), createdAt }));
      expect(confirm).toHaveTextContent(
        "This undated backup (1 item) will replace what's here now."
      );
      expect(confirm).not.toHaveTextContent("never");
      view.unmount();
    }
  });
});
