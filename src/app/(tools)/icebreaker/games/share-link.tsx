"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Share2 } from "lucide-react";
import { QrCode } from "@/components/collab/qr-code";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";

/**
 * A play link (bingo cards, escape clues) to hand round: a QR code when the
 * link is short enough for one, Copy the link, and Share where the browser
 * can, with the game's own line under it. Nothing is sent from here: the
 * host passes the link on however they like. Shown by a button that goes
 * away (Share cards, Send clue links), it takes focus on Copy the link.
 */
export function ShareLink({
  link,
  qrLabel,
  shareTitle,
  focusOnMount = false,
  children,
}: {
  link: string;
  /** What the QR code opens, for screen readers. */
  qrLabel: string;
  /** The title the share sheet shows. */
  shareTitle: string;
  /** Focus Copy the link once it shows (the button that showed it is gone). */
  focusOnMount?: boolean;
  /** The game's line about the link. */
  children?: ReactNode;
}) {
  const [canShare, setCanShare] = useState(false);
  const copyRef = useRef<HTMLButtonElement>(null);
  const takeFocus = useRef(focusOnMount);
  useEffect(() => {
    setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function");
    if (takeFocus.current) copyRef.current?.focus();
  }, []);

  const share = () => {
    void navigator.share({ title: shareTitle, url: link }).catch(() => {
      /* closed, or not allowed: Copy the link still works */
    });
  };

  return (
    <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start">
      {/* A poster to point a phone at. The code keeps its own white margin inside it. */}
      <div className="ink-box taped w-fit shrink-0 p-2">
        <QrCode
          text={link}
          label={qrLabel}
          className="w-40"
          fallback={
            <p className="max-w-xs text-xs text-sub">
              This link is too long for a QR code. Copy it or share it instead.
            </p>
          }
        />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="min-w-0 break-all rounded-md border border-border bg-surface px-2 py-1.5 font-data text-xs text-text">
          {link}
        </p>
        <div className="flex flex-wrap gap-2">
          <CopyButton ref={copyRef} text={link} label="Copy the link" announcement="Link copied" />
          {canShare && (
            <Button type="button" variant="outline" size="sm" className="gap-1" onClick={share}>
              <Share2 aria-hidden="true" />
              Share
            </Button>
          )}
        </div>
        {children && <div className="text-xs text-sub">{children}</div>}
      </div>
    </div>
  );
}
