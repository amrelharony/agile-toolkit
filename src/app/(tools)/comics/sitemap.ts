import type { MetadataRoute } from "next";
import { unstable_cache } from "next/cache";
import { comicHref } from "@/lib/comics/entry";
import { publicStoryModified, SITE_URL } from "@/lib/comics/rights";
import { listReleasedWeekly } from "@/lib/comics/store";

// The store tolerates build-time read failures with an empty list. Never
// prerender that fallback as a successful, empty /comics/sitemap.xml.
export const dynamic = "force-dynamic";

async function weeklySitemap(): Promise<MetadataRoute.Sitemap> {
  const stories = await listReleasedWeekly();
  if (!stories.length) throw new Error("comics: no released weekly stories for the sitemap");

  return stories.map((story) => ({
    url: `${SITE_URL}${comicHref(story.ep)}`,
    lastModified: publicStoryModified(story),
  }));
}

// Cache only valid results. A failed refresh keeps the previous weekly URLs.
// The gallery belongs to the root sitemap and book episodes are noindex.
export default unstable_cache(weeklySitemap, ["comics-sitemap"], { revalidate: 600 });
