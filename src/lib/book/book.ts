/**
 * Volume 1's text comes from the printer's cover proof. The episodes and
 * their pages are in lib/comics/book-episodes. Volume 2 uses the ebook.
 */

import { COPYRIGHT_NOTICE, SITE_URL } from "@/lib/comics/rights";
import { AGILE_SERIES_URL, AGILE_VOLUME_TWO_URL, SITE_PERSON } from "@/lib/site/owner";
import { COVER_SIZE, COVER_URL, VOLUME_TWO_COVER_URL } from "./art";

export const BOOK_PATH = "/book";
export const KINDLE_ISBN = "9789779590653";
export const KINDLE_URL = "https://www.amazon.com/dp/B0HWR9FNDK";
export const VOLUME_TWO_KINDLE_URL = "https://www.amazon.com/dp/B0HXZ32QM4";

export const VOLUME_TWO = {
  subtitle: "Who Invited AI to the Standup?",
  blurb:
    "The newest member of Amr’s squad can finish a standup in forty seconds. It can also turn three pages into forty-two and keep two perfectly polite bots talking all night.",
  downloads: [
    {
      format: "PDF",
      type: "application/pdf",
      url: "/agile-at-work-volume-2.pdf",
      bytes: 49_920_303,
    },
    {
      format: "EPUB",
      type: "application/epub+zip",
      url: "/agile-at-work-volume-2.epub",
      bytes: 46_170_858,
    },
  ],
} as const;

export const BOOK = {
  title: "Agile at Work",
  /** Under the title on the front cover. */
  subtitle: "26 Stories About Working Better Together",
  volume: "Volume 1",
  author: SITE_PERSON.name,
  /** The back cover's headline. */
  tagline: "Every team has its characters.",
  /** The back cover's two paragraphs. */
  blurb: [
    "In a fictional Cairo workplace, competing priorities, circular approvals and busy colleagues make getting things done surprisingly complicated.",
    "Across 26 comic stories, Amr and a memorable cast turn everyday challenges into humour, reflection and practical conversations about working better together.",
  ],
  /** "About the author" on the back cover. */
  authorBio:
    "Amr Elharony is an agile delivery leader and mentor who connects business and technology. Founder of Fintech Bilinguals and author of The Bilingual Executive Series, he brings everyday workplace challenges to life through humour.",
  isbn: "978-977-95-9064-6",
} as const;

/** The ISBN as structured data wants it, digits only. */
export const BOOK_ISBN_DIGITS = BOOK.isbn.replace(/-/g, "");

/** schema.org Book for /book: what the cover says, and the front cover itself. */
export function bookJsonLd(): Record<string, unknown> {
  const url = `${SITE_URL}${BOOK_PATH}`;
  return {
    "@context": "https://schema.org",
    "@type": "Book",
    "@id": `${url}#book`,
    name: BOOK.title,
    alternativeHeadline: BOOK.subtitle,
    description: BOOK.blurb.join(" "),
    url,
    position: 1,
    isPartOf: {
      "@type": "BookSeries",
      "@id": AGILE_SERIES_URL,
      url: AGILE_SERIES_URL,
      name: BOOK.title,
      author: SITE_PERSON,
      hasPart: [
        { "@id": `${url}#book` },
        {
          "@type": "Book",
          "@id": AGILE_VOLUME_TWO_URL,
          url: AGILE_VOLUME_TWO_URL,
          sameAs: VOLUME_TWO_KINDLE_URL,
          name: BOOK.title,
          alternativeHeadline: VOLUME_TWO.subtitle,
          description: VOLUME_TWO.blurb,
          position: 2,
          author: SITE_PERSON,
          inLanguage: "en",
          image: {
            "@type": "ImageObject",
            contentUrl: `${SITE_URL}${VOLUME_TWO_COVER_URL}`,
            width: COVER_SIZE,
            height: COVER_SIZE,
            creditText: BOOK.author,
            copyrightNotice: COPYRIGHT_NOTICE,
          },
          encoding: VOLUME_TWO.downloads.map(({ type, url: file }) => ({
            "@type": "MediaObject",
            contentUrl: `${SITE_URL}${file}`,
            encodingFormat: type,
          })),
        },
      ],
    },
    isbn: BOOK_ISBN_DIGITS,
    // The Kindle edition has its own listing. Keep the print and digital ISBNs separate.
    workExample: {
      "@type": "Book",
      name: BOOK.title,
      author: SITE_PERSON,
      bookEdition: "Kindle",
      isbn: KINDLE_ISBN,
      bookFormat: "https://schema.org/EBook",
      url: KINDLE_URL,
    },
    inLanguage: "en",
    author: SITE_PERSON,
    copyrightHolder: SITE_PERSON,
    copyrightNotice: COPYRIGHT_NOTICE,
    image: {
      "@type": "ImageObject",
      contentUrl: `${SITE_URL}${COVER_URL}`,
      width: COVER_SIZE,
      height: COVER_SIZE,
      creditText: BOOK.author,
      copyrightNotice: COPYRIGHT_NOTICE,
    },
  };
}
