"use client";

import { useCallback, useState, type CSSProperties } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { artLoading, panelImageUrl, stripArtLoading } from "@/lib/comics/images";
import { stripRatio, stripShape } from "@/lib/comics/strip-layout";
import type { Panel } from "@/lib/comics/types";
import { cn } from "@/lib/utils";
import { PanelOverlay } from "./panel-overlay";
import { PanelTranscript } from "./panel-transcript";

/**
 * A story's panels. On a phone they stack, full width. Wider, `grid` (the book's
 * posters, the portal's preview) is two columns; `strip` (a weekly story) lays
 * the panels out as drawn, by their shape (lib/comics/strip-layout): a 2 x 2
 * or a pair in one white frame, or a single panel, at most 48rem wide and,
 * with a mouse, no wider than lets the whole strip fit under the header. The
 * older stories' four 3:2 panels keep the grid either way.
 *
 * Every page gets the 768 px file (a weekly edition's own, smaller, file), and
 * there is no srcset on purpose: a 3x phone would pick the 1536 px one, and on
 * the free tier that download allowance is shared with sign-in and sync. The
 * first panel, what the page opens on, loads with the HTML at high priority. A
 * strip is the whole story, so the rest load with it; a grid's wait until they
 * near the screen.
 *
 * The transcript is always in the page, in each panel's caption, because the
 * speech is baked into the art and a screen reader can't get it any other way.
 * The button under the art shows the same words to everyone else, in one block
 * that screen readers skip, so they don't hear it twice.
 */
export function ComicPanels({
  panels,
  title,
  layout = "grid",
}: {
  panels: readonly Panel[];
  title: string;
  layout?: "grid" | "strip";
}) {
  const [open, setOpen] = useState<number | null>(null);
  const [showTranscript, setShowTranscript] = useState(false);
  const close = useCallback(() => setOpen(null), []);

  if (panels.length === 0) return null;

  const shape = layout === "strip" ? stripShape(panels) : "grid";
  const strip = shape !== "grid";
  // One frame round the lot, as drawn; a single panel or a grid frames each.
  const framed = shape === "square" || shape === "pair";

  return (
    <section
      aria-label="Comic panels"
      className={
        strip
          ? "mx-auto w-full max-w-[48rem] space-y-3 md-fine:max-w-[min(48rem,calc((100svh-var(--header-h,56px)-1.5rem)*var(--strip-ratio,1)))]"
          : "space-y-3"
      }
      style={strip ? ({ "--strip-ratio": stripRatio(shape, panels) } as CSSProperties) : undefined}
    >
      <ol
        className={
          framed
            ? "panel grid list-none gap-2 bg-white p-2 sm:grid-cols-2"
            : shape === "single"
              ? "grid list-none"
              : "grid list-none gap-3 sm:grid-cols-2"
        }
      >
        {panels.map((panel, i) => (
          // The portal can give two panels one upload, so the place counts too.
          <li key={`${i}:${panel.pathSmall}`}>
            <figure>
              <button
                type="button"
                onClick={() => setOpen(i)}
                aria-label={`Open panel ${i + 1} of ${panels.length} full screen`}
                className={
                  framed
                    ? "block w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    : "panel block w-full overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                }
              >
                {/* Plain <img>: the optimiser would add another copy of every
                    panel to the download bill, and the real size stops the page
                    jumping as each one loads. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={panelImageUrl(panel.pathSmall)}
                  width={panel.width}
                  height={panel.height}
                  alt={panel.alt}
                  {...(strip ? stripArtLoading(i) : artLoading(i === 0))}
                  decoding="async"
                  className="h-auto w-full"
                />
              </button>
              {/* The button's label hides the picture's alt, so the caption
                  carries it, with the words, for screen readers. */}
              <figcaption className="sr-only">
                <PanelTranscript panel={panel} />
              </figcaption>
            </figure>
          </li>
        ))}
      </ol>
      <div className="flex justify-end">
        <Button
          type="button"
          variant="outline"
          aria-expanded={showTranscript}
          onClick={() => setShowTranscript((v) => !v)}
        >
          Transcript
          <ChevronDown
            aria-hidden="true"
            className={cn("motion-safe:transition-transform", showTranscript && "rotate-180")}
          />
        </Button>
      </div>
      {/* Hidden from screen readers: the captions above already read it out. */}
      {showTranscript ? (
        <div aria-hidden="true" data-transcript="" className="space-y-3 text-sm text-sub">
          {panels.map((panel, i) => (
            <div key={`${i}:${panel.pathSmall}`} className="space-y-1">
              <p className="font-semibold text-text">Panel {i + 1}</p>
              <PanelTranscript panel={panel} />
            </div>
          ))}
        </div>
      ) : null}
      {open !== null && panels[open] ? (
        <PanelOverlay
          panels={panels}
          index={open}
          title={title}
          fitNarrow={layout === "strip"}
          onClose={close}
          onMove={setOpen}
        />
      ) : null}
    </section>
  );
}
