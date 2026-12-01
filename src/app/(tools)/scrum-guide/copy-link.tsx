"use client";

import { Check, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useFlash } from "@/hooks/use-flash";
import { guideHref, type GuideSectionId } from "@/lib/scrum-guide/ids";
import { copyToClipboard } from "@/lib/utils/clipboard";
import { toast } from "@/lib/utils/toast";

/** Said in place once a part's link is on the clipboard. */
export const LINK_COPIED = "Link copied.";

/**
 * "Copy link" beside a part of the Guide: copies the address that opens the
 * Reader at that part (`/scrum-guide#sg-<id>`) and says "Link copied." in
 * place. A client island in the server-rendered Reader.
 */
export function CopyLink({ id, title }: { id: GuideSectionId; title: string }) {
  const { flash, isFlashing } = useFlash();
  const copied = isFlashing();
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      className="gap-1 text-sub"
      aria-label={copied ? LINK_COPIED : `Copy link to ${title}`}
      onClick={async () => {
        const url = `${window.location.origin}${guideHref(id)}`;
        if (await copyToClipboard(url)) flash(LINK_COPIED);
        else toast.error("Couldn't copy the link. Copy it from the address bar instead.");
      }}
    >
      {copied ? <Check aria-hidden="true" /> : <Link2 aria-hidden="true" />}
      {copied ? LINK_COPIED : "Copy link"}
    </Button>
  );
}
