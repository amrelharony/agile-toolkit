"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import Script from "next/script";
import { Rotate3d } from "lucide-react";
import { Button } from "@/components/ui/button";
import { COVER_URL, VOLUME_TWO_COVER_URL } from "@/lib/book/art";

const ViewerReady = createContext(false);

/** Load the viewer once. Both volumes switch from cover links at the same time. */
export function BookViewer({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  return (
    <ViewerReady.Provider value={ready}>
      <Script src="/comic-preview.js" strategy="afterInteractive" onReady={() => setReady(true)} />
      {children}
    </ViewerReady.Provider>
  );
}

export function BookPreview({ volume }: { volume: 1 | 2 }) {
  const ready = useContext(ViewerReady);
  return ready ? (
    <Button
      type="button"
      variant="outline"
      className="w-full min-h-11 md-fine:h-11"
      data-comic-preview={volume}
      aria-haspopup="dialog"
      aria-label={`3D preview of Volume ${volume}`}
    >
      <Rotate3d aria-hidden="true" />
      3D preview
    </Button>
  ) : (
    <Button variant="outline" className="w-full min-h-11 md-fine:h-11" asChild>
      <a
        href={volume === 2 ? VOLUME_TWO_COVER_URL : COVER_URL}
        aria-label={`View full cover of Volume ${volume}`}
      >
        View full cover
      </a>
    </Button>
  );
}
