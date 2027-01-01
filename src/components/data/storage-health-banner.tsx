"use client";

import { AlertTriangle, Download, RotateCw, X } from "lucide-react";
import { AmrStill } from "@/components/shared/amr-still";
import { Button } from "@/components/ui/button";
import { AMR_BACKUP } from "@/lib/mascot/pictures/backup";
import { useStorageHealth } from "@/lib/stores/storage-health";
import { downloadBackup } from "@/lib/data/download-backup";
import { PAGE_SYNC_HELD, RESTORE_HELD } from "@/lib/sync/restore-account";
import { refusedNames, useRefusedSync } from "@/lib/sync/refused";
import { useHeldUntilReload } from "@/lib/sync/use-held-until-reload";

const ROW =
  "flex flex-wrap items-center gap-3 border-b border-warning/40 bg-warning/10 px-4 py-2.5 text-sm text-text backdrop-blur";
/**
 * The icon and the words. With less room than the basis beside the buttons (a
 * phone), they take the whole line, and the buttons go under them together.
 */
const WORDS = "flex min-w-0 flex-1 basis-72 items-center gap-3";

/**
 * Shown when the browser stops saving (storage full or blocked). The work
 * still exists in memory at this point, so offer the backup right here —
 * after a reload it would be gone.
 *
 * The backup holds what was saved plus every change that failed to save
 * (lib/stores/storage-health keeps those), so the file has the work as the
 * page holds it. If the storage can't be read at all, the file is partial
 * and the download says so.
 *
 * Also shown, for as long as the page lasts, once a restore has changed the
 * owner's account and the page stopped syncing until it reloads
 * (lib/sync/restore-account.ts). The Your data dialog said so once, and
 * then only when opened again: an owner who closed it and kept working lost
 * those changes on the reload, or sent them over the restore.
 *
 * And when the owner's account refused some of their work for good
 * (lib/sync/refused.ts): it is saved here and nowhere else.
 *
 * It stays at the top of the screen as the page scrolls, and the header sticks
 * under it (layout/shell-notices), so someone halfway down a page sees it too.
 * On paper of its own, as the page passes behind it; and a third of the screen
 * at most, scrolling in it, so large text leaves a page to work on.
 */
export function StorageHealthBanner() {
  const writeFailed = useStorageHealth((s) => s.writeFailed);
  const dismissed = useStorageHealth((s) => s.dismissed);
  const dismiss = useStorageHealth((s) => s.dismiss);
  const held = useHeldUntilReload();
  const notSaving = writeFailed && !dismissed;
  const refused = useRefusedSync((s) => (s.dismissed ? "" : refusedNames(s.ids)));
  const dismissRefused = useRefusedSync((s) => s.dismiss);
  if (!notSaving && !held && !refused) return null;

  const download = () => {
    downloadBackup();
  };

  return (
    <div className="sticky top-0 z-[60] max-h-[33vh] shrink-0 overflow-y-auto bg-bg">
      {held && (
        <div role="alert" className={ROW}>
          <div className={WORDS}>
            <AlertTriangle className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
            <p className="min-w-0 flex-1">
              <span className="font-semibold">{PAGE_SYNC_HELD}</span> {RESTORE_HELD}
            </p>
          </div>
          {/* No dismiss: the page stays this way until it reloads. */}
          <Button
            type="button"
            size="sm"
            onClick={() => window.location.reload()}
            className="gap-1.5"
          >
            <RotateCw aria-hidden="true" />
            Reload page
          </Button>
        </div>
      )}
      {notSaving && (
        <div role="alert" className={ROW}>
          <div className={WORDS}>
            <AmrStill picture={AMR_BACKUP} size="xs" decorative className="-my-1" />
            <p className="min-w-0 flex-1">
              <span className="font-semibold">This browser stopped saving your work.</span> Its
              storage is full or blocked, so changes will be lost when you close or reload the page.
              Download a backup now, then free up space or use another browser.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" size="sm" onClick={download} className="gap-1.5">
              <Download aria-hidden="true" />
              Download backup
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={dismiss}
              aria-label="Dismiss storage warning"
            >
              <X aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
      {refused && (
        <div role="alert" className={ROW}>
          <AlertTriangle className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <p className="min-w-0 flex-1 break-words">
            <span className="font-semibold">Your account refused some of your changes.</span>{" "}
            They&apos;re saved in this browser only, so your other devices won&apos;t have them:{" "}
            {refused}. Download a backup to keep them safe.
          </p>
          <Button type="button" size="sm" onClick={download} className="gap-1.5">
            <Download aria-hidden="true" />
            Download backup
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={dismissRefused}
            aria-label="Dismiss account warning"
          >
            <X aria-hidden="true" />
          </Button>
        </div>
      )}
    </div>
  );
}
