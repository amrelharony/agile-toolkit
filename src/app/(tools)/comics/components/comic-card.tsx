import type { ReactNode } from "react";
import { CalendarLeaf } from "@/components/ink/calendar-leaf";
import { Medal } from "@/components/ink/medal";
import Link from "@/components/motion/transition-link";
import { Card } from "@/components/ui/card";
import { COMICS_ROUTE, comicHref } from "@/lib/comics/entry";
import { artLoading, panelImageUrl } from "@/lib/comics/images";
import type { StoryCover, StorySummary } from "@/lib/comics/types";
import { cn } from "@/lib/utils";
import { BlankPanel } from "./blank-panel";
import { PenLine } from "./pen-line";

/**
 * A story's picture at 768 px wide, which on a phone is already about the
 * slot's width in device pixels: its 768 × 403 cover, else its first panel's
 * 768 file. Loaded when it nears the screen, unless it's what the page opens on
 * (`priority`). The card's title names the link, so the picture itself has no
 * text alternative.
 *
 * A story card (`card`) holds it in the cover's 1200:630 shape, so a story
 * without a cover crops its first panel to the same box instead of standing
 * taller than the cards beside it. The book's pictures and the flashcards keep
 * the art's own shape.
 */
export function ComicCover({
  cover,
  priority = false,
  card = false,
}: {
  cover: StoryCover;
  priority?: boolean;
  card?: boolean;
}) {
  return (
    // Plain <img>: the art is already sized, and the optimiser would add a
    // second copy of every panel to the download bill.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={panelImageUrl(cover.pathSmall)}
      width={cover.width}
      height={cover.height}
      alt=""
      {...artLoading(priority)}
      decoding="async"
      className={cn("h-auto w-full bg-surface", card && "aspect-[1200/630] object-cover")}
    />
  );
}

/** "2026-12-20", in the zone the weekly slot is set in, or null for no date at all. */
function dayOf(releaseAt: string): string | null {
  const day = new Date(releaseAt);
  return Number.isNaN(day.getTime()) ? null : day.toISOString().slice(0, 10);
}

export function ComicCard({
  story,
  href = comicHref(story.ep),
  note,
  mark,
  place,
  releases = false,
}: {
  story: StorySummary;
  /** Where the card goes: the public story unless a page says otherwise. */
  href?: string;
  /** A short line under the lesson, like when an early story comes out. */
  note?: string;
  /** A small drawing before that line. */
  mark?: ReactNode;
  /** Its place among the readers' favourites, where it's one of the first three. */
  place?: 1 | 2 | 3;
  /** Not out yet: its release day, which `note` says, also hangs there as a calendar leaf. */
  releases?: boolean;
}) {
  const day = releases ? dayOf(story.releaseAt) : null;
  return (
    <li>
      {/* The story's header grows from this card: its link does not load
          ahead, so no transition runs and only the card's spot is kept. */}
      <Card
        data-vt-card=""
        className="h-full overflow-hidden transition-[transform,box-shadow] hover:-translate-x-px hover:-translate-y-px hover:shadow-xl"
      >
        <Link
          href={href}
          prefetch={false}
          frame
          className="block h-full rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {story.cover ? <ComicCover cover={story.cover} card /> : <BlankPanel />}
          {/* It lies under the art, never over it. */}
          <PenLine className={story.cover ? undefined : "print:hidden"} />
          <div className="flex gap-3 p-4">
            {day ? <CalendarLeaf date={day} /> : null}
            <div className="min-w-0 flex-1 @container">
              {/* Hung from the line under the picture, so nothing lies on the art. On a
                  narrow card the medal hangs under the number, not beside the title. */}
              <span
                aria-hidden="true"
                className="float-right -mt-[1.0625rem] ml-3 flex flex-col-reverse items-center gap-1 @[15rem]:flex-row @[15rem]:items-start @[15rem]:gap-1.5"
              >
                {place ? <Medal place={place} className="h-10 w-9" /> : null}
                <span className="comic-caption rounded-t-none border-t-0 px-2 pb-1 pt-1.5 font-data text-xs font-semibold leading-none">
                  {story.ep}
                </span>
              </span>
              <h3 className="font-display font-semibold text-text">{story.title}</h3>
              <p className="mt-1 line-clamp-3 text-sm text-sub">{story.lesson}</p>
              {note ? (
                <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-sub">
                  {mark}
                  {note}
                </p>
              ) : null}
            </div>
          </div>
        </Link>
      </Card>
    </li>
  );
}

/** The newest weekly stories, under a poster's episode. */
export function LatestComics({ stories }: { stories: readonly StorySummary[] }) {
  if (stories.length === 0) return null;
  return (
    <section aria-labelledby="latest-comics-heading" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="latest-comics-heading" className="font-display text-lg font-semibold text-text">
          The latest comics
        </h2>
        <Link
          href={COMICS_ROUTE}
          prefetch={false}
          className="text-sm font-medium text-text underline"
        >
          See all comics
        </Link>
      </div>
      <ul className="grid list-none gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stories.map((story) => (
          <ComicCard key={story.ep} story={story} />
        ))}
      </ul>
    </section>
  );
}
