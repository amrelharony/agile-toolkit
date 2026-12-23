import type { Metadata } from "next";
import { BOOK_EPISODES } from "@/lib/comics/book-episodes";
import { comicHref, COMICS_ROUTE } from "@/lib/comics/entry";
import { posterCover } from "@/lib/comics/poster-panels";
import { jsonLdScript, SITE_URL } from "@/lib/comics/rights";
import { pickFavourites } from "@/lib/comics/stats";
import { listReleasedWeekly, listStoryTotals } from "@/lib/comics/store";
import { SITE_PERSON } from "@/lib/site/owner";
import { CAST } from "@/lib/vip/cast.generated";
import { comicMetadata } from "./comic-metadata";
import { ComicsGallery } from "./components/comics-gallery";
import { BookIntro } from "./components/intro/book-intro";

/**
 * Static, refreshed about every 10 minutes, which is also how a Sunday's story
 * goes live with no scheduler. A /comics address with a valid number never gets
 * here: the middleware rewrites it to ep/[n]. Everything else, the book's and
 * open kudos cards' QR codes included, lands here.
 */
export const revalidate = 600;

const GALLERY_TITLE = "Agile at Work comics by Amr Elharony";
const GALLERY_URL = `${SITE_URL}${COMICS_ROUTE}`;

export const metadata: Metadata = comicMetadata({
  title: GALLERY_TITLE,
  description:
    "Read a weekly workplace comic by Amr Elharony. Try a 15-minute team exercise in your next retrospective, then use the Decision Log to record what you agreed.",
  canonical: COMICS_ROUTE,
});

/**
 * The book's intro opens onto the story the gallery leads with. It sits beside
 * the gallery, not in it: ToolPageWrapper's entrance leaves a transform that
 * would trap a fixed overlay.
 */
/** Names only: the rest of each card is the bible's and stays on the VIP pages. */
const CAST_NAMES = CAST.map((c) => c.name);

export default async function ComicsPage() {
  const [stories, totals] = await Promise.all([listReleasedWeekly(), listStoryTotals()]);
  const [latest] = stories;
  // Worked out here, at each refresh: the gallery never fetches counts in bulk.
  const favourites = pickFavourites(
    stories,
    new Map(Array.from(totals, ([ep, t]) => [ep, t.loves] as const))
  );
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLdScript({
            "@context": "https://schema.org",
            "@type": "CollectionPage",
            "@id": `${GALLERY_URL}#collection`,
            url: GALLERY_URL,
            name: GALLERY_TITLE,
            author: SITE_PERSON,
            isPartOf: {
              "@type": "WebSite",
              "@id": `${SITE_URL}/#website`,
              url: `${SITE_URL}/`,
              name: "Agile Toolkit",
            },
            inLanguage: "en",
            // Match the gallery sitemap: only public weekly stories, never book episodes.
            hasPart: stories.map(({ ep, title }) => ({
              "@type": "ComicStory",
              "@id": `${SITE_URL}${comicHref(ep)}#story`,
              name: title,
              url: `${SITE_URL}${comicHref(ep)}`,
            })),
          }),
        }}
      />
      <BookIntro latest={latest ? { title: latest.title, cover: latest.cover } : null} />
      <ComicsGallery
        stories={stories}
        bookEpisodes={BOOK_EPISODES.map(({ ep, title, theme }) => ({
          ep,
          title,
          theme,
          cover: posterCover(ep),
        }))}
        cast={CAST_NAMES}
        favourites={favourites}
      />
    </>
  );
}
