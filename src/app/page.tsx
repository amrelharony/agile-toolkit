import { ComicBanner } from "@/components/home/comic-banner";
import { HomePage } from "@/components/home/home-page";
import { listReleasedWeekly } from "@/lib/comics/store";
import { jsonLdScript, SITE_URL } from "@/lib/comics/rights";
import { CORE_SCRUM_TOOLS } from "@/lib/seo/core-tools";
import { getToolById } from "@/lib/constants/tools";
import { SITE_PERSON } from "@/lib/site/owner";
import { HOME_HERO } from "@/lib/ink/drawings/scenes/home-hero";
import { SECTION_ART } from "@/lib/ink/drawings/sections";
import type { StorySummary } from "@/lib/comics/types";

/** About every 10 minutes, like /comics, so a Sunday's story reaches home too. */
export const revalidate = 600;

/**
 * The home page never fails for the comic's sake: if the stories can't be read
 * it shows the book, where a comics page would keep its last good copy instead.
 */
async function latestStory(): Promise<StorySummary | null> {
  try {
    const [latest] = await listReleasedWeekly(1);
    return latest ?? null;
  } catch {
    return null;
  }
}

/**
 * The drawings go down as props, so they reach the browser in the page's
 * data and its HTML rather than in home's JavaScript.
 */
export default async function Home() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLdScript({
            "@context": "https://schema.org",
            "@type": "WebSite",
            "@id": `${SITE_URL}/#website`,
            url: `${SITE_URL}/`,
            name: "Agile Toolkit",
            author: SITE_PERSON,
            publisher: SITE_PERSON,
            description:
              "Free Scrum tools for planning, estimation, retrospectives and delivery metrics.",
            hasPart: [
              // Only public, featured jobs. Personal boards, shared rooms and VIP pages have no entry.
              ...CORE_SCRUM_TOOLS.flatMap(({ id }) => {
                const tool = getToolById(id);
                if (!tool || tool.access === "vip" || tool.kind === "reading") return [];
                const url = SITE_URL + tool.path;
                return [
                  {
                    "@type": "WebPage",
                    "@id": url + "#webpage",
                    name: tool.name,
                    url,
                    description: tool.description,
                    isAccessibleForFree: true,
                    author: { "@id": SITE_PERSON["@id"] },
                  },
                ];
              }),
              {
                "@id": `${SITE_URL}/book#book`,
                "@type": "Book",
                name: "Agile at Work",
                url: `${SITE_URL}/book`,
              },
              {
                "@id": `${SITE_URL}/comics#collection`,
                "@type": "CollectionPage",
                name: "Agile at Work comics",
                url: `${SITE_URL}/comics`,
              },
            ],
            inLanguage: "en",
          }),
        }}
      />
      <HomePage
        comicBanner={<ComicBanner latest={await latestStory()} />}
        hero={HOME_HERO}
        sectionArt={SECTION_ART}
      />
    </>
  );
}
