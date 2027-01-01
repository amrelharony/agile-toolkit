"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "@/components/motion/transition-link";
import { Check, Download, HardDrive, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AmrStill } from "@/components/shared/amr-still";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { RestoreInventory } from "@/components/data/restore-inventory";
import {
  collectBackup,
  isBackupKey,
  parseBackup,
  sameBackupWork,
  savedDataBytes,
  restoreBackup,
  restoreKeeps,
  RestoreWriteError,
  type BackupFileV1,
  type SkippedEntry,
} from "@/lib/data/backup";
import { backupInventory, backupKeyLabel, type InventoryRow } from "@/lib/data/backup-inventory";
import { announceRestored } from "@/lib/data/backup-meta";
import { downloadBackup, downloadedText } from "@/lib/data/download-backup";
import { useLastBackupAt } from "@/lib/data/use-last-backup";
import { useOwnerState } from "@/lib/auth/use-is-owner";
import { AMR_BACKUP } from "@/lib/mascot/pictures/backup";
import { AMR_KEEP_SAFE } from "@/lib/mascot/pictures/keep-safe";
import { AMR_WRONG_FIT } from "@/lib/mascot/pictures/wrong-fit";
import { syncEngine } from "@/lib/sync/engine";
import { useVisitorDataPending } from "@/lib/sync/owner-sync-gate";
import {
  PAGE_SYNC_HELD,
  RESTORE_HELD,
  rememberRestoredEntities,
  restoreBackupToAccount,
  withHeldNote,
} from "@/lib/sync/restore-account";
import { visitorRoomsEnabled } from "@/lib/realtime/visitor-rooms";
import { WORKSPACE_STORAGE_KEY } from "@/lib/stores/storage-room";
import {
  YOUR_DATA_AI,
  YOUR_DATA_COUNTS,
  YOUR_DATA_ROOMS,
  YOUR_DATA_SAVED_HERE,
} from "@/lib/site/disclosures";
import { PRIVACY_PATH, PRIVACY_TITLE } from "@/lib/site/owner";
import { toast } from "@/lib/utils/toast";
import { visitorAiEnabled } from "@/lib/visitor-ai/contract";
import { useFlash } from "@/hooks/use-flash";

