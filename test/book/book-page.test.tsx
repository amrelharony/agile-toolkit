/**
 * /book: the printed book in its own words, its contents, and what search
 * engines and link previews are told about it.
 */

import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({
    title,
    description,
    children,
  }: {
    title: string;
    description: string;
    children: ReactNode;
  }) => (
    <div>
      <h1>{title}</h1>
      <p>{description}</p>
      {children}
    </div>
  ),
}));

import BookPage, { metadata } from "@/app/(tools)/book/page";
import sitemap from "@/app/sitemap";
import {
  BOOK_SHARE_URL,
  COVER_INTRO_URL,
  COVER_SMALL_URL,
  COVER_URL,
  VOLUME_TWO_COVER_URL,
  VOLUME_TWO_POSTER_URL,
  VOLUME_TWO_SMALL_URL,
} from "@/lib/book/art";
import { BOOK } from "@/lib/book/book";
import { BOOK_EPISODES } from "@/lib/comics/book-episodes";

afterEach(cleanup);

describe("/book", () => {
  it("says what the cover says", () => {
    render(<BookPage />);
    expect(screen.getByRole("heading", { level: 1, name: "Agile at Work" })).toBeTruthy();
    expect(
      screen.getByText("26 Stories About Working Better Together, by Amr Elharony")
    ).toBeTruthy();
    expect(screen.getByText("Volume 1")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Every team has its characters." })).toBeTruthy();
    for (const paragraph of BOOK.blurb) expect(screen.getByText(paragraph)).toBeTruthy();
    expect(screen.getByText(BOOK.authorBio)).toBeTruthy();
    expect(
      screen.getByText("Print ISBN 978-977-95-9064-6 · Kindle ISBN 9789779590653")
    ).toBeTruthy();
  });

  it("leads with Volume 2 and offers both covers at the size the screen needs", () => {
    render(<BookPage />);
    const volumeTwo = screen.getByRole("region", { name: "Who Invited AI to the Standup?" });
    expect(volumeTwo.id).toBe("next-volume");
    const poster = within(volumeTwo).getByRole("img", { name: /^Volume 2 cover/ });
    expect(poster).toHaveAttribute("src", VOLUME_TWO_POSTER_URL);
    expect(poster.getAttribute("srcset")).toContain(`${VOLUME_TWO_SMALL_URL} 540w`);
    expect(poster.getAttribute("srcset")).toContain(`${VOLUME_TWO_POSTER_URL} 720w`);
    expect(poster.getAttribute("srcset")).not.toContain(VOLUME_TWO_COVER_URL);
    expect(poster).toHaveAttribute("fetchpriority", "high");
    expect(poster).not.toHaveAttribute("loading", "lazy");
    expect(screen.getByRole("link", { name: "View full cover of Volume 2" })).toHaveAttribute(
      "href",
      VOLUME_TWO_COVER_URL
    );
    const cover = screen.getByRole("img", { name: /^The front cover/ });
    expect(poster.compareDocumentPosition(cover) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(cover).toHaveAttribute("src", COVER_INTRO_URL);
    expect(cover.getAttribute("srcset")).toContain(`${COVER_SMALL_URL} 540w`);
    expect(cover.getAttribute("srcset")).toContain(`${COVER_INTRO_URL} 720w`);
    expect(cover).toHaveAttribute("loading", "lazy");
    expect(cover).toHaveAttribute("fetchpriority", "low");
    expect(screen.getByRole("link", { name: "View full cover of Volume 1" })).toHaveAttribute(
      "href",
      COVER_URL
    );
  });

  it("offers both complete files on Volume 2 only, with sizes and native downloads", () => {
    const { container } = render(<BookPage />);
    const second = within(screen.getByRole("region", { name: "Who Invited AI to the Standup?" }));
    expect(container.querySelectorAll("a[download]")).toHaveLength(2);
    for (const [format, type, size] of [
      ["PDF", "application/pdf", "49.9 MB"],
      ["EPUB", "application/epub+zip", "46.2 MB"],
    ]) {
      const link = second.getByRole("link", { name: new RegExp(`Download ${format} of Volume 2`) });
      expect(link).toHaveAttribute("download");
      expect(link).toHaveAttribute("type", type);
      expect(link).toHaveAttribute("href", `/agile-at-work-volume-2.${format.toLowerCase()}`);
      expect(link).toHaveTextContent(size);
    }
  });

  it("lists all 26 episodes with the page each starts on, and links to its preview", () => {
    render(<BookPage />);
    const contents = screen.getByRole("list");
    const items = within(contents).getAllByRole("listitem");
    expect(items).toHaveLength(26);
    BOOK_EPISODES.forEach((episode, i) => {
      expect(items[i].textContent).toBe(`${episode.ep}${episode.title}page ${episode.bookPage}`);
    });
    const links = within(contents).getAllByRole("link");
    expect(links).toHaveLength(26);
    links.forEach((link, i) => {
      expect(link).toHaveAttribute("href", `/comics?ep=${i + 1}`);
      expect(link).toHaveAttribute("id", `story-${i + 1}`);
    });
  });

  it("sends readers on to the comics", () => {
    render(<BookPage />);
    expect(screen.getByRole("link", { name: "Read the comics" })).toHaveAttribute(
      "href",
      "/comics"
    );
  });

  it("keeps the exercise distinct from the volume and links to the standup exercise in the decision log", () => {
    render(<BookPage />);
    const section = within(screen.getByRole("region", { name: "Who Invited AI to the Standup?" }));
    expect(section.getByRole("link", { name: /15-minute team exercise/ })).toHaveAttribute(
      "href",
      "https://amrelharony.com/books#team-exercise"
    );
    expect(section.getByRole("link", { name: "Open the Decision Log" })).toHaveAttribute(
      "href",
      "/decision-log?exercise=standup&from=volume"
    );
    const arabic = screen.getByRole("link", { name: /عمرو الحاروني/ });
    expect(arabic).toHaveAttribute("href", "https://amrelharony.com/ar");
    expect(arabic).toHaveAttribute("lang", "ar");
    expect(arabic).toHaveAttribute("dir", "rtl");
  });

  it("links each volume to its own Kindle listing", () => {
    render(<BookPage />);
    expect(screen.getByRole("link", { name: "View on Amazon · Kindle" })).toHaveAttribute(
      "href",
      "https://www.amazon.com/dp/B0HWR9FNDK"
    );
    const volumeTwo = within(
      screen.getByRole("region", { name: "Who Invited AI to the Standup?" })
    );
    expect(volumeTwo.getByRole("link", { name: /Volume 2 on Amazon · Kindle/ })).toHaveAttribute(
      "href",
      "https://www.amazon.com/dp/B0HXZ32QM4"
    );
  });

  it("links the series guide, author and community without confusing the weekly comics with volume two", () => {
    render(<BookPage />);
    expect(
      screen.getByRole("link", { name: "Explore both volumes of Agile at Work" })
    ).toHaveAttribute("href", "https://amrelharony.com/books#agile-at-work");
    expect(screen.getByRole("link", { name: "Amr Elharony" })).toHaveAttribute(
      "href",
      "https://amrelharony.com"
    );
    expect(screen.getByRole("link", { name: "Read Fintech Bilinguals" })).toHaveAttribute(
      "href",
      "https://fintechbilinguals.amrelharony.com/"
    );
    expect(metadata.title).toBe("Agile at Work, Volumes 1 and 2 by Amr Elharony");
  });

  it("describes the book for search engines", () => {
    const { container } = render(<BookPage />);
    const script = container.querySelector('script[type="application/ld+json"]')!;
    const data = JSON.parse(script.textContent!);
    expect(data).toMatchObject({
      "@type": "Book",
      "@id": "https://agile.amrelharony.com/book#book",
      position: 1,
      isPartOf: {
        "@type": "BookSeries",
        "@id": "https://amrelharony.com/books#agile-at-work",
      },
      name: "Agile at Work",
      isbn: "9789779590646",
      url: "https://agile.amrelharony.com/book",
      workExample: {
        "@type": "Book",
        bookFormat: "https://schema.org/EBook",
        bookEdition: "Kindle",
        url: "https://www.amazon.com/dp/B0HWR9FNDK",
      },
      author: { "@type": "Person", "@id": "https://amrelharony.com/#person", name: "Amr Elharony" },
      image: { contentUrl: `https://agile.amrelharony.com${COVER_URL}` },
    });
    expect(data.workExample.isbn).toBe("9789779590653");
    expect(data.isPartOf.hasPart[1]).toMatchObject({
      "@id": "https://amrelharony.com/agile-at-work-vol-2",
      alternativeHeadline: "Who Invited AI to the Standup?",
      position: 2,
      sameAs: "https://www.amazon.com/dp/B0HXZ32QM4",
      image: { contentUrl: `https://agile.amrelharony.com${VOLUME_TWO_COVER_URL}` },
      encoding: [
        {
          contentUrl: "https://agile.amrelharony.com/agile-at-work-volume-2.pdf",
          encodingFormat: "application/pdf",
        },
        {
          contentUrl: "https://agile.amrelharony.com/agile-at-work-volume-2.epub",
          encodingFormat: "application/epub+zip",
        },
      ],
    });
    expect(screen.getByRole("link", { name: /Explore Volume 2/ })).toHaveAttribute(
      "href",
      data.isPartOf.hasPart[1].url
    );
    expect(screen.getByRole("link", { name: /Amr’s talks/ })).toHaveAttribute(
      "href",
      "https://amrelharony.com/speaking#sessions"
    );
  });

  it("has its own address, share image and no-AI tag", () => {
    expect(metadata.alternates?.canonical).toBe("/book");
    expect(metadata.openGraph?.images).toEqual([`https://agile.amrelharony.com${BOOK_SHARE_URL}`]);
    expect(metadata.other).toEqual({ robots: "noai, noimageai" });
    expect(metadata.robots).toBeUndefined();
  });

  it("is in the sitemap", () => {
    expect(sitemap().map((entry) => entry.url)).toContain("https://agile.amrelharony.com/book");
  });
});
