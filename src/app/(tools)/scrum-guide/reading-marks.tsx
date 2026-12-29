"use client";

import { StepMark } from "@/components/ink/ink-circle";
import { nib } from "@/lib/ink/draft";
import { GUIDE_TOP_SECTIONS, type GuideSectionId } from "@/lib/scrum-guide/ids";
import { readReadingPlace, useGuideReading } from "./reading-store";

/** One page with its corner turned down, 20 wide and 24 high. */
const PAGE = "M3.4 3.4L12.2 3.2L16.8 7.6L16.6 21.2L3.2 21Z";
const PAGE_INK = nib(`${PAGE}M12.2 3.2L12.4 7.8L16.8 7.6M6.4 12.2L13.4 12M6.4 16L11.4 16`, 1.7, 4);
const RIBBON = "M5.4 1.4L10.4 1.2L10.6 13.6L8 11.2L5.6 13.8Z";
const RIBBON_INK = nib(RIBBON, 1.4, 2);
const PAGE_PAINT = { fill: "var(--tool-pigment, var(--pigment-accent))" };

/**
 * The Guide's eight parts as small pages, in its order: the ones read are inked
 * and painted, the rest are dashed, and a ribbon hangs from the one to pick up at.
 * Decorative: the count and the link beside it say both.
 */
export function ReadingPages({
  read,
  pickUp,
}: {
  read: readonly GuideSectionId[];
  pickUp?: GuideSectionId;
}) {
  return (
    <span className="inline-flex shrink-0 gap-0.5" aria-hidden="true" data-reading-pages="">
      {GUIDE_TOP_SECTIONS.map((part) => {
        const isRead = read.includes(part.id);
        return (
          <svg
            key={part.id}
            viewBox="0 0 20 24"
            className="pointer-events-none h-7 w-[1.45rem] shrink-0"
            focusable="false"
            data-page={isRead ? "read" : "unread"}
          >
            {isRead ? (
              <>
                <path className="ink-paint ink-fill-paper" d={PAGE} />
                <path className="ink-paint" d={PAGE} style={PAGE_PAINT} />
                <path className="ink-fill-ink" d={PAGE_INK} />
              </>
            ) : (
              <path
                className="ink-rule ink-tone-sub"
                d={PAGE}
                strokeWidth={1.3}
                strokeDasharray="2.2 2.4"
              />
            )}
            {part.id === pickUp && (
              <g data-ribbon="">
                <path className="ink-paint ink-fill-paper" d={RIBBON} />
                <path className="ink-paint ink-fill-danger" d={RIBBON} />
                <path className="ink-fill-ink" d={RIBBON_INK} />
              </g>
            )}
          </svg>
        );
      })}
    </span>
  );
}

/** A part's mark in the Contents: ticked once read, painted where to pick up. Decorative. */
export function PartMark({ id }: { id: GuideSectionId }) {
  const state = useGuideReading((s) => {
    const { read, last } = readReadingPlace(s);
    return read.includes(id) ? "done" : last === id ? "now" : "next";
  });
  const seed = GUIDE_TOP_SECTIONS.findIndex((part) => part.id === id) + 1;
  return <StepMark state={state} seed={seed} decorative className="h-5 w-5" />;
}
