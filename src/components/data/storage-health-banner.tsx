"use client";

import { AlertTriangle, Download, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useStorageHealth } from "@/lib/stores/storage-health";
import { downloadBackup } from "@/lib/data/download-backup";

/**
 * Shown when the browser stops saving (storage full or blocked). The work
 * still exists in memory at this point, so offer the backup right here —
 * after a reload it would be gone.
 *
 * The backup holds what was saved plus every change that failed to save
 * (lib/stores/storage-health keeps those), so the file has the work as the
 * page holds it. If the storage can't be read at all, the file is partial
 * and the download says so.
 */
export function StorageHealthBanner() {
  const writeFailed = useStorageHealth((s) => s.writeFailed);
  const dismissed = useStorageHealth((s) => s.dismissed);
  const dismiss = useStorageHealth((s) => s.dismiss);
  if (!writeFailed || dismissed) return null;

  const download = () => {
    downloadBackup();
  };

  return (
    <div
      role="alert"
      className="sticky top-0 z-[60] flex flex-wrap items-center gap-3 border-b border-warning/40 bg-warning/10 px-4 py-2.5 text-sm text-text backdrop-blur"
    >
      <AlertTriangle className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
      <p className="min-w-0 flex-1">
        <span className="font-semibold">This browser stopped saving your work.</span> Its storage is
        full or blocked, so changes will be lost when you close or reload the page. Download a
        backup now, then free up space or use another browser.
      </p>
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
  );
}
