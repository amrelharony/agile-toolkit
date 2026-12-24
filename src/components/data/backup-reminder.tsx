"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useOwnerState } from "@/lib/auth/use-is-owner";
import { downloadBackup } from "@/lib/data/download-backup";
import {
  LOOK_AGAIN_MS,
  backupReminderDue,
  deletedAfterAWeekText,
  deletesUnvisited,
  readWorkOnlyHere,
  recordBackupReminder,
} from "@/lib/data/backup-reminder";
import { isQuietRoute } from "@/lib/gamification/quiet";
import { toast } from "@/lib/utils/toast";

/** Let the page settle before nudging. */
const REMINDER_DELAY_MS = 20_000;
const BACKUP_REMINDER_TOAST_ID = "backup-reminder";

/**
 * A weekly-at-most "back up your work" toast for visitors whose only copy
 * is this browser. Renders nothing.
 *
 * It looks once, 20 seconds in. Safari's visitor who lost everything has
 * nothing to back up then: the work is made while the page is open, so there
 * it keeps looking.
 */
export function BackupReminder() {
  const { visitor } = useOwnerState();
  const pathname = usePathname();
  const quiet = isQuietRoute(pathname);

  useEffect(() => {
    if (!visitor || quiet) return;
    const deletes = deletesUnvisited();
    const look = () => {
      if (!backupReminderDue()) return;
      const only = deletes ? readWorkOnlyHere() : null;
      toast.info("Back up your toolkit data", {
        // A system nudge: held while the user types, a dialog is open, or
        // it's quiet (Focus, quiet hours, presenting), and shown after. The
        // fixed id lets a re-run replace a held copy instead of adding one,
        // and the week only starts counting once the nudge is really shown.
        kind: "system",
        id: BACKUP_REMINDER_TOAST_ID,
        onShow: () => recordBackupReminder(),
        description: only
          ? `${deletedAfterAWeekText(only)} A ${only === "all" ? "" : "new "}backup file lets you get it back.`
          : "Your work is saved only in this browser. A backup file lets you get it back if site data is cleared.",
        duration: 15_000,
        action: {
          label: "Download backup",
          onClick: () => {
            downloadBackup();
          },
        },
      });
    };
    let again: number | undefined;
    const first = window.setTimeout(() => {
      look();
      if (deletes) again = window.setInterval(look, LOOK_AGAIN_MS);
    }, REMINDER_DELAY_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(again);
    };
  }, [visitor, quiet]);

  return null;
}
