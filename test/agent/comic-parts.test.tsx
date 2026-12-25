/**
 * The comic part Amr's panel shares (src/components/agent/comic/): narration.
 * These pin that it is a caption and never a balloon, that nothing in it is
 * lettered, the brand's class rules, and that the folder stays runtime-free so
 * every page may import it. The look itself is checked in
 * test/design/comic-chat-css.
 */

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { render, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { Narration } from "@/components/agent/comic/comic-parts";

const ROOT = path.resolve(__dirname, "../..");
const COMIC_DIR = path.join(ROOT, "src/components/agent/comic");
const SOURCE = readFileSync(path.join(COMIC_DIR, "comic-parts.tsx"), "utf8");

const classes = (el: Element) => (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean);
const all = (root: Element) => [root, ...Array.from(root.querySelectorAll("*"))];
const first = (c: HTMLElement) => c.firstElementChild as HTMLElement;

/** The part drawn both ways, with every slot filled. */
function everyPart() {
  return render(
    <div data-testid="strip">
      <Narration label="Retro Board" actions={<button type="button">Try again</button>}>
        Amr added <span className="font-data">3</span> cards.
      </Narration>
      <Narration tone="error">Amr couldn&apos;t reach the server.</Narration>
    </div>
  );
}

describe("Narration", () => {
  it("is a narration caption, not a balloon", () => {
    const caption = first(render(<Narration>Amr is working in Retro Board…</Narration>).container);
    expect(caption.classList.contains("comic-caption")).toBe(true);
    expect(caption.classList.contains("balloon")).toBe(false);
    expect(caption.getAttribute("data-voice")).toBe("narration");
    expect(caption.getAttribute("data-tone")).toBe("note");
    expect(caption.querySelector(".sr-only")).toBeNull();
    expect(caption.querySelector("[data-caption-label], [data-caption-actions]")).toBeNull();
    // No label, no leading space.
    expect(caption.querySelector("[data-comic-content]")!.textContent).toBe(
      "Amr is working in Retro Board…"
    );
  });

  it("draws an error's danger line through data-tone", () => {
    const caption = first(
      render(<Narration tone="error">Amr couldn&apos;t reach the server.</Narration>).container
    );
    expect(caption.getAttribute("data-tone")).toBe("error");
    expect(caption).toHaveTextContent("Amr couldn't reach the server.");
  });

  it("puts the label first and the actions after the words, all in Inter", () => {
    const caption = first(
      render(
        <Narration
          label="Retro Board"
          actions={
            <>
              <button type="button">Try again</button>
              <button type="button">Go on</button>
            </>
          }
        >
          Amr added <span className="font-data">3</span> cards.
        </Narration>
      ).container
    );
    const label = caption.querySelector("[data-caption-label]")!;
    expect(label).toHaveTextContent("Retro Board");
    expect(label.classList.contains("font-medium")).toBe(true);
    const actions = caption.querySelector("[data-caption-actions]")!;
    expect(within(actions as HTMLElement).getAllByRole("button")).toHaveLength(2);
    const words = caption.querySelector("[data-comic-content]")!;
    expect(words.contains(label)).toBe(true);
    // A real space parts the label from the words, for readers, copy and find.
    expect(words.textContent).toBe("Retro Board Amr added 3 cards.");
    expect(words.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Captions are never lettered, the label and the data included.
    expect(caption.querySelector(".font-display")).toBeNull();
    expect(caption.classList.contains("font-display")).toBe(false);
    expect(caption.classList.contains("font-sans")).toBe(true);
  });

  it("is not a live region: the app's announcer speaks", () => {
    const { container } = render(
      <Narration tone="error" label="Note" actions={<button type="button">Try again</button>}>
        Something
      </Narration>
    );
    for (const el of all(first(container))) {
      expect(el.getAttribute("role")).toBeNull();
      expect(el.getAttribute("aria-live")).toBeNull();
    }
  });

  it("passes id and tabIndex through, for the focus handoff", () => {
    const caption = first(
      render(
        <Narration id="failure" tabIndex={-1}>
          Amr stopped.
        </Narration>
      ).container
    );
    expect(caption.id).toBe("failure");
    expect(caption.tabIndex).toBe(-1);
  });
});

describe("the part's look", () => {
  it("keeps the brand's class rules", () => {
    const strip = everyPart().getByTestId("strip");
    for (const el of all(strip)) {
      for (const c of classes(el)) {
        // Pills only for dots and bars, and none here; sentence case only.
        expect(c).not.toMatch(/^(?:[\w-]+:)*rounded-full$/);
        expect(c).not.toMatch(/^(?:[\w-]+:)*uppercase$/);
        // Nothing animates in, and nothing pulses.
        expect(c).not.toMatch(/^(?:[\w-]+:)*(?:animate-|fade-in|zoom-in|slide-in)/);
        // No glow, no gradient, no soft shadow: a balloon has no shadow at all.
        expect(c).not.toMatch(/^(?:[\w-]+:)*(?:shadow|drop-shadow|blur|bg-gradient|from-|to-)/);
        // Tokens only.
        expect(c).not.toMatch(/#[0-9a-f]{3,8}/i);
      }
    }
  });

  it("renders on a server, with no hooks", () => {
    const html = renderToStaticMarkup(<Narration tone="error">Oops</Narration>);
    expect(html).toContain('data-voice="narration"');
    expect(html).toContain('data-tone="error"');
  });
});

describe("the comic folder", () => {
  const files = readdirSync(COMIC_DIR).filter((f) => /\.(ts|tsx)$/.test(f));
  const ALLOWED =
    /^(?:react|@\/lib\/utils|@\/components\/ink\/[\w-]+|@\/lib\/ink\/[\w/-]+|\.\/[\w-]+)$/;

  it("imports only react, @/lib/utils, the ink art and its own files", () => {
    expect(files).toEqual(["comic-parts.tsx"]);
    for (const f of files) {
      const src = readFileSync(path.join(COMIC_DIR, f), "utf8");
      const specs = Array.from(src.matchAll(/\b(?:from|import)\s*\(?\s*["']([^"']+)["']/g)).map(
        (m) => m[1]
      );
      for (const spec of specs) expect(spec, `${f} imports ${spec}`).toMatch(ALLOWED);
    }
  });

  it("is server-safe: no client directive and no hooks", () => {
    for (const f of files) {
      const src = readFileSync(path.join(COMIC_DIR, f), "utf8");
      expect(src, f).not.toMatch(/^["']use client["']/m);
      expect(src, f).not.toMatch(/\buse[A-Z]\w*\(/);
    }
  });

  it("writes none of the banned shapes or faces into its source", () => {
    expect(SOURCE).not.toMatch(/\b(?:rounded-full|uppercase|animate-pulse|animate-in)\b/);
    expect(SOURCE).not.toMatch(/\b(?:fade-in|zoom-in|glow|gradient|neon)\b/i);
    expect(SOURCE).not.toMatch(/\[#[0-9a-f]{3,8}\]/i);
    // Captions are never lettered.
    expect(SOURCE).not.toMatch(/\bfont-display\b/);
  });
});
