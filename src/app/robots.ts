import type { MetadataRoute } from "next";

/** Mirrors `metadataBase` in src/app/layout.tsx. */
const SITE_URL = "https://agile.amrelharony.com";

/**
 * /robots.txt — the tools are public and indexable. Everything else is
 * kept out: the owner-only API and settings pages, the auth flow, the
 * squad-guest tree (invite-code pages), the visitor live-room code box and
 * join links (/join and /join/<tool>/<code>), the book readers' VIP link and
 * page (/vip) and the not-authorized page, the early comics every story
 * links to (/comics/early), and the pages someone opens from a link a
 * facilitator sent: the estimator's page for a round without a meeting
 * (/planning-poker/estimate), Know Each Other's fill-in page
 * (/know-each-other/fill) and Ice Breaker's play page for bingo cards and
 * escape clues (/icebreaker/play). These also carry `noindex` metadata where
 * they render HTML; robots.txt just saves crawlers the requests.
 *
 * Each named group must repeat the private paths because it replaces "*".
 * Google-Extended may use public comics, the book and its media for Gemini
 * grounding and training. PerplexityBot may read public comics but not the
 * book or its media. The remaining named crawlers still exclude all three.
 */
const PRIVATE_PATHS = [
  "/api/",
  "/auth/",
  "/settings/",
  "/guest/",
  "/join",
  "/vip",
  "/comics/early",
  "/planning-poker/estimate",
  "/know-each-other/fill",
  "/icebreaker/play",
  "/not-authorized",
];

/** The book page and its cover files. */
const BOOK_PATHS = ["/book", "/media/"];

const AI_CRAWLERS = ["GPTBot", "CCBot", "ClaudeBot", "anthropic-ai", "Bytespider"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: PRIVATE_PATHS },
      { userAgent: "Google-Extended", allow: "/", disallow: PRIVATE_PATHS },
      {
        userAgent: "PerplexityBot",
        allow: "/",
        // Cover /media itself and its query strings without blocking /media-kit.
        disallow: [...PRIVATE_PATHS, ...BOOK_PATHS, "/media$", "/media?"],
      },
      {
        userAgent: AI_CRAWLERS,
        allow: "/",
        disallow: [...PRIVATE_PATHS, "/comics", ...BOOK_PATHS],
      },
    ],
    sitemap: [`${SITE_URL}/sitemap.xml`, `${SITE_URL}/comics/sitemap.xml`],
  };
}
