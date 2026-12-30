import type { Metadata } from "next";
import Link from "@/components/motion/transition-link";
import { ArrowRight, ArrowUpRight, Download } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { AmrBeside } from "@/components/shared/amr-still";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Eyebrow } from "@/components/ui/eyebrow";
import {
  BOOK_SHARE_URL,
  COVER_INTRO_SIZE,
  COVER_INTRO_URL,
  COVER_SMALL_SIZE,
  COVER_SMALL_URL,
  VOLUME_TWO_POSTER_URL,
  VOLUME_TWO_SMALL_URL,
} from "@/lib/book/art";
import {
  BOOK,
  BOOK_PATH,
  KINDLE_ISBN,
  KINDLE_URL,
  VOLUME_TWO,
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
import { BookPreview, BookViewer } from "./book-preview";

export const metadata: Metadata = comicMetadata({
  title: `${BOOK.title}, Volumes 1 and 2 by ${BOOK.author}`,
  description: `Read ${BOOK.author}’s comics about teamwork in a Cairo office. Download Volume 2 as a PDF or EPUB, explore both books in 3D and browse Volume 1.`,
  canonical: BOOK_PATH,
  image: `${SITE_URL}${BOOK_SHARE_URL}`,
});

function BookCover({ volume }: { volume: 1 | 2 }) {
  const poster = volume === 2 ? VOLUME_TWO_POSTER_URL : COVER_INTRO_URL;
  const small = volume === 2 ? VOLUME_TWO_SMALL_URL : COVER_SMALL_URL;
  return (
    <div className={volume === 2 ? "min-w-0 xl:row-span-2" : "min-w-0"}>
      {/* Both posters are already sized for the web. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={poster}
        srcSet={`${small} ${COVER_SMALL_SIZE}w, ${poster} ${COVER_INTRO_SIZE}w`}
        sizes="(min-width: 768px) 22rem, calc(100vw - 2rem)"
        width={COVER_INTRO_SIZE}
        height={COVER_INTRO_SIZE}
        alt={
          volume === 2
            ? "Volume 2 cover, Amr and his colleagues gathered around an AI assistant on a laptop"
            : "The front cover of Volume 1, Amr at work in a Cairo office with three of his colleagues"
        }
        fetchPriority={volume === 2 ? "high" : "low"}
        loading={volume === 2 ? "eager" : "lazy"}
        decoding="async"
        className="h-auto w-full bg-surface"
      />
      <div className="grid gap-3 px-4 pt-4 md:pb-4">
        <BookPreview volume={volume} />
        <Button
          asChild
          variant={volume === 2 ? "outline" : "default"}
          className="min-h-11 whitespace-normal text-center md-fine:h-auto"
        >
          <a
            href={volume === 2 ? VOLUME_TWO_KINDLE_URL : KINDLE_URL}
            data-ae-action="purchase"
            data-ae-content={`book-${volume}`}
          >
            {volume === 2 ? "View Volume 2 on Amazon · Kindle" : "View on Amazon · Kindle"}
            <ArrowUpRight aria-hidden="true" />
          </a>
        </Button>
      </div>
    </div>
  );
}

function VolumeTwo() {
  return (
    <section
      id="next-volume"
      aria-labelledby="volume-two-title"
      tabIndex={-1}
      className="scroll-mt-24"
    >
      <Card className="grid overflow-hidden md:grid-cols-[min(44%,22rem)_minmax(0,1fr)]">
        <BookCover volume={2} />
        <div className="flex min-w-0 flex-col justify-center gap-4 p-4 sm:p-6 xl:pb-4">
          <div className="space-y-2">
            <Eyebrow>Volume 2 · 26 stories</Eyebrow>
            <h2 id="volume-two-title" className="font-display text-xl font-semibold text-text">
              {VOLUME_TWO.subtitle}
            </h2>
          </div>
          <p className="max-w-prose text-sub">{VOLUME_TWO.blurb}</p>
          <div className="grid max-w-md grid-cols-2 gap-3 max-md:order-first">
            {VOLUME_TWO.downloads.map(({ format, url, bytes, type }) => {
              const size = `${(bytes / 1_000_000).toFixed(1)} MB`;
              return (
                <Button
                  key={format}
                  asChild
                  className="min-h-12 gap-1 whitespace-normal px-1 md-fine:h-auto lg:gap-2"
                >
                  <a
                    href={url}
                    type={type}
                    download
                    aria-label={`Download ${format} of Volume 2, ${size}`}
                  >
                    <Download aria-hidden="true" className="max-[379px]:hidden" />
                    <span className="flex flex-col items-center gap-x-2 leading-snug xl:flex-row">
                      <span>Download {format}</span>
                      <span className="text-xs font-normal">{size}</span>
                    </span>
                  </a>
                </Button>
              );
            })}
          </div>
          <a
            className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-accent underline underline-offset-4"
            href={AGILE_VOLUME_TWO_URL}
          >
            Explore Volume 2
            <ArrowUpRight aria-hidden="true" className="size-4" />
          </a>
        </div>
        <div className="col-span-full mx-4 pb-4 sm:mx-6 sm:pb-6 xl:col-span-1">
          <div className="space-y-2 border-t border-border pt-4">
            <h3 className="font-semibold text-text">Try it with your team</h3>
            <p className="max-w-prose text-sub">
              An AI meeting assistant says the team agreed to release on Friday. Half the room
              remembers a suggestion. Who can confirm the date? Compare notes, rewrite the summary
              together and name the person who will check it.
            </p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm font-medium text-accent">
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
          </div>
        </div>
      </Card>
    </section>
  );
}

export default function BookPage() {
  return (
    <ToolPageWrapper
      art={bookArt}
      title={BOOK.title}
      description={`Two volumes of workplace comics by ${BOOK.author}`}
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(bookJsonLd()) }}
      />
      <div className="toolkit-book space-y-6">
        <BookViewer>
          <VolumeTwo />
          <Card
            id="book"
            className="grid scroll-mt-24 overflow-hidden md:grid-cols-[minmax(0,22rem)_1fr]"
          >
            <BookCover volume={1} />
            <div className="space-y-3 p-4 sm:p-6">
              <Eyebrow>{BOOK.volume}</Eyebrow>
              <p className="text-sm text-sub">
                {BOOK.subtitle}, by {BOOK.author}
              </p>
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
        </BookViewer>

        <section aria-labelledby="contents-heading" className="space-y-3">
          <h2
            id="contents-heading"
            tabIndex={-1}
            className="scroll-mt-6 font-display text-lg font-semibold text-text"
          >
            Inside Volume 1
          </h2>
          <p className="text-sm text-sub">
            Choose a story to preview it. Page numbers are for the print edition.
          </p>
          <Card>
            <CardContent className="p-4 sm:p-6">
              <ol className="grid list-none gap-x-8 gap-y-2 md:grid-cols-2">
                {BOOK_EPISODES.map((episode) => (
                  <li key={episode.ep}>
                    <Link
                      id={`story-${episode.ep}`}
                      href={comicHref(episode.ep)}
                      prefetch={false}
                      data-ae-action="opened"
                      data-ae-content="agile-preview"
                      className="flex min-h-11 scroll-mt-24 items-center gap-3 rounded-md px-1 py-2 hover:bg-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <span className="w-6 shrink-0 text-right text-sm tabular-nums text-sub">
                        {episode.ep}
                      </span>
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
