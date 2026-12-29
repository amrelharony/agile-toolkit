import type { Metadata } from "next";
import Link from "@/components/motion/transition-link";
import { notFound } from "next/navigation";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { CountDisclosure, VisitRecorder } from "@/components/visits/visit-recorder";
import { BOOK_EPISODES, bookEpisode, type BookEpisode } from "@/lib/comics/book-episodes";
import { storyDescription } from "@/lib/comics/describe";
import { BOOK_EPISODE_COUNT, comicHref, parseEp } from "@/lib/comics/entry";
import { panelImageUrl } from "@/lib/comics/images";
import { posterPanels, posterShareUrl } from "@/lib/comics/poster-panels";
import { jsonLdScript, storyJsonLd } from "@/lib/comics/rights";
import {
  getReleasedStory,
  getStoryExtras,
  getStoryTotals,
  listReleasedEps,
  listReleasedWeekly,
} from "@/lib/comics/store";
import type { StoryTotals } from "@/lib/comics/stats";
import type { StoryExtras } from "@/lib/comics/extras";
import type { Story, StorySummary } from "@/lib/comics/types";
import { NOT_FOUND_METADATA, comicMetadata } from "../../comic-metadata";
import { LatestComics } from "../../components/comic-card";
import { ComicPanels } from "../../components/comic-panels";
import { ComingSoon } from "../../components/coming-soon";
import { EpisodeNotes } from "../../components/episode-notes";
import { FieldNote } from "../../components/field-note";
import { LoveButton } from "../../components/love-button";
import { PosterIntro } from "../../components/intro/poster-intro";
import { ReplayIntro } from "../../components/intro/replay-intro";
import { PrintThemeChip } from "../../components/print-theme-chip";
import { ReadAheadLink } from "../../components/read-ahead-link";
import { RightsNotice } from "../../components/rights-notice";
import { SeenAtWork } from "../../components/seen-at-work";
import { ShareStoryButton } from "../../components/share-story-button";
import { StreakNote } from "../../components/reader-progress";
import { ReadTracker } from "../../components/story-actions";
import { StoryNav } from "../../components/story-nav";
import { StoryStats } from "../../components/story-stats";
import { TakeItToYourTeam } from "../../components/take-it-to-your-team";
import { comicsArt } from "@/lib/ink/drawings/pages/comics";

/**
 * An episode, behind /comics?ep=N (the middleware rewrites to here and sends
 * direct visits back). Static, so it reads no cookies and no query: a poster, a
 * kudos card and a shared link all open this same page.
 *
 * Episodes 1-26 are the printed book's. Their page is the poster: its four
 * panels (lib/comics/poster-panels) and what it prints, word for word from the
 * campaign's data file (lib/comics/book-episodes), and it points to the book for
 * the full story. Episodes 27 on are the weekly stories, from the store, and say
 * "coming soon" until they're out.
 *
 * Every book episode is prerendered, so an outage can't break a printed link:
 * a read that throws keeps the copy from the build or the last good refresh.
 */
export const revalidate = 600;

/** The poster's QR leads here, so show what's new under it, as its page did. */
const LATEST_COUNT = 3;

interface StoryPageProps {
  params: { n: string };
}

/**
 * A year of weekly stories, the newest, is built ahead; older ones render on
 * their first visit. Not exported: a page file may only export Next's own fields.
 */
const PRERENDERED_WEEKLY = 52;

/** Every other number renders on demand, then is cached like the rest. */
export const dynamicParams = true;

export async function generateStaticParams(): Promise<{ n: string }[]> {
  const book = BOOK_EPISODES.map((e) => e.ep);
  let weekly: number[] = [];
  try {
    weekly = (await listReleasedWeekly(PRERENDERED_WEEKLY)).map((s) => s.ep);
  } catch {
    // The rest render on first visit.
  }
  return [...book, ...weekly].map((ep) => ({ n: String(ep) }));
}

export async function generateMetadata({ params }: StoryPageProps): Promise<Metadata> {
  const ep = parseEp(params.n);
  // A 404: no address of its own, never the internal one behind the rewrite.
  if (ep === null) return NOT_FOUND_METADATA;
  const canonical = comicHref(ep);
  const book = bookEpisode(ep);
  if (book) {
    // The book's episodes stay out of search, so the book keeps its value.
    return comicMetadata({
      title: `${book.title} — Agile at Work`,
      description: book.lesson,
      canonical,
      index: false,
      image: posterShareUrl(ep),
    });
  }
  const story = await getReleasedStory(ep);
  if (story) {
    return comicMetadata({
      title: `${story.title} — Agile at Work`,
      // The field note's first sentence, in what a search result shows.
      description: storyDescription(story.lesson) || `Episode ${ep}, by Amr Elharony`,
      canonical,
      index: true,
      image: story.sharePath ? panelImageUrl(story.sharePath) : null,
    });
  }
  // Says nothing about the story: this number may be next Sunday's.
  return comicMetadata({
    title: "Coming soon — Agile at Work",
    description: "This comic is coming soon.",
    index: false,
  });
}

