import type { Metadata } from "next";
import { SHARE_SIZE, SITE_SHARE_URL } from "@/lib/book/art";
import { SITE_OWNER } from "@/lib/site/owner";

/**
 * The root layout's metadata, what every page starts from. Here rather than in
 * layout.tsx so a test can resolve it without loading the fonts and the shell.
 */
export const SITE_METADATA: Metadata = {
  title: {
    default: `Agile Toolkit | Free Scrum tools by ${SITE_OWNER.name}`,
    template: "%s | Agile Toolkit",
  },
  authors: [SITE_OWNER],
  creator: SITE_OWNER.name,
  description:
    "Plan a sprint, estimate stories with Planning Poker and run a retrospective with Amr Elharony’s free browser tools for Scrum teams. No sign-up required.",
  keywords: [
    "agile",
    "scrum",
    "sprint planning",
    "planning poker",
    "retrospective",
    "burndown chart",
    "velocity tracker",
  ],
  metadataBase: new URL("https://agile.amrelharony.com"),
  // "./" is the page's own path, without its query, so every page that doesn't
  // set its own gets the right canonical and og:url. With no title or
  // description here, a link preview takes the page's own (Next fills them in),
  // not the home page's.
  alternates: { canonical: "./" },
  openGraph: {
    type: "website",
    locale: "en_US",
    url: "./",
    siteName: "Agile Toolkit",
    images: [
      {
        url: SITE_SHARE_URL,
        ...SHARE_SIZE,
        alt: "Agile Toolkit, with Amr waving beside five of its tools drawn in ink",
      },
    ],
  },
  // Takes its title, description and image from openGraph.
  twitter: { card: "summary_large_image" },
  icons: {
    // Next publishes the adaptive tab icon from src/app/icon.svg.
    // iOS ignores SVG touch icons; a 180 px PNG.
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: { capable: true, title: "Agile Toolkit", statusBarStyle: "default" },
};
