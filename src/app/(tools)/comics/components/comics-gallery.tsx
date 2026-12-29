"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { InkArt } from "@/components/ink/ink-art";
import Link from "@/components/motion/transition-link";
import { ArrowRight, HeartHandshake, SearchX } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Eyebrow } from "@/components/ui/eyebrow";
import { Field } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useIsOwner } from "@/lib/auth/use-is-owner";
import { BOOK_PATH } from "@/lib/book/book";
import { FLASHCARDS_ROUTE, comicHref } from "@/lib/comics/entry";
import { PRINT_THEMES, printTheme, type PrintThemeName } from "@/lib/comics/print-themes";
import { GUESTBOOK_ROUTE } from "@/lib/comics/guestbook";
import { themeLabel } from "@/lib/comics/themes";
import { whenSeen } from "@/lib/motion/when-seen";
import type { StoryCover, StorySummary } from "@/lib/comics/types";
import { CountDisclosure, VisitRecorder } from "@/components/visits/visit-recorder";
import { BlankPanel } from "./blank-panel";
import { ComicCard, ComicCover } from "./comic-card";
import { PrintSeal } from "./print-seal";
import { PrintThemeChip } from "./print-theme-chip";
import { ReplayIntro } from "./intro/replay-intro";
import { ReaderProgress } from "./reader-progress";
import { FLOURISH, HEART } from "@/lib/ink/drawings/marks";
import { comicsArt } from "@/lib/ink/drawings/pages/comics";
import { AMR_NO_MATCH_FILTER } from "@/lib/mascot/pictures/no-match-filter";

const ALL = "all";

/** Weekly cards listed before "Show more stories": the editions run to the hundreds. */
const GALLERY_PAGE = 24;

/** A book episode, as the index lists it. */
export interface IndexEpisode {
  ep: number;
  title: string;
  theme: PrintThemeName;
  /** The poster's first panel, when there's a Supabase address to load it from. */
  cover?: StoryCover | null;
}

function sortedUnique(values: readonly string[]): string[] {
  return Array.from(new Set(values)).sort((a, b) => a.localeCompare(b));
}

/** A touch target's height for every reader, so the owner's link adds none. */
const PORTAL_ROW_HEIGHT = "pointer-coarse:min-h-11";

/**
 * Only the verified owner ever sees a way to the portal. That's known once
 * sign-in has been checked, after the page has painted, so the link joins a
 * row that's there for every reader and already as tall as it is: on a line of
 * its own it pushed the whole page down as it appeared. The row never wraps,
 * since a second line would move the page all the same; where the row is too
 * narrow for both (a 320px phone, a tablet with the sidebar pinned open) the
 * link gives way, cut short, and the story's button keeps its size.
 */
function OwnerPortalLink() {
  const isOwner = useIsOwner();
  if (!isOwner) return null;
  return (
    <Link
      className="inline-flex min-w-0 items-center text-sm text-accent underline pointer-coarse:min-h-11"
      href="/settings/comics"
      prefetch={false}
    >
      <span className="truncate">Comics portal</span>
    </Link>
  );
}

function ThisWeek({ story }: { story: StorySummary }) {
  return (
    <section aria-labelledby="this-week-heading" className="@container">
      <Card className="grid @[40rem]:grid-cols-2 @[52rem]:grid-cols-[minmax(0,1.14fr)_minmax(0,1fr)]">
        {/* A panel cut from the page, the next sheet under it. */}
        <div className="p-4 pb-2 pr-6 sm:p-6 sm:pb-2 sm:pr-8 @[40rem]:pb-8 @[40rem]:pr-3">
          <div className="relative">
            <span
              aria-hidden="true"
              className="ink-slot absolute inset-0 translate-x-2 translate-y-2 rounded-[6px_4px_7px_5px] border-[1.5px] border-sub bg-surface-deep"
            />
            <div className="relative overflow-hidden rounded-[5px_7px_4px_6px] border-2 border-text">
              {/* What /comics opens on, and the book intro's window shares the file. */}
              {story.cover ? <ComicCover cover={story.cover} priority card /> : <BlankPanel />}
            </div>
          </div>
        </div>
        <div className="space-y-3 p-4 sm:p-6">
          <Eyebrow className="comic-caption w-fit px-2.5 py-1 text-text">
            This week&apos;s story
          </Eyebrow>
          <div>
            <h2 id="this-week-heading" className="font-display text-xl font-semibold text-text">
              {story.title}
            </h2>
            <InkArt drawing={FLOURISH} still className="mt-1 h-4 w-24" />
          </div>
          <p className="line-clamp-3 text-sub">{story.lesson}</p>
          <div className={`flex flex-nowrap items-center gap-x-4 ${PORTAL_ROW_HEIGHT}`}>
            <Button asChild variant="toolkit" className="shrink-0">
              <Link href={comicHref(story.ep)} prefetch={false}>
                Read this story
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <OwnerPortalLink />
          </div>
          <Link
            href={`${comicHref(story.ep)}#team-exercise`}
            prefetch={false}
            className="inline-flex min-h-11 items-center text-sm font-medium text-accent underline underline-offset-4"
          >
            Try this story’s 15-minute team exercise
          </Link>
        </div>
      </Card>
    </section>
  );
}

