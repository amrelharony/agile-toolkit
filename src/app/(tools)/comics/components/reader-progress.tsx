"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { PersonBadge } from "@/components/ink/person-badge";
import { Tally } from "@/components/ink/tally";
import Link from "@/components/motion/transition-link";
import { Card, CardContent } from "@/components/ui/card";
import { comicHref } from "@/lib/comics/entry";
import {
  READ_EVENT,
  lovedStories,
  readStories,
  readingTotals,
  totalSeconds,
  weekStreak,
} from "@/lib/comics/reading";
import { HEART } from "@/lib/ink/drawings/marks";
import { CAST_MET, COMICS_READ, TIME_READING } from "@/lib/ink/drawings/options/comics";
import { useVipHint } from "@/lib/vip/use-vip-hint";
import { SUNDAYS, Sundays } from "./sundays";

/** Where a VIP meets everyone, with what each one wants and does. */
const MEET_THE_CAST = "/meet-the-cast";

export interface MetCharacter {
  name: string;
  /** The first story this browser read them in. */
  ep: number;
}

/**
 * The cast this browser has met: each name in `cast` that appears in a story it
 * has read, with the first such story (read order, then number). Names a story
 * lists that aren't in the cast count for nothing.
 */
export function metCast(
  cast: readonly string[],
  stories: readonly { ep: number; castNames: readonly string[] }[],
  read: readonly { ep: number }[]
): MetCharacter[] {
  const byEp = new Map(stories.map((s) => [s.ep, s.castNames]));
  const met = new Map<string, number>();
  for (const { ep } of read) {
    for (const name of byEp.get(ep) ?? []) {
      if (cast.includes(name) && !met.has(name)) met.set(name, ep);
    }
  }
  return cast.flatMap((name) => (met.has(name) ? [{ name, ep: met.get(name)! }] : []));
}

/**
 * "under 1 min", "25 min", "1 h 20 min": the reader's own reading time. The
 * first paint always shows the first, so it's no wider than the figures that
 * replace it: the chip never loses a line and moves the page.
 */
export function readingTimeLabel(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 1) return "under 1 min";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/**
 * Read after mount and after each story counts: the server knows nothing of
 * this browser. `read` is this era's stories only (for the cast met), while the
 * count, the streak and the time include the old weekly stories retired at the
 * reset (lib/comics/reading).
 */
function useReading() {
  const [read, setRead] = useState<{ ep: number; at: string }[]>([]);
  const [totals, setTotals] = useState<{ stories: number; readAt: string[] }>({
    stories: 0,
    readAt: [],
  });
  const [loved, setLoved] = useState<{ ep: number; at: string }[]>([]);
  const [seconds, setSeconds] = useState(0);
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const update = () => {
      setRead(readStories());
      setTotals(readingTotals());
      setLoved(lovedStories());
      setSeconds(totalSeconds());
      setNow(new Date());
    };
    update();
    window.addEventListener(READ_EVENT, update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener(READ_EVENT, update);
      window.removeEventListener("storage", update);
    };
  }, []);
  const streak = now ? weekStreak(totals.readAt, now) : 0;
  return { read, stories: totals.stories, loved, seconds, streak };
}

function streakText(streak: number) {
  return `Weeks in a row: ${streak}`;
}

/**
 * One of the reader's figures: a drawing of what is counted, its name, and the
 * figure itself large under it. `children` is the whole of it in words, for a
 * screen reader, which would otherwise hear a name and a number apart.
 */
function Figure({
  art,
  name,
  value,
  children,
}: {
  art: ReactNode;
  name: string;
  value: ReactNode;
  children: ReactNode;
}) {
  return (
    <span className="relative flex min-h-[4.875rem] items-center gap-2 rounded-lg border border-border px-2 py-1.5 text-text sm:min-h-[3.75rem] sm:gap-3 sm:px-3">
      {art}
      <span className="sr-only">{children}</span>
      <span aria-hidden="true" className="min-w-0">
        <span className="block text-xs text-sub">{name}</span>
        <span className="block text-balance font-data text-base font-semibold leading-6 lg:text-lg lg:leading-6">
          {value}
        </span>
      </span>
    </span>
  );
}

const FIGURE_ART = "h-9 w-9 shrink-0 sm:h-10 sm:w-10";

/**
 * On /comics: how many stories the reader has read, their reading time and
 * weekly streak, the cast they've met and the stories they love. The same
 * height from the first paint, numbers filled in after, so nothing below it
 * moves; the lists wait in closed disclosures, which keeps a phone's page short.
 * Nothing leaves the browser.
 */
