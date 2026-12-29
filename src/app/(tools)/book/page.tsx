import type { Metadata } from "next";
import Link from "@/components/motion/transition-link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { AmrBeside } from "@/components/shared/amr-still";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Eyebrow } from "@/components/ui/eyebrow";
import {
  BOOK_SHARE_URL,
  COVER_SIZE,
  COVER_SMALL_SIZE,
  COVER_SMALL_URL,
  COVER_URL,
} from "@/lib/book/art";
import {
  BOOK,
  BOOK_PATH,
  KINDLE_ISBN,
  KINDLE_URL,
  VOLUME_TWO_KINDLE_URL,
  bookJsonLd,
} from "@/lib/book/book";
import { BOOK_EPISODES } from "@/lib/comics/book-episodes";
import { COMICS_ROUTE, comicHref } from "@/lib/comics/entry";
import { SITE_URL, jsonLdScript } from "@/lib/comics/rights";
import { AMR_BOOK_KEY } from "@/lib/mascot/pictures/book-key";
import {
  AGILE_SERIES_URL,
  AGILE_VOLUME_TWO_URL,
  ARABIC_PROFILE_URL,
  BANKING_BOOKS_URL,
  COMMUNITY_URL,
  SITE_OWNER,
  SPEAKING_URL,
  TEAM_EXERCISE_URL,
} from "@/lib/site/owner";
import { comicMetadata } from "../comics/comic-metadata";
import { bookArt } from "@/lib/ink/drawings/pages/book";
import { BookPreview } from "./book-preview";
import { HabitMark } from "./habit-mark";
import { StandupScene } from "./standup-scene";

/** The pages under the cover, seen at its right and its foot: the lowest first. */
const PAGE_EDGES = [
  "translate-x-[9px] translate-y-[9px]",
  "translate-x-1.5 translate-y-1.5",
  "translate-x-[3px] translate-y-[3px]",
];

export const metadata: Metadata = comicMetadata({
  title: `${BOOK.title}, ${BOOK.volume} by ${BOOK.author}`,
  description: `Explore ${BOOK.author}’s 26 comic stories about teamwork in a Cairo office. Browse the contents of ${BOOK.title}, ${BOOK.volume}, and meet the characters.`,
  canonical: BOOK_PATH,
  image: `${SITE_URL}${BOOK_SHARE_URL}`,
});