interface StorageInfo {
  usedBytes: number | null;
  persisted: boolean | null;
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * A session whose owner check hasn't answered yet (or auth still loading):
 * neither the owner nor a confirmed visitor. Restored here alone, the file
 * would be merged with the account once the check says "owner".
 */
const RESTORE_UNCONFIRMED =
  "Owner access is still being checked, so nothing was restored. Try again once it's confirmed.";
/** The owner's sync waits on the "work created while signed out" answer. */
const RESTORE_SYNC_PAUSED =
  "Cloud sync is paused until you choose what to do with work created while signed out, so nothing was restored.";
/** The account took the backup, then writing this browser failed (storage full, most likely). */
const RESTORE_BROWSER_FAILED = `Your account has the backup now, but this browser couldn't save it, perhaps because its storage is full. Free up space, then restore the file again. ${RESTORE_HELD}`;
/** A visitor's restore that didn't fit: every key it wrote went back as it was. */
const RESTORE_HERE_FAILED =
  "This browser couldn't save the backup, perhaps because its storage is full, so nothing was changed. Free up space, then restore the file again.";
/** The same, when not every key could be put back. */
const RESTORE_HERE_MIXED =
  "This browser couldn't save the backup, perhaps because its storage is full, and couldn't put everything back as it was: some of your data may be the backup's and some what was here. Free up space, then restore the file again.";

/**
 * Write the backup into this browser, tell other tabs, and reload. For the
 * owner, whose account took the backup first, what the account acknowledged
 * for each restored item then describes this browser's copy too
 * (restore-account.ts). Stored before the reload, it keeps the reloaded page
 * from taking the restored copies for edits made here and sending them over
 * whatever another device changed since. It is stored when the write fails
 * part way too: restoreBackup puts every key back then, but one may not
 * have gone back, and the record counts the copies from before the restore
 * as clean as well, so it holds for whichever this browser ends up with.
 * A failed write throws (RestoreWriteError), with nothing announced and no
 * reload.
 */
function replaceHere(backup: BackupFileV1, { owner = false }: { owner?: boolean } = {}): void {
  try {
    restoreBackup(backup);
  } finally {
    if (owner) rememberRestoredEntities();
  }
  announceRestored();
  window.location.reload();
}

/** `iso` as "Dec 1, 2026", or null when there is none or it can't be read. */
function readableDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? null
    : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

const formatDate = (iso: string | null): string => readableDate(iso) ?? "never";

/**
 * A restore tells the toolkit's other tabs in this browser to reload
 * (announceRestored), so whatever is being typed there is lost.
 */
const RESTORE_RELOADS =
  "This page reloads afterwards, and so does every other tab with the toolkit open: finish anything you're typing there first.";

const itemCount = (n: number) => (n === 1 ? "1 item" : `${n} items`);

/** What restoring `backup` will do, for the confirmation. */
function restoreSummary(backup: BackupFileV1, isOwner: boolean): string {
  // A file without a date (or one that can't be read) isn't "from never".
  const date = readableDate(backup.createdAt);
  const from = date ? `The backup from ${date}` : "This undated backup";
  const n = Object.keys(backup.keys).length;
  // A partial file often holds a single item: only what failed to save.
  const count = itemCount(n);
  if (backup.partial) {
    // Made while storage couldn't be read: it changes only the keys it holds.
    const where = isOwner ? "what's here now and in your account" : "what's here now";
    const those = n === 1 ? "That item" : "Those items";
    return `${from} holds only part of your data (${count}). ${those} will replace ${where}, and everything else stays as it is. ${RESTORE_RELOADS}`;
  }
  if (isOwner) {
    // A workspace the file can't read stays as it is, here and in the
    // account (skippedNote says so), so none of its items come or go.
    const workspace = restoreKeeps(backup, WORKSPACE_STORAGE_KEY)
      ? ""
      : " Workspace items added since the backup are deleted, and ones deleted since come back.";
    return `${from} (${count}) will replace what's here now and the same data in your account.${workspace} A tool first used after the backup keeps its data. ${RESTORE_RELOADS}`;
  }
  return `${from} (${count}) will replace what's here now. ${RESTORE_RELOADS}`;
}

/**
 * What the confirmation says of the file's entries a restore leaves out
 * (parseBackup's `skipped`): the damaged ones by name, since this browser
 * (and the owner's account) keeps its own copy of those, and how many
 * others it never restores. Empty when there are none.
 */
function skippedNote(skipped: readonly SkippedEntry[], isOwner: boolean): string {
  const unreadable = skipped.filter((s) => s.reason === "unreadable");
  const others = skipped.length - unreadable.length;
  const notes: string[] = [];
  if (unreadable.length > 0) {
    const names = Array.from(new Set(unreadable.map((s) => backupKeyLabel(s.key)))).join(", ");
    const keeps = isOwner
      ? "this browser and your account keep their own"
      : "this browser keeps its own";
    notes.push(`${itemCount(unreadable.length)} in the file can't be read, so ${keeps}: ${names}.`);
  }
  if (others > 0) {
    const left = others === 1 ? "1 other entry is" : `${others} other entries are`;
    notes.push(
      `${left} left out: a restore never brings back what each browser keeps for itself, such as AI keys, or another site's data.`
    );
  }
  return notes.join(" ");
}

/** A picked file, parsed, waiting on the confirmation. */
interface PendingRestore {
  filename: string;
  backup: BackupFileV1;
  skipped: SkippedEntry[];
  snapshot: BackupFileV1;
  needsReview: boolean;
  /** What it holds against what this browser holds now (audit D02/S12). */
  inventory: InventoryRow[];
}

/**
 * What a visitor is told about where their work goes. A live room and Amr's AI
 * both send text off this browser, so with either one on the text names it and
 * no longer says that nothing is sent. The sentences are
 * lib/site/disclosures.ts's, which the privacy page quotes too.
 */
function visitorDescription(): string {
  const rooms = visitorRoomsEnabled();
  const ai = visitorAiEnabled();
  if (!rooms && !ai) {
    return `${YOUR_DATA_SAVED_HERE}, and none of it is sent to our servers. ${YOUR_DATA_COUNTS} None of it says who you are.`;
  }
  return [
    `${YOUR_DATA_SAVED_HERE}.`,
    rooms ? YOUR_DATA_ROOMS : "",
    ai ? YOUR_DATA_AI : "",
    YOUR_DATA_COUNTS,
    // "None of it" would now read as covering those texts too.
    "Those counts don't say who you are.",
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * "Your data": back up, restore and protect what this browser holds.
 *
 * The toolkit stores visitors' work only in this browser, so this is the one
 * place to take it elsewhere (another browser or computer), get it back after
 * clearing site data, or ask the browser not to evict it.
 */
export function YourDataDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { isOwner, visitor } = useOwnerState();
  // The owner's sync waits on the "work created while signed out" answer.
  const syncPending = useVisitorDataPending();
  const fileRef = useRef<HTMLInputElement>(null);
  // Whether the dialog is still on screen when the account's answer comes.
  const shownRef = useRef(open);
  // A large or cloud-backed file can finish after another has been chosen.
  const fileSelection = useRef<symbol | null>(null);
  const [info, setInfo] = useState<StorageInfo>({ usedBytes: null, persisted: null });
  // Follows a download made here or anywhere else on the page.
  const lastBackup = useLastBackupAt();
  // The download and "Last backup" confirm it in place; no toast.
  const { flash, isFlashing } = useFlash();
  const downloaded = isFlashing();
  const [pending, setPending] = useState<PendingRestore | null>(null);
  // Other tabs can save while this dialog is open. Count changes are only
  // one case. Recheck the actual values even if no storage event got here.
  const previewCurrent = useCallback(() => {
    if (!pending) return false;
    const snapshot = collectBackup();
    if (sameBackupWork(pending.snapshot, snapshot)) return true;
    setPending({
      ...pending,
      snapshot,
      inventory: backupInventory(pending.backup, snapshot.keys),
      needsReview: true,
    });
    return false;
  }, [pending]);
  const [error, setError] = useState<string | null>(null);
  // The error is about the picked file itself: it isn't a backup this can read.
  const [fileRefused, setFileRefused] = useState(false);
  const wrongFile = error !== null && fileRefused;
  // Once a restore reached the account and this page's sync is held until
  // the reload, every message here says so (withHeldNote).
  const showError = (message: string) => setError(withHeldNote(message));
  // And so does the dialog itself, whenever it opens there: its messages
  // are gone once it closes (the Account menu drops it), and so was the
  // warning. Read as it renders, not followed: the hold starts while a
  // restore runs, which ends with the reload or with a message.
  const held = syncEngine.isHeldUntilReload();
  const message = error ?? (held ? RESTORE_HELD : null);
  // The owner's restore, while the account takes the backup.
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    let stopped = false;
    void (async () => navigator.storage?.persisted?.())()
      .catch(() => null)
      .then((persisted) => {
        if (!stopped) setInfo((prev) => ({ ...prev, persisted: persisted ?? null }));
      });
    return () => {
      stopped = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const refresh = () => {
      previewCurrent();
      const usedBytes = savedDataBytes();
      setInfo((prev) => (prev.usedBytes === usedBytes ? prev : { ...prev, usedBytes }));
    };
    const storageChanged = (event: StorageEvent) => {
      if (event.key === null || isBackupKey(event.key)) refresh();
    };
    refresh();
    window.addEventListener("storage", storageChanged);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("storage", storageChanged);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [open, previewCurrent]);

  useEffect(() => {
    shownRef.current = open;
    if (!open) setPending(null);
    return () => {
      shownRef.current = false;
      fileSelection.current = null;
    };
  }, [open]);

  const download = () => {
    const { items, partial } = downloadBackup();
    // A partial file says so in its own warning.
    if (!partial) flash(downloadedText(items));
  };

  /** From the restore confirmation: keep what's here before it's replaced (audit S12). */
  const downloadFirst = () => {
    previewCurrent();
    const { items, partial } = downloadBackup();
    if (!partial) flash(`Backup of what's here downloaded: ${itemCount(items)} saved.`, "first");
  };
  const downloadedFirst = !pending?.needsReview && isFlashing("first");

  const pickFile = async (file: File) => {
    const selection = Symbol();
    fileSelection.current = selection;
    const stillSelected = () => shownRef.current && selection === fileSelection.current;
    setPending(null);
    setError(null);
    let text: string;
    try {
      text = await file.text();
    } catch {
      if (!stillSelected()) return;
      setFileRefused(true);
      showError("This file could not be read. Choose a readable toolkit backup.");
      return;
    }
    if (!stillSelected()) return;
    const result = parseBackup(text);
    setFileRefused(!result.ok);
    if (!result.ok) {
      showError(result.error);
      return;
    }
    if (!isOwner && !visitor) {
      showError(RESTORE_UNCONFIRMED);
      return;
    }
    // Said before the confirmation, which promises to replace the account.
    if (isOwner && syncPending) {
      showError(RESTORE_SYNC_PAUSED);
      return;
    }
    // What's here now as a download takes it: storage, with what didn't save.
    const snapshot = collectBackup();
    const inventory = backupInventory(result.backup, snapshot.keys);
    setPending({
      filename: file.name,
      backup: result.backup,
      skipped: result.skipped,
      inventory,
      snapshot,
      needsReview: false,
    });
  };

  /** The owner's restore stopped: say why here, and in a toast if the dialog was closed meanwhile. */
  const failed = (message: string) => {
    const text = withHeldNote(message);
    setRestoring(false);
    setError(text);
    if (!shownRef.current) {
      toast.error("Restoring the backup didn't finish", { description: text });
    }
  };

  const restore = () => {
    if (!pending) return;
    const { backup } = pending;
    if (!isOwner && !visitor) {
      showError(RESTORE_UNCONFIRMED);
      return;
    }
    if (!isOwner) {
      try {
        replaceHere(backup);
      } catch (err) {
        // Nothing announced and no reload: this page still matches its storage.
        // eslint-disable-next-line no-console
        console.warn("[backup] writing the backup to this browser failed", err);
        showError(
          err instanceof RestoreWriteError && !err.intact ? RESTORE_HERE_MIXED : RESTORE_HERE_FAILED
        );
      }
      return;
    }
    // Checked again: sync may have started waiting on that answer since the file was picked.
    if (syncPending) {
      showError(RESTORE_SYNC_PAUSED);
      return;
    }
    // The owner's account takes the backup first, and this browser only
    // once it has: written here alone, the next sync would merge the account
    // back in (lib/sync/restore-account.ts).
    setError(null);
    setRestoring(true);
    const partial = backup.partial === true;
    // What the file has but can't be read stays as the account has it too.
    const unreadable = backup.unreadable ? { unreadable: backup.unreadable } : {};
    void restoreBackupToAccount(backup.keys, { partial, ...unreadable }).then((result) => {
      if (!result.ok) {
        failed(result.error);
        return;
      }
      try {
        replaceHere(backup, { owner: true });
      } catch (err) {
        // Writing this browser failed after the account took the backup.
        // Sync stays paused until the reload (syncEngine.holdUntilReload),
        // even if a second try fails: resumed, this page's older copy would
        // go back over the account. Restoring the file again finishes the job.
        // eslint-disable-next-line no-console
        console.warn("[backup] writing the restored backup to this browser failed", err);
        failed(RESTORE_BROWSER_FAILED);
      }
    });
  };

  const keepData = async () => {
    const granted = await navigator.storage?.persist?.().catch(() => false);
    setInfo((i) => ({ ...i, persisted: Boolean(granted) }));
    if (granted) toast.success("This browser will keep your toolkit data");
    else
      toast.info("Your browser didn't allow it", {
        description: "Download a backup now and then to be safe.",
      });
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Your data</DialogTitle>
            <DialogDescription>
              {isOwner
                ? held
                  ? PAGE_SYNC_HELD
                  : "Your work syncs to your account and is also kept in this browser."
                : visitorDescription()}
            </DialogDescription>
            {/* Outside the description, which a screen reader reads with the
                title: the link is a way on, not part of what is stored here. */}
            <p className="text-sm text-sub">
              Every part of the site, and who to ask:{" "}
              <Link href={PRIVACY_PATH} onClick={() => onOpenChange(false)}>
                {PRIVACY_TITLE}
              </Link>
              .
            </p>
          </DialogHeader>

          <dl className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-card p-3 text-sm">
            <div>
              <dt className="text-xs text-sub">Saved data in this browser</dt>
              <dd className="font-medium text-text">
                {info.usedBytes === null ? "Unavailable" : formatBytes(info.usedBytes)}
              </dd>
              <dd className="text-xs text-sub">Size of saved text included in backups</dd>
            </div>
            <div>
              <dt className="text-xs text-sub">Last backup</dt>
              <dd className="font-medium text-text">{formatDate(lastBackup)}</dd>
            </div>
          </dl>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-text">Back up</h3>
            <p className="text-sm text-sub">
              Download a file with all your boards, lists and settings. Your AI API keys are never
              included. Nothing is backed up on its own: the file is only as new as your last
              download.
            </p>
            <Button type="button" onClick={download} className="gap-2">
              {downloaded ? <Check aria-hidden="true" /> : <Download aria-hidden="true" />}
              {downloaded ? "Backup downloaded" : "Download backup"}
            </Button>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-text">Restore</h3>
            <p className="text-sm text-sub">
              Replace this browser&apos;s toolkit data with a backup file
              {isOwner ? ". This also replaces the copy in your account." : "."}
            </p>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              id="restore-backup-file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void pickFile(f);
              }}
            />
            <Button
              type="button"
              variant="outline"
              className="gap-2"
              disabled={restoring}
              onClick={() => fileRef.current?.click()}
            >
              <Upload aria-hidden="true" />
              {restoring ? "Restoring…" : "Restore from file…"}
            </Button>
            {restoring && (
              <p className="text-sm text-sub" role="status">
                Replacing the copy in your account. The page reloads when it&apos;s done.
              </p>
            )}
            {message && (
              <div className="flex items-center gap-3">
                {wrongFile && <AmrStill picture={AMR_WRONG_FIT} size="sm" decorative />}
                <p className="min-w-0 flex-1 text-sm text-danger" role="alert">
                  {message}
                </p>
              </div>
            )}
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-text">Keep it on this device</h3>
            <div className="flex items-center gap-3">
              {/* One of him at a time: a refused file just above matters more. */}
              {!wrongFile && <AmrStill picture={AMR_KEEP_SAFE} size="sm" decorative />}
              {info.persisted ? (
                <p className="min-w-0 flex-1 text-sm text-success">
                  This browser won&apos;t clear your toolkit data to free up space.
                </p>
              ) : (
                <p className="min-w-0 flex-1 text-sm text-sub">
                  Browsers can delete site data when space runs low, and Safari after 7 days without
                  a visit. Ask this browser to keep it. In Safari, adding the toolkit to the home
                  screen or the Dock avoids that, but the added app starts empty: download a backup
                  first, then restore the file in it.
                </p>
              )}
            </div>
            {!info.persisted && (
              <Button type="button" variant="outline" className="gap-2" onClick={keepData}>
                <HardDrive aria-hidden="true" />
                Keep data on this device
              </Button>
            )}
          </section>

          {/* A way out where the reading ends, as AI settings has: on a phone
              this dialog scrolls, and the X sits in the far top corner. */}
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Done
              </Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(o) => !o && setPending(null)}
        title="Replace this browser's data?"
        description={
          pending
            ? [restoreSummary(pending.backup, isOwner), skippedNote(pending.skipped, isOwner)]
                .filter(Boolean)
                .join(" ")
            : undefined
        }
        confirmLabel="Restore backup"
        picture={AMR_BACKUP}
        beforeConfirm={previewCurrent}
        confirmDisabled={pending?.needsReview}
        onConfirm={restore}
      >
        {pending && (
          <div className="space-y-3">
            <p className="break-all text-sm text-sub">
              Selected file <bdi className="font-medium text-text">{pending.filename}</bdi>
            </p>
            {pending.needsReview && (
              <p role="alert" className="text-sm font-medium text-text">
                Your data changed while this preview was open. Review the updated comparison. An
                earlier download may be missing edits, even if the counts match.
              </p>
            )}
            <RestoreInventory rows={pending.inventory} />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-2"
              onClick={downloadFirst}
            >
              {downloadedFirst ? <Check aria-hidden="true" /> : <Download aria-hidden="true" />}
              {downloadedFirst ? "Downloaded what's here" : "Download what's here first"}
            </Button>
            {pending.needsReview && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  if (previewCurrent()) setPending({ ...pending, needsReview: false });
                }}
              >
                I reviewed the changes
              </Button>
            )}
          </div>
        )}
      </ConfirmDialog>
    </>
  );
}
