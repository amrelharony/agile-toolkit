/**
 * The one backup download: everything this browser holds for the toolkit,
 * as a file, with the time remembered. The "Your data" dialog, the weekly
 * reminder, the "stopped saving" banner and the Close sprint dialog all
 * offer it, and each used to carry its own copy of these lines.
 *
 * It only ever runs on a click: nothing here writes a file on its own.
 */

import { saveAs } from "file-saver";
import { backupFilename, collectBackup, serializeBackup, workSize } from "@/lib/data/backup";
import { recordBackup } from "@/lib/data/backup-meta";
import { toast } from "@/lib/utils/toast";

export interface DownloadedBackup {
  /** How many items the file holds. */
  items: number;
  /**
   * The browser wouldn't let the toolkit read its storage, so the file holds
   * only the changes that didn't save (none saved when there were none).
   * The user is told, and it doesn't count as the last backup.
   */
  partial: boolean;
}

/** What a download says in place once the file is saved: "Backup downloaded: 1 item saved." */
export function downloadedText(items: number): string {
  return `Backup downloaded: ${items === 1 ? "1 item" : `${items} items`} saved.`;
}

/** Download the backup file and remember when. */
export function downloadBackup(): DownloadedBackup {
  const backup = collectBackup();
  const items = Object.keys(backup.keys).length;
  const partial = backup.partial === true;
  if (partial && items === 0) {
    toast.warning("Nothing to back up", {
      description:
        "This browser won't let the toolkit read its saved data, and no changes are waiting to be saved.",
    });
    return { items, partial };
  }
  const blob = new Blob([serializeBackup(backup)], { type: "application/json" });
  saveAs(blob, backupFilename());
  if (partial) {
    toast.warning("This backup is only part of your data", {
      description: `This browser won't let the toolkit read its saved data. The file holds only the ${items === 1 ? "1 item" : `${items} items`} that didn't save. Keep your older backups too.`,
    });
  } else {
    recordBackup(new Date(), workSize());
  }
  return { items, partial };
}
