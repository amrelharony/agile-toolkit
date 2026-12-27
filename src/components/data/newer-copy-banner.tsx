"use client";

import { saveAs } from "file-saver";
import { Download, Info, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMounted } from "@/hooks/use-mounted";
import { discardNewerCopy, newerCopyText, useNewerCopy } from "@/lib/stores/newer-copy";
import { undoable } from "@/lib/utils/undoable";
import { todayLocalISO } from "@/lib/utils/formatters";

/**
 * Shown when this browser has a copy saved by a newer version of the app
 * (audit V3 DATA-09, lib/stores/newer-copy): one this page load found, or
 * one an earlier load kept aside, offered on every load until it's
 * discarded. It is kept aside, or held in memory when there was no room, and
 * offered here as a download; downloading leaves it kept. Discard removes it,
 * with Undo. Saving goes on: a signed-in owner's edits still sync, so nothing
 * here says they aren't saved. Read from the store after mount, not sent as a
 * toast: the workspace can load before the page's toaster is listening.
 * `data-chrome`: it waits while presenting, off the shared screen.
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
    saveAs(
      new Blob([text], { type: "application/json" }),
      `agile-toolkit-newer-copy-${todayLocalISO()}.json`
    );
  };

  const discard = () => {
    let putBack = () => {};
    undoable({
      label: "Discarded the newer copy",
      apply: () => {
        putBack = discardNewerCopy(found.key);
      },
      revert: () => putBack(),
    });
  };

  const earlier = found.keptAside && found.earlier;
  return (
    <div
      role="status"
      data-chrome="newer-copy"
      className="flex flex-wrap items-center gap-3 border-b border-border bg-surface px-4 py-2.5 text-sm text-text"
    >
      {/* basis: with less room than that beside the buttons (a phone), the
          words take the whole line, and the buttons go under them together. */}
      <div className="flex min-w-0 flex-1 basis-72 items-center gap-3">
        <Info className="h-4 w-4 shrink-0 text-sub" aria-hidden="true" />
        <p className="min-w-0 flex-1">
          <span className="font-semibold">
            {earlier
              ? "A copy saved by a newer version of the app is kept aside in this browser."
              : "This browser held a copy saved by a newer version of the app."}
          </span>{" "}
          {earlier
            ? "Download it or discard it."
            : `${
                found.keptAside
                  ? "It's kept aside until you discard it, and you can download it."
                  : "There wasn't room to keep it aside, so download it before you reload."
              } Changes here save over the copy in use.`}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" size="sm" variant="outline" onClick={download} className="gap-1.5">
          <Download aria-hidden="true" />
          <span>
            Download <span className="max-lg:sr-only">the newer copy</span>
          </span>
        </Button>
        {found.keptAside && (
          <Button type="button" size="sm" variant="ghost" onClick={discard} className="gap-1.5">
            <Trash2 aria-hidden="true" />
            <span>
              Discard <span className="max-lg:sr-only">the newer copy</span>
            </span>
          </Button>
        )}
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
    </div>
  );
}