export function ReaderProgress({
  cast,
  stories,
}: {
  cast: readonly string[];
  stories: readonly { ep: number; castNames: readonly string[]; title?: string }[];
}) {
  const { read, stories: storiesRead, loved, seconds, streak } = useReading();
  const vip = useVipHint();
  const met = useMemo(() => metCast(cast, stories, read), [cast, stories, read]);
  const titles = useMemo(() => new Map(stories.map((s) => [s.ep, s.title])), [stories]);
  // Only stories that are out: one loved early on the read-ahead page waits here
  // until its Sunday, rather than linking to "coming soon".
  const lovedOut = useMemo(() => loved.filter(({ ep }) => titles.has(ep)), [loved, titles]);

  return (
    <section aria-labelledby="reader-progress-heading">
      <Card>
        <CardContent className="@container space-y-3 p-4 sm:p-6">
          <h2 id="reader-progress-heading" className="font-display font-semibold text-text">
            Your reading
          </h2>
          {/* Each figure holds its lines and its drawing from the first paint (a
              time takes two on a phone), so the numbers filling in never move the
              page. Two across, or one where there's no room for two. */}
          <p className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,max(7.75rem,50%_-_0.5rem)),1fr))] gap-2 text-sm @[53rem]:grid-cols-4">
            <Figure
              art={<InkArt drawing={COMICS_READ} still className={FIGURE_ART} />}
              name="Stories read"
              value={storiesRead}
            >
              Stories read: {storiesRead}
            </Figure>
            <Figure
              art={<InkArt drawing={TIME_READING} still className={FIGURE_ART} />}
              name="Time reading"
              value={readingTimeLabel(seconds)}
            >
              Time reading: {readingTimeLabel(seconds)}
            </Figure>
            <Figure
              art={<Sundays weeks={streak} className={FIGURE_ART} />}
              name="Weeks in a row"
              value={streak}
            >
              {streakText(streak)}
            </Figure>
            <Figure
              art={<InkArt drawing={CAST_MET} still className={FIGURE_ART} />}
              name="Cast met"
              value={`${met.length} of ${cast.length}`}
            >
              Cast met: {met.length} of {cast.length}
            </Figure>
          </p>
          <details className="group">
            <summary className="min-h-11 cursor-pointer py-2 font-medium text-text">
              Cast you&apos;ve met
            </summary>
            {met.length === 0 ? (
              <p className="mt-2 text-sm text-sub">
                Each story you read to the end adds its colleagues here.
              </p>
            ) : (
              <ul className="mt-2 grid list-none grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                {met.map((m) => (
                  <li key={m.name}>
                    <Link
                      href={comicHref(m.ep)}
                      prefetch={false}
                      className="flex h-full min-h-11 flex-col items-center rounded-lg border-2 border-border bg-card p-3 pt-2 text-center hover:border-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      {/* A name badge: its slot, then who wears it. */}
                      <span
                        aria-hidden="true"
                        className="ink-slot mb-2 h-1.5 w-8 rounded-full border-[1.5px] border-sub bg-surface-deep"
                      />
                      <PersonBadge name={m.name} className="mb-1.5 h-10 w-10 text-sm" />
                      <span className="font-medium text-text">{m.name}</span>
                      <span className="text-balance text-xs text-sub">
                        First met in episode {m.ep}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {cast.length > met.length && met.length > 0 ? (
              <p className="mt-3 text-sm text-sub">
                <Tally
                  shape="head"
                  tone="accent2"
                  count={met.length}
                  of={cast.length}
                  limit={60}
                  className="ink-slot mb-1.5 flex"
                />
                {cast.length - met.length} more to meet in the weekly stories.
              </p>
            ) : null}
            {vip ? (
              <p className="mt-2 text-sm">
                <Link href={MEET_THE_CAST} className="font-medium text-accent underline">
                  Meet the whole cast
                </Link>
              </p>
            ) : null}
          </details>
          <details>
            <summary className="min-h-11 cursor-pointer py-2 font-medium text-text">
              Stories you loved ({lovedOut.length})
            </summary>
            {lovedOut.length === 0 ? (
              <p className="mt-2 text-sm text-sub">
                Press &ldquo;Love this&rdquo; under a story to keep it here.
              </p>
            ) : (
              <ul className="mt-2 list-none space-y-1">
                {lovedOut.map(({ ep }) => (
                  <li key={ep} className="flex items-center gap-2">
                    <InkArt drawing={HEART} still className="h-4 w-4 shrink-0" />
                    <Link
                      href={comicHref(ep)}
                      prefetch={false}
                      className="inline-flex min-h-11 items-center font-medium text-accent underline"
                    >
                      {titles.get(ep)}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </details>
        </CardContent>
      </Card>
    </section>
  );
}

/**
 * At the end of a story: the streak, updated the moment this story counts as
 * read. One line from the first paint, so the page doesn't move.
 */
export function StreakNote() {
  const { stories, streak } = useReading();
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {/* The same Sundays as on /comics, one ticked for each week in the streak. */}
      <Tally shape="slip" count={Math.min(streak, SUNDAYS)} of={SUNDAYS} className="ink-slot" />
      <p className="text-sm text-sub" aria-live="polite">
        {stories === 0
          ? "Read a story each week to build a streak."
          : `${streakText(streak)}. A new story comes out every Sunday.`}
      </p>
    </div>
  );
}
