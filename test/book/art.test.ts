// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import nextConfig from "../../next.config.mjs";
import {
  BOOK_SHARE_URL,
  COVER_INTRO_SIZE,
  COVER_INTRO_URL,
  COVER_SIZE,
  COVER_SMALL_SIZE,
  COVER_SMALL_URL,
  COVER_URL,
  PREVIEW_BACK_URL,
  PREVIEW_FRONT_URL,
  PREVIEW_SPINE_URL,
  SHARE_SIZE,
  SITE_SHARE_URL,
  VOLUME_TWO_BACK_URL,
  VOLUME_TWO_COVER_URL,
  VOLUME_TWO_POSTER_URL,
  VOLUME_TWO_SMALL_URL,
} from "@/lib/book/art";

const read = (url: string) => readFileSync(path.join(process.cwd(), "public", url));

/** A lossy WebP's frame size, from its VP8 header. */
function webpSize(bytes: Buffer) {
  expect(bytes.subarray(0, 4).toString("ascii")).toBe("RIFF");
  expect(bytes.subarray(8, 16).toString("ascii")).toBe("WEBPVP8 ");
  return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
}

/** A JPEG's size, from its first start-of-frame marker. */
function jpegSize(bytes: Buffer) {
  expect(bytes.readUInt16BE(0)).toBe(0xffd8);
  let at = 2;
  while (at < bytes.length) {
    const marker = bytes.readUInt16BE(at);
    if (marker >= 0xffc0 && marker <= 0xffc2) {
      return { height: bytes.readUInt16BE(at + 5), width: bytes.readUInt16BE(at + 7) };
    }
    at += 2 + bytes.readUInt16BE(at + 2);
  }
  throw new Error("no frame header");
}

const FILES = [
  COVER_URL,
  COVER_INTRO_URL,
  COVER_SMALL_URL,
  PREVIEW_FRONT_URL,
  PREVIEW_BACK_URL,
  PREVIEW_SPINE_URL,
  VOLUME_TWO_COVER_URL,
  VOLUME_TWO_POSTER_URL,
  VOLUME_TWO_SMALL_URL,
  VOLUME_TWO_BACK_URL,
  BOOK_SHARE_URL,
  SITE_SHARE_URL,
];

describe("the book's art", () => {
  it.each(FILES)("%s is named after its content, so immutable caching is safe", (url) => {
    const prefix = createHash("sha256").update(read(url)).digest("hex").slice(0, 8);
    expect(url).toMatch(new RegExp(`^/media/[a-z0-9-]+\\.${prefix}\\.(?:webp|jpg)$`));
  });

  it("has the square cover at each size", () => {
    expect(webpSize(read(COVER_URL))).toEqual({ width: COVER_SIZE, height: COVER_SIZE });
    expect(webpSize(read(COVER_INTRO_URL))).toEqual({
      width: COVER_INTRO_SIZE,
      height: COVER_INTRO_SIZE,
    });
    expect(webpSize(read(COVER_SMALL_URL))).toEqual({
      width: COVER_SMALL_SIZE,
      height: COVER_SMALL_SIZE,
    });
  });

  it("uses matching square covers and a narrow spine in the 3D preview", () => {
    const viewer = read("/comic-preview.js").toString("utf8");
    for (const url of [PREVIEW_FRONT_URL, PREVIEW_BACK_URL, PREVIEW_SPINE_URL]) {
      expect(viewer).toContain(url);
    }
    expect(webpSize(read(PREVIEW_FRONT_URL))).toEqual({ width: 1080, height: 1080 });
    expect(webpSize(read(PREVIEW_BACK_URL))).toEqual({ width: 1222, height: 1222 });
    expect(webpSize(read(PREVIEW_SPINE_URL))).toEqual({ width: 52, height: 1222 });
  });

  it("uses Volume 2’s large cover in 3D with the ebook’s own illustrated back", () => {
    const viewer = read("/comic-preview.js").toString("utf8");
    expect(viewer).toContain(VOLUME_TWO_COVER_URL);
    expect(viewer).toContain(VOLUME_TWO_BACK_URL);
    expect(webpSize(read(VOLUME_TWO_COVER_URL))).toEqual({ width: COVER_SIZE, height: COVER_SIZE });
    expect(webpSize(read(VOLUME_TWO_POSTER_URL))).toEqual({
      width: COVER_INTRO_SIZE,
      height: COVER_INTRO_SIZE,
    });
    expect(webpSize(read(VOLUME_TWO_SMALL_URL))).toEqual({
      width: COVER_SMALL_SIZE,
      height: COVER_SMALL_SIZE,
    });
    expect(webpSize(read(VOLUME_TWO_BACK_URL))).toEqual({ width: 1222, height: 1222 });
  });

  it("has share images of the size link previews ask for", () => {
    expect(jpegSize(read(BOOK_SHARE_URL))).toEqual(SHARE_SIZE);
    expect(jpegSize(read(SITE_SHARE_URL))).toEqual(SHARE_SIZE);
  });

  it("stays small enough for a phone on a slow connection", () => {
    expect(read(COVER_SMALL_URL).length).toBeLessThan(120 * 1024);
    expect(read(VOLUME_TWO_SMALL_URL).length).toBeLessThan(120 * 1024);
    // Both high-density posters together cost less than the original cover alone.
    expect(read(VOLUME_TWO_POSTER_URL).length + read(COVER_INTRO_URL).length).toBeLessThan(
      read(COVER_URL).length
    );
    expect(read(COVER_INTRO_URL).length).toBeLessThan(96 * 1024);
    for (const url of FILES) expect(read(url).length).toBeLessThan(300 * 1024);
  });

  it("is everything in public/media: no proof or story art", () => {
    const dir = path.join(process.cwd(), "public", "media");
    expect(readdirSync(dir).sort()).toEqual(FILES.map((url) => path.basename(url)).sort());
  });

  it("is cached for a year, and only the share images may be shown by other sites", async () => {
    const rules = await nextConfig.headers!();
    const media = rules.find((r) => r.source === "/media/:path*");
    expect(media?.headers).toEqual([
      { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
    ]);
    const share = rules.find((r) => r.source === "/media/share-:file");
    expect(share?.headers).toEqual([
      { key: "Cross-Origin-Resource-Policy", value: "cross-origin" },
    ]);
    // It comes after the site-wide same-origin rule, so it's the one that holds.
    expect(rules.indexOf(share!)).toBeGreaterThan(rules.findIndex((r) => r.source === "/(.*)"));
    // The source names files under /media only, never the /book page.
    expect(rules.some((r) => r.source.startsWith("/book"))).toBe(false);
  });
});
