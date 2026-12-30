// @vitest-environment node
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { expect, it } from "vitest";
import { VOLUME_TWO } from "@/lib/book/book";

// Check the published bytes against the supplied edition, including on Windows.
// Stream the files so the test doesn't hold two entire books in memory.
const digest = {
  PDF: "8342753bd29245993e5393769de10199118e96e0db43733a20357157b4cdcc45",
  EPUB: "48f44d3eef1bea7dd6b2fe5107b1c259c7610bcb9091392f6a0615476527419e",
};

it.each(VOLUME_TWO.downloads)(
  "serves the original Volume 2 $format",
  async ({ url, bytes, format }) => {
    const file = path.join(process.cwd(), "public", url);
    expect((await stat(file)).size).toBe(bytes);
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(file)) hash.update(chunk);
    expect(hash.digest("hex")).toBe(digest[format]);
  }
);
