import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Shantell_Sans, Source_Serif_4 } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import "./editorial.css";
import { cn } from "@/lib/utils";
import { DocumentBody } from "@/components/layout/document-body";
import { DocumentBoot } from "@/components/layout/document-boot";
import { SITE_METADATA } from "@/lib/seo/site-metadata";
import { THEME_COLORS } from "@/lib/theme/boot-script";

// Variable fonts (no `weight` list): the UI uses font-medium (500) and
// font-bold (700) hundreds of times, and with only 300/400/600/800 loaded
// the browser snapped them to 400 and 800.
const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

// Hand lettering remains available for the comics and illustrations.
const shantell = Shantell_Sans({
  subsets: ["latin"],
  variable: "--font-hand",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

// Only a couple of decorative spots use the serif, so don't make every page
// preload it.
const sourceSerif = Source_Serif_4({
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--font-serif",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = SITE_METADATA;

// Next.js 13.2+ moved viewport out of `metadata`. Without an explicit
// export, iOS Safari defaults to a 980px-wide viewport and the responsive
// CSS sweep across all 110 tools doesn't actually apply on mobile.
// The boot script sets the browser chrome colour before the page paints.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: THEME_COLORS.light,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={cn(
        "light",
        inter.variable,
        shantell.variable,
        jetbrainsMono.variable,
        sourceSerif.variable
      )}
      suppressHydrationWarning
    >
      <head>
        <DocumentBoot />
        {/* The network stylesheet is shared verbatim by four independent builds. */}
        {/* eslint-disable-next-line @next/next/no-css-tags */}
        <link rel="stylesheet" href="/amr-network.css" />
      </head>
      <body className="font-sans antialiased touch-manipulation">
        <DocumentBody>{children}</DocumentBody>
        <Script src="/ae-outcomes.js" strategy="afterInteractive" />
        <Script src="/amr-network.js" strategy="afterInteractive" />
      </body>
    </html>
  );
}