export default function BookPage() {
  return (
    <ToolPageWrapper
      art={bookArt}
      title={BOOK.title}
      description={`${BOOK.subtitle}, by ${BOOK.author}`}
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(bookJsonLd()) }}
      />
      <div id="book" className="toolkit-book space-y-6">
        <div className="@container">
          <Card className="grid overflow-hidden @[40rem]:grid-cols-[minmax(0,min(25.5rem,48%))_1fr]">
            <div className="mx-auto w-full min-w-0 max-w-[25.5rem]">
              <div className="py-3 pl-4 pr-5 md:p-4 md:pb-2 md:pr-7">
                <div className="relative">
                  {PAGE_EDGES.map((offset) => (
                    <span
                      key={offset}
                      aria-hidden="true"
                      className={`ink-slot absolute inset-0 rounded-[2px_5px_4px_2px] border-[1.25px] border-sub bg-card ${offset}`}
                    />
                  ))}
                  <div className="relative flex overflow-hidden rounded-[3px_5px_4px_3px] border-2 border-text">
                    {/* The spine, and the groove the boards fold along. */}
                    <span
                      aria-hidden="true"
                      className="w-2.5 shrink-0 border-r-[1.5px] border-text bg-[var(--tool-pigment,var(--pigment-plum))] [print-color-adjust:exact]"
                    />
                    {/* Plain <img>: the cover is already sized, at two widths. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={COVER_URL}
                      srcSet={`${COVER_SMALL_URL} ${COVER_SMALL_SIZE}w, ${COVER_URL} ${COVER_SIZE}w`}
                      sizes="(min-width: 768px) 22rem, 100vw"
                      width={COVER_SIZE}
                      height={COVER_SIZE}
                      alt="The front cover: Amr at work in a Cairo office with three of his colleagues"
                      fetchPriority="high"
                      decoding="async"
                      className="h-auto w-full min-w-0 flex-1 bg-surface"
                    />
                  </div>
                </div>
              </div>
              <div className="grid gap-3 px-4 pt-4 md:pb-4">
                <BookPreview />
                <Button asChild className="min-h-11 whitespace-normal text-center md-fine:h-auto">
                  <a href={KINDLE_URL} data-ae-action="purchase" data-ae-content="book-1">
                    View on Amazon · Kindle
                    <ArrowUpRight aria-hidden="true" />
                  </a>
                </Button>
              </div>
            </div>
            <div className="space-y-3 p-4 sm:p-6">
              <Eyebrow>{BOOK.volume}</Eyebrow>
              <h2 className="font-display text-xl font-semibold text-text">{BOOK.tagline}</h2>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                <Button asChild>
                  <Link href={COMICS_ROUTE}>
                    Read the comics
                    <ArrowRight aria-hidden="true" />
                  </Link>
                </Button>
                <a
                  className="inline-flex min-h-11 items-center text-sm font-medium text-accent underline underline-offset-4"
                  href="#contents-heading"
                >
                  Contents
                </a>
              </div>
              {BOOK.blurb.map((paragraph) => (
                <p key={paragraph} className="text-sub">
                  {paragraph}
                </p>
              ))}
              <AmrBeside picture={AMR_BOOK_KEY}>
                <p className="text-sm text-sub">
                  Have the print edition? Scan the QR code inside it to open the tools for its
                  readers.
                </p>
              </AmrBeside>
              <p className="text-sm text-sub">
                Print ISBN {BOOK.isbn} · Kindle ISBN {KINDLE_ISBN}
              </p>
              <a
                href={AGILE_SERIES_URL}
                className="inline-flex min-h-11 items-center text-sm font-medium text-text underline underline-offset-4"
              >
                Explore both volumes of Agile at Work
              </a>
            </div>
          </Card>
        </div>

        <section aria-labelledby="contents-heading" className="space-y-3">
          <h2
            id="contents-heading"
            tabIndex={-1}
            className="scroll-mt-6 font-display text-lg font-semibold text-text"
          >
            Inside the book
          </h2>
          <p className="text-sm text-sub">
            Choose a story to preview it. Page numbers are for the print edition.
          </p>
          <Card>
            <CardContent className="p-4 sm:p-6">
              {/* Two columns where each has room for a title beside its mark, else one. */}
              <ol className="grid list-none gap-x-8 gap-y-2 md:grid-cols-[repeat(auto-fit,minmax(min(100%,max(18rem,50%_-_1rem)),1fr))]">
                {BOOK_EPISODES.map((episode) => (
                  <li key={episode.ep}>
                    <Link
                      id={`story-${episode.ep}`}
                      href={comicHref(episode.ep)}
                      prefetch={false}
                      data-ae-action="opened"
                      data-ae-content="agile-preview"
                      className="flex min-h-11 scroll-mt-24 items-center gap-1.5 rounded-md px-1 py-2 sm:gap-3 hover:bg-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <span className="w-5 shrink-0 text-right text-sm sm:w-6 tabular-nums text-sub">
                        {episode.ep}
                      </span>
                      <HabitMark theme={episode.theme} className="h-6 w-6 sm:h-8 sm:w-8" />
                      <span className="min-w-0 flex-1 text-accent underline underline-offset-4">
                        {episode.title}
                      </span>
                      <span className="shrink-0 text-sm tabular-nums text-sub">
                        page {episode.bookPage}
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </section>

        <section aria-labelledby="next-volume" className="@container space-y-3">
          <div className="flex flex-col gap-4 @[52rem]:flex-row @[52rem]:items-center @[52rem]:justify-between @[52rem]:gap-8">
            <div className="min-w-0 max-w-3xl space-y-3 print:break-inside-avoid">
              <Eyebrow>Agile at Work · Volume 2</Eyebrow>
              <h2
                id="next-volume"
                tabIndex={-1}
                className="scroll-mt-24 font-display text-xl font-semibold text-text"
              >
                Who Invited AI to the Standup?
              </h2>
              <p className="text-pretty text-sub">
                An AI meeting assistant says the team agreed to release on Friday. Half the room
                remembers a suggestion. Who can confirm the date? Compare notes, rewrite the summary
                together and name the person who will check it.
              </p>
            </div>
            <StandupScene />
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-medium text-accent">
            <Button asChild className="min-h-11 whitespace-normal text-center md-fine:h-auto">
              <a href={VOLUME_TWO_KINDLE_URL} data-ae-action="purchase" data-ae-content="book-2">
                View Volume 2 on Amazon · Kindle
                <ArrowUpRight aria-hidden="true" />
              </a>
            </Button>
            <a
              className="inline-flex min-h-11 items-center underline underline-offset-4"
              href={AGILE_VOLUME_TWO_URL}
            >
              Explore Volume 2
            </a>
            <a
              className="inline-flex min-h-11 items-center underline underline-offset-4"
              href={TEAM_EXERCISE_URL}
            >
              Try the 15-minute team exercise
            </a>
            <Link
              className="inline-flex min-h-11 items-center underline underline-offset-4"
              href="/decision-log?exercise=standup&from=volume"
              prefetch={false}
            >
              Open the Decision Log
            </Link>
          </div>
        </section>

        <section aria-labelledby="author-heading" className="space-y-3">
          <h2 id="author-heading" className="font-display text-lg font-semibold text-text">
            About the author
          </h2>
          <Card>
            <CardContent className="space-y-1 p-4 sm:p-6">
              <div className="flex flex-wrap items-center gap-x-5">
                <a
                  href={SITE_OWNER.url}
                  rel="author"
                  className="inline-flex min-h-11 items-center font-semibold text-text underline underline-offset-4"
                >
                  {BOOK.author}
                </a>
                <a
                  href={ARABIC_PROFILE_URL}
                  lang="ar"
                  dir="rtl"
                  hrefLang="ar"
                  className="inline-flex min-h-11 items-center text-text underline underline-offset-4"
                >
                  نبذة عن عمرو الحاروني
                </a>
              </div>
              <p className="text-sub">{BOOK.authorBio}</p>
              <div className="flex flex-wrap gap-x-5">
                <a
                  href={COMMUNITY_URL}
                  className="inline-flex min-h-11 items-center text-sm font-medium text-text underline underline-offset-4"
                >
                  Read Fintech Bilinguals
                </a>
                <a
                  href={BANKING_BOOKS_URL}
                  className="inline-flex min-h-11 items-center text-sm font-medium text-text underline underline-offset-4"
                >
                  The Bilingual Executive books
                </a>
                <a
                  href={SPEAKING_URL}
                  className="inline-flex min-h-11 items-center text-sm font-medium text-text underline underline-offset-4"
                >
                  Amr’s talks and panels
                </a>
              </div>
            </CardContent>
          </Card>
        </section>
      </div>
    </ToolPageWrapper>
  );
}