/** How close a book card comes before its picture loads. */
const BOOK_COVER_MARGIN = "300px 0px";

/**
 * A book card's picture, added only once the card is near the screen. A lazy
 * <img> alone isn't enough here: the browser treats about 1,250 px around the
 * screen as near, which on a phone is most of the list, so 22 of the 26 used to
 * download with the page and slowed its largest paint by some 2.5 s. The space
 * is held at the picture's own shape all along, so nothing moves when it comes.
 */
function BookCover({ cover }: { cover: StoryCover }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    return whenSeen(el, () => setNear(true), { rootMargin: BOOK_COVER_MARGIN });
  }, []);
  return (
    <span
      ref={ref}
      className="block bg-surface"
      style={{ aspectRatio: `${cover.width} / ${cover.height}` }}
    >
      {near ? <ComicCover cover={cover} /> : null}
    </span>
  );
}

/**
 * The book's 26 episodes, colour-coded by habit as the posters are, each with
 * its poster's first panel. Each opens the episode's page: the poster's panels,
 * its lesson and question, and the book page it's on. Two to a row on a phone,
 * so 26 pictures don't make the list a very long scroll; each picture loads as
 * its card nears the screen (BookCover). Without the art, each is a line of
 * text, as before.
 */
function BookIndex({ episodes }: { episodes: readonly IndexEpisode[] }) {
  const withArt = episodes.some((e) => e.cover);
  return (
    <section aria-labelledby="book-episodes-heading" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="book-episodes-heading" className="font-display text-lg font-semibold text-text">
          The 26 episodes in the book
        </h2>
        <Link
          href={BOOK_PATH}
          className="inline-flex items-center text-sm font-medium text-text underline pointer-coarse:min-h-11"
        >
          About the book
        </Link>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm text-sub">
        <span>Colour-coded by habit:</span>
        <ul className="flex list-none flex-wrap gap-2">
          {PRINT_THEMES.map((t) => (
            <li key={t.name}>
              <PrintThemeChip theme={t.name} />
            </li>
          ))}
        </ul>
      </div>
      <ol
        className={
          withArt
            ? "grid list-none grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"
            : "grid list-none gap-2 sm:grid-cols-2 lg:grid-cols-3"
        }
      >
        {episodes.map((e) => {
          // The book's spine, in the colour its poster is printed in.
          const spine = { borderLeftColor: printTheme(e.theme).colour };
          const number = (
            <PrintSeal
              ep={e.ep}
              theme={e.theme}
              className={e.cover ? "h-7 w-7 text-xs lg:h-8 lg:w-8" : undefined}
            />
          );
          const words = (
            <span className="min-w-0">
              <span className="sr-only">Episode {e.ep}: </span>
              <span className="block font-medium text-text">{e.title}</span>
              <span className="block text-xs text-sub">{e.theme}</span>
            </span>
          );
          return (
            <li key={e.ep}>
              {e.cover ? (
                <Link
                  href={comicHref(e.ep)}
                  prefetch={false}
                  className="block h-full overflow-hidden rounded-xl rounded-l border border-l-[6px] border-[var(--rule)] bg-card hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  style={spine}
                >
                  <BookCover cover={e.cover} />
                  <span className="flex items-start gap-1.5 p-2 pl-1.5 text-sm lg:gap-2 lg:p-3">
                    {number}
                    {words}
                  </span>
                </Link>
              ) : (
                <Link
                  href={comicHref(e.ep)}
                  prefetch={false}
                  className="flex h-full items-center gap-3 rounded-lg rounded-l border-2 border-l-[6px] border-border bg-card p-3 hover:border-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  style={spine}
                >
                  {number}
                  {words}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** For the open kudos cards' QR, which lands here, and anyone else. */
function ThankSomeone() {
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-sub">
      <span>Seen a colleague practise one of these habits?</span>
      <Button asChild variant="outline">
        <Link href="/kudos?src=comics" prefetch={false}>
          <HeartHandshake aria-hidden="true" />
          Thank someone
        </Link>
      </Button>
    </p>
  );
}

function FilterSelect({
  label,
  allLabel,
  value,
  options,
  onChange,
}: {
  label: string;
  allLabel: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <Field label={label}>
      {(props) => (
        <Select value={value} onValueChange={onChange}>
          <SelectTrigger {...props}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{allLabel}</SelectItem>
            {options.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  );
}

/** First, second or third by its loves: stories loved alike share a place, whichever is newer. */
export function favouritePlace(
  loves: number,
  stories: readonly { loves: number }[]
): 1 | 2 | 3 | undefined {
  const ahead = stories.filter((s) => s.loves > loves).length;
  return ahead < 3 ? ((ahead + 1) as 1 | 2 | 3) : undefined;
}

/** The most-loved stories so far (lib/comics/stats pickFavourites), counted anonymously. */
function ReadersFavourites({
  stories,
}: {
  stories: readonly (StorySummary & { loves: number })[];
}) {
  return (
    <section aria-labelledby="favourites-heading" className="space-y-3">
      <h2 id="favourites-heading" className="font-display text-lg font-semibold text-text">
        Readers&apos; favourites
      </h2>
      <ul className="grid list-none gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stories.map((story) => (
          <ComicCard
            key={story.ep}
            story={story}
            note={`Loved by ${story.loves} ${story.loves === 1 ? "reader" : "readers"}`}
            mark={<InkArt drawing={HEART} still className="h-4 w-4 shrink-0" />}
            place={favouritePlace(story.loves, stories)}
          />
        ))}
      </ul>
    </section>
  );
}

/**
 * /comics. Filtering happens here in the browser, over the list the static page
 * already carries, so there's no endpoint that hands the stories out in bulk.
 * The weekly list shows GALLERY_PAGE cards at a time; "Show more stories" adds
 * the next ones and moves focus to the first of them, and a new filter starts
 * the list again from the top.
 */
export function ComicsGallery({
  stories,
  bookEpisodes,
  cast = [],
  favourites = [],
}: {
  stories: readonly StorySummary[];
  bookEpisodes: readonly IndexEpisode[];
  /** Every colleague's name, for the cast a reader has met. Names only. */
  cast?: readonly string[];
  /** Readers' favourites, worked out by the page at each refresh. */
  favourites?: readonly (StorySummary & { loves: number })[];
}) {
  const [theme, setTheme] = useState(ALL);
  const [character, setCharacter] = useState(ALL);
  const [limit, setLimit] = useState(GALLERY_PAGE);
  const listRef = useRef<HTMLUListElement>(null);
  /** Where "Show more stories" added cards: the first of them takes focus once drawn. */
  const focusFrom = useRef<number | null>(null);
  const restId = useId();

  useEffect(() => {
    const from = focusFrom.current;
    if (from === null) return;
    focusFrom.current = null;
    // A card is <li><Card><Link>: its first link is the card's own.
    listRef.current?.children[from]?.querySelector("a")?.focus();
  }, [limit]);

  const themes = useMemo(
    () =>
      sortedUnique(stories.flatMap((s) => s.themes)).map((code) => ({
        value: code,
        label: themeLabel(code),
      })),
    [stories]
  );
  const characters = useMemo(
    () =>
      sortedUnique(stories.flatMap((s) => s.castNames)).map((name) => ({
        value: name,
        label: name,
      })),
    [stories]
  );

  const [latest] = stories;
  const filtering = theme !== ALL || character !== ALL;
  const matches = stories.filter(
    (s) =>
      (theme === ALL || s.themes.includes(theme)) &&
      (character === ALL || s.castNames.includes(character))
  );
  // Unfiltered, the newest story is already on show just above the list.
  const shown = filtering ? matches : matches.slice(1);
  const visible = shown.slice(0, limit);
  const rest = shown.length - visible.length;

  // A new filter is a new list, which starts again from the top.
  const chooseTheme = (value: string) => {
    setTheme(value);
    setLimit(GALLERY_PAGE);
  };
  const chooseCharacter = (value: string) => {
    setCharacter(value);
    setLimit(GALLERY_PAGE);
  };
  const clearFilters = () => {
    setTheme(ALL);
    setCharacter(ALL);
    setLimit(GALLERY_PAGE);
  };
  const showMore = () => {
    focusFrom.current = limit;
    setLimit((l) => l + GALLERY_PAGE);
  };

  return (
    <ToolPageWrapper
      art={comicsArt}
      title="Agile at Work"
      description="Workplace comics by Amr Elharony"
    >
      <VisitRecorder path="/comics" />
      <div className="toolkit-gallery space-y-6">
        {latest ? (
          <ThisWeek story={latest} />
        ) : (
          // Before the first story: wide enough, the link sits beside the note; on
          // a phone the note fills its line and the link still drops below it.
          // Holding that line for everyone would leave visitors a blank one.
          <div className={`flex flex-wrap items-center gap-x-4 gap-y-2 ${PORTAL_ROW_HEIGHT}`}>
            <p className="text-sub">A new story comes out every Sunday, starting soon.</p>
            <OwnerPortalLink />
          </div>
        )}
        {latest && cast.length > 0 ? <ReaderProgress cast={cast} stories={stories} /> : null}
        {favourites.length > 0 ? <ReadersFavourites stories={favourites} /> : null}

        <BookIndex episodes={bookEpisodes} />
        <ThankSomeone />

        {stories.length > 1 ? (
          <section aria-labelledby="all-stories-heading" className="space-y-4">
            <h2 id="all-stories-heading" className="font-display text-lg font-semibold text-text">
              Weekly stories
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:max-w-2xl">
              <FilterSelect
                label="Theme"
                allLabel="All themes"
                value={theme}
                options={themes}
                onChange={chooseTheme}
              />
              <FilterSelect
                label="Character"
                allLabel="All characters"
                value={character}
                options={characters}
                onChange={chooseCharacter}
              />
            </div>
            <p className="sr-only" aria-live="polite">
              {matches.length === 1 ? "1 story" : `${matches.length} stories`}
            </p>
            {matches.length === 0 ? (
              <EmptyState
                picture={AMR_NO_MATCH_FILTER}
                icon={SearchX}
                padding="md"
                action={
                  <Button type="button" variant="toolkit" onClick={clearFilters}>
                    Clear filters
                  </Button>
                }
              >
                <p>No stories match these filters.</p>
              </EmptyState>
            ) : (
              <ul ref={listRef} className="grid list-none gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {visible.map((story) => (
                  <ComicCard key={story.ep} story={story} />
                ))}
              </ul>
            )}
            {rest > 0 ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                {/* All released stories stay reachable as plain links before JS loads.
                    No additional panel images or automatic route prefetches. */}
                <details className="w-full">
                  <summary className="cursor-pointer py-3 text-sm font-medium text-accent">
                    Browse older stories by title
                  </summary>
                  <div className="grid sm:grid-cols-2">
                    {shown.slice(limit).map(({ ep, title }) => (
                      <Link
                        key={ep}
                        href={comicHref(ep)}
                        prefetch={false}
                        className="flex min-h-11 items-center gap-2 py-1 text-sm underline underline-offset-4"
                      >
                        <span className="text-sub">{ep}</span>
                        {title}
                      </Link>
                    ))}
                  </div>
                </details>
                <Button
                  type="button"
                  variant="outline"
                  aria-describedby={restId}
                  onClick={showMore}
                >
                  Show more stories
                </Button>
                <p id={restId} className="text-sm text-sub">
                  {rest} more
                </p>
              </div>
            ) : null}
          </section>
        ) : null}

        <p className="text-sm text-sub">
          For readers:{" "}
          <Link href={FLASHCARDS_ROUTE} className="font-medium text-accent underline">
            flashcards
          </Link>{" "}
          of every story&apos;s lesson, and the{" "}
          <Link href={GUESTBOOK_ROUTE} className="font-medium text-accent underline">
            guestbook
          </Link>
          .
        </p>

        <div className="flex items-baseline gap-4">
          {/* The note gives way, so the button keeps its words on one line, and
              they sit on the note's first line, even in a 44px phone target. */}
          <div className="min-w-0 flex-1">
            <CountDisclosure />
          </div>
          <ReplayIntro kind="book" />
        </div>
      </div>
    </ToolPageWrapper>
  );
}
