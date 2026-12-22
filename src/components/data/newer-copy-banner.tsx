"use client";

import { saveAs } from "file-saver";
import { Download, Info, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMounted } from "@/hooks/use-mounted";
import { newerCopyText, useNewerCopy } from "@/lib/stores/newer-copy";

/**
 * Shown when this page loaded a copy saved by a newer version of the app
 * (audit V3 DATA-09, lib/stores/newer-copy). That copy is kept aside, or held
 * in memory when there was no room, and offered here as a download. Saving
 * goes on: a signed-in owner's edits still sync, so nothing here says they
 * aren't saved. Read from the store after mount, not sent as a toast: the
 * workspace can load before the page's toaster is listening.
 */
export function NewerCopyBanner() {
  const mounted = useMounted();
  const found = useNewerCopy((s) => s.found);
  const dismissed = useNewerCopy((s) => s.dismissed);
  const dismiss = useNewerCopy((s) => s.dismiss);
  if (!mounted || !found || dismissed) return null;

  const download = () => {
    const text = newerCopyText(found.key);
    if (text === null) return;
    const day = new Date().toISOString().slice(0, 10);
    saveAs(new Blob([text], { type: "application/json" }), `agile-toolkit-newer-copy-${day}.json`);
  };

  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-3 border-b border-border bg-surface px-4 py-2.5 text-sm text-text"
    >
      <Info className="h-4 w-4 shrink-0 text-sub" aria-hidden="true" />
      <p className="min-w-0 flex-1">
        <span className="font-semibold">
          This browser held a copy saved by a newer version of the app.
        </span>{" "}
        {found.keptAside
          ? "It's kept aside, and you can download it."
          : "There wasn't room to keep it aside, so download it before you reload."}{" "}
        Changes here save over the copy in use.
      </p>
      <Button type="button" size="sm" variant="outline" onClick={download} className="gap-1.5">
        <Download aria-hidden="true" />
        Download the newer copy
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        onClick={dismiss}
        aria-label="Dismiss the newer copy notice"
      >
        <X aria-hidden="true" />
      </Button>
    </div>
  );
}
