"use client";

import { useState } from "react";
import Script from "next/script";
import { Rotate3d } from "lucide-react";
import { Button } from "@/components/ui/button";
import { COVER_URL } from "@/lib/book/art";

/** Keep the full-size cover available if the interactive viewer can't load. */
export function BookPreview() {
  const [ready, setReady] = useState(false);
  return (
    <>
      <Script src="/comic-preview.js" strategy="afterInteractive" onReady={() => setReady(true)} />
      {ready ? (
        <Button
          type="button"
          variant="outline"
          className="w-full min-h-11 md-fine:h-11"
          data-comic-preview=""
          aria-haspopup="dialog"
        >
          <Rotate3d aria-hidden="true" />
          3D preview
        </Button>
      ) : (
        <Button variant="outline" className="w-full min-h-11 md-fine:h-11" asChild>
          <a href={COVER_URL}>View full cover</a>
        </Button>
      )}
    </>
  );
}
