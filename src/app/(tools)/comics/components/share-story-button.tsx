"use client";

import { Check, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EVENT_SCENES } from "@/components/agent/mascot/engine/scenes";
import { playEventScene, useVisitOnce } from "@/lib/agent/mascot/event-scenes";
import { FIRST_WEEKLY_EP, comicHref } from "@/lib/comics/entry";
import { beaconStats } from "@/lib/comics/stats-client";
import { copyToClipboard } from "@/lib/utils/export";
import { toast } from "@/lib/utils/toast";
import { useFlash } from "@/hooks/use-flash";
import { useCounting } from "./use-counting";

/**
 * Share the address only: never where the visit came from, never a file. True
 * when it went: shared, or the link copied.
 */
async function shareStory(ep: number, title: string, onCopied: () => void): Promise<boolean> {
  const url = `${window.location.origin}${comicHref(ep)}`;
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ title, url });
      return true;
    } catch {
      // Dismissing the share sheet is a choice, not a failure.
      return false;
    }
  }
  if (await copyToClipboard(url)) {
    onCopied();
    return true;
  }
  toast.error("Couldn't copy the link");
  return false;
}

/**
 * "Share a link" for a story: the share sheet where there is one, else the
 * link copied. Beside the heart on a weekly story, beside the story buttons on
 * a book episode. A weekly story counts a share that went, anonymously.
 */
export function ShareStoryButton({
  ep,
  title,
  variant = "outline",
}: {
  ep: number;
  title: string;
  /** Outline beside the heart; ghost beside the story buttons. */
  variant?: "outline" | "ghost";
}) {
  const { flash, isFlashing } = useFlash();
  const copied = isFlashing();
  const counting = useCounting();
  const once = useVisitOnce(`story-share:${ep}`);

  const share = async () => {
    const went = await shareStory(ep, title, () => flash("Link copied"));
    if (!went) return;
    if (counting && ep >= FIRST_WEEKLY_EP) beaconStats(ep, ["share"]);
    // Shared or copied, never a dismissed sheet or a failed copy: Amr offers his copy
    // of the book with care (X006), once a visit. It shows no one receiving it.
    once(() => playEventScene(EVENT_SCENES.share));
  };

  return (
    <Button type="button" variant={variant} onClick={() => void share()}>
      {copied ? <Check aria-hidden="true" /> : <Share2 aria-hidden="true" />}
      {copied ? "Link copied" : "Share a link"}
    </Button>
  );
}
