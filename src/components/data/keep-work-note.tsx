"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useOwnerState } from "@/lib/auth/use-is-owner";
import { subscribeLastBackup } from "@/lib/data/backup-meta";
import {
  LOOK_AGAIN_MS,
  deletedAfterAWeekText,
  deletesUnvisited,
  readWorkOnlyHere,
  type WorkOnlyHere,
} from "@/lib/data/backup-reminder";
import { downloadBackup, downloadedText } from "@/lib/data/download-backup";

/** The work here that is in no file, kept current; null in a browser that doesn't delete it. */
function useWorkOnlyHere(): WorkOnlyHere {
  const [only, setOnly] = useState<WorkOnlyHere>(null);
  useEffect(() => {
    if (!deletesUnvisited()) return;
    const look = () => setOnly(readWorkOnlyHere());
    look();
    const timer = window.setInterval(look, LOOK_AGAIN_MS);
    const stop = subscribeLastBackup(look);
    return () => {
      window.clearInterval(timer);
      stop();
    };
  }, []);
  return only;
}

/**
 * At the foot of a tool, in Safari only: this work is in no file, and Safari
 * deletes it after a week without a visit. The weekly toast (BackupReminder)
 * can't say it on the pages run live with a team: a team that opens the Retro
 * Board every two weeks, and nothing else, lost each retro without a word.
 *
 * It stays while there is work to lose and says when the file is saved in the
 * same place, so the button a keyboard user pressed doesn't vanish under them.
 */
export function KeepWorkNote() {
  const { visitor } = useOwnerState();
  const only = useWorkOnlyHere();
  const [saved, setSaved] = useState<string | null>(null);
  if (!visitor || (only === null && saved === null)) return null;
  return (
    <aside
      aria-label="Backup"
      // Hidden while presenting: it is the facilitator's, not the room's.
      data-chrome="keep-work"
      className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border border-border bg-card p-4"
    >
      <p role="status" className="min-w-[min(16rem,100%)] flex-1 text-sm text-text">
        {only ? deletedAfterAWeekText(only) : saved}
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          const { items, partial } = downloadBackup();
          // A partial file says so in its own warning.
          if (!partial) setSaved(downloadedText(items));
        }}
      >
        <Download aria-hidden="true" />
        Download backup
      </Button>
    </aside>
  );
}
