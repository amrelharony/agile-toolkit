"use client";

import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useFlash } from "@/hooks/use-flash";
import type { GuideSectionId } from "@/lib/scrum-guide/ids";
import { copyToClipboard } from "@/lib/utils/clipboard";
import { toast } from "@/lib/utils/toast";

/** Said in place once a part is on the clipboard. */
export const PART_COPIED = "Part copied with its credit.";

/**
 * "Copy this part": copies a part of the Guide (with its sub-parts) as
 * Markdown, unchanged, with the full credit under it. The Guide's text and
 * the Markdown writer load only on the click, so the text never rides in the
 * page's JavaScript (ExportButton's eager `markdown` would put it there).
 */
export function CopyPart({ id, title }: { id: GuideSectionId; title: string }) {
  const { flash, isFlashing } = useFlash();
  const copied = isFlashing();
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      className="gap-1 text-sub"
      aria-label={copied ? PART_COPIED : `Copy this part: ${title}`}
      onClick={async () => {
        let text = "";
        try {
          const [{ GUIDE_2020 }, { partToMarkdown }] = await Promise.all([
            import("@/lib/scrum-guide/guide-2020"),
            import("./markdown"),
          ]);
          text = partToMarkdown(GUIDE_2020, id);
        } catch {
          text = "";
        }
        if (text && (await copyToClipboard(text))) flash(PART_COPIED);
        else toast.error("Couldn't copy this part. Try again.");
      }}
    >
      {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      {copied ? "Part copied" : "Copy this part"}
    </Button>
  );
}