/** A book episode's poster: its panels, what it prints, and where to read on. */
function BookEpisodePage({
  episode,
  latest,
}: {
  episode: BookEpisode;
  latest: readonly StorySummary[];
}) {
  const { ep, title } = episode;
  const panels = posterPanels(ep);
  return (
    <>
      {/* Beside the wrapper, not in it: its entrance leaves a transform behind,
          and the intro's fixed overlay would cover the wrapper, not the screen. */}
      <PosterIntro ep={ep} title={title} panels={panels} theme={episode.theme} />
      <ToolPageWrapper art={comicsArt} title={title} description={`Episode ${ep}, by Amr Elharony`}>
        <VisitRecorder path="/comics" />
        <div className="space-y-4">
          <p className="text-sm text-sub">
            <Link
              href={`/book#story-${ep}`}
              prefetch={false}
              className="mr-4 inline-flex min-h-11 items-center font-medium text-accent underline underline-offset-4"
            >
              Back to Volume 1 contents
            </Link>
            <span className="sr-only">Habit: </span>
            <PrintThemeChip theme={episode.theme} />
          </p>
          <ComicPanels panels={panels} title={title} />
          <EpisodeNotes
            lesson={episode.lesson}
            question={episode.question}
            bookPage={episode.bookPage}
          />
          <TakeItToYourTeam ep={ep} question={episode.question} themes={[]} kudos />
          <LatestComics stories={latest} />
          {/* Share beside the story buttons, outside their landmark. */}
          <div className="flex flex-wrap items-center gap-2">
            <StoryNav
              prevEp={ep > 1 ? ep - 1 : null}
              nextEp={ep < BOOK_EPISODE_COUNT ? ep + 1 : null}
            />
            <ShareStoryButton ep={ep} title={title} variant="ghost" />
          </div>
          <RightsNotice />
          <ReadAheadLink />
          <div className="flex items-baseline gap-4">
            {/* As on the list: the note gives way, so Replay keeps its words on one line. */}
            <div className="min-w-0 flex-1">
              <CountDisclosure />
            </div>
            <ReplayIntro kind="poster" />
          </div>
        </div>
      </ToolPageWrapper>
    </>
  );
}

/** Weekly stories skip whatever isn't out yet. */
async function weeklyNeighbours(ep: number) {
  const released = await listReleasedEps("weekly");
  return {
    prevEp: released.filter((n) => n < ep).pop() ?? null,
    nextEp: released.find((n) => n > ep) ?? null,
  };
}

function WeeklyStoryPage({
  story,
  prevEp,
  nextEp,
  extras,
  totals,
}: {
  story: Story;
  prevEp: number | null;
  nextEp: number | null;
  extras: StoryExtras;
  totals: StoryTotals;
}) {
  const { ep, title } = story;
  const readable = story.panels.length > 0;
  return (
    <ToolPageWrapper art={comicsArt} title={title} description={`Episode ${ep}, by Amr Elharony`}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(storyJsonLd(story)) }}
      />
      <VisitRecorder path="/comics" />
      {/* One reading column, the strip's width, under the page's full-width header. */}
      <div className="mx-auto w-full max-w-[48rem] space-y-4">
        <ComicPanels panels={story.panels} title={title} layout="strip" />
        <FieldNote note={story.lesson} tryAction={story.tryAction} question={story.squadQuestion}>
          {/* Only a story with its art can be read to the end: once the note's end is seen. */}
          {readable ? <ReadTracker ep={ep} sourceId={story.sourceId} /> : null}
        </FieldNote>
        {readable ? (
          <LoveButton ep={ep} initialLoves={totals.loves} initialReaders={totals.readers}>
            <ShareStoryButton ep={ep} title={title} />
          </LoveButton>
        ) : (
          <ShareStoryButton ep={ep} title={title} />
        )}
        {readable ? <SeenAtWork ep={ep} /> : null}
        <TakeItToYourTeam
          ep={ep}
          weeklyTitle={title}
          question={story.squadQuestion}
          themes={story.themes}
          tryTool={extras.tryTool}
          tryAction={story.tryAction}
        />
        <StoryNav prevEp={prevEp} nextEp={nextEp} />
        {readable ? <StoryStats ep={ep} /> : null}
        {readable ? <StreakNote /> : null}
        <p className="text-sm text-sub">
          Browse the 26 stories in{" "}
          <Link href="/book" className="font-medium text-accent underline underline-offset-4">
            Agile at Work, Volume 1
          </Link>
          .
        </p>
        <RightsNotice />
        <ReadAheadLink />
        <CountDisclosure story={readable} />
      </div>
    </ToolPageWrapper>
  );
}

export default async function ComicStoryPage({ params }: StoryPageProps) {
  const ep = parseEp(params.n);
  if (ep === null) notFound();
  const book = bookEpisode(ep);
  if (book) {
    return <BookEpisodePage episode={book} latest={await listReleasedWeekly(LATEST_COUNT)} />;
  }
  const story = await getReleasedStory(ep);
  // Counted here too: a page with no recorder would leave the arrival to the
  // next page of the visit, which isn't one.
  if (!story)
    return (
      <>
        <VisitRecorder path="/comics" />
        <ComingSoon />
      </>
    );
  const [{ prevEp, nextEp }, extras, totals] = await Promise.all([
    weeklyNeighbours(ep),
    getStoryExtras(ep),
    getStoryTotals(ep),
  ]);
  return (
    <WeeklyStoryPage
      story={story}
      prevEp={prevEp}
      nextEp={nextEp}
      extras={extras}
      totals={totals}
    />
  );
}
