// @vitest-environment node
/**
 * A page on paper (globals.css, ON PAPER; DNA-SPEC §9): the team's work and the
 * tool's name print, the site's own furniture doesn't. A new piece of furniture
 * has to say here which of the two it is.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
const paper = css.slice(css.indexOf("ON PAPER"), css.indexOf("COMIC INTROS"));

/** Parts with a `data-chrome` name that belong to the team's work, so they print. */
const WORK = ["insights", "next-ceremony", "start-flow"];

function chromeNames(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".tsx"))
    .flatMap((f) =>
      Array.from(
        readFileSync(path.join(dir, f), "utf8").matchAll(
          /^\s*(?:<\w+ [^\n]*)?data-chrome="([\w-]+)"/gm
        )
      ).map((m) => m[1])
    );
}

describe("a page on paper", () => {
  it("leaves every piece of the site's own furniture behind", () => {
    const names = Array.from(new Set(chromeNames(path.join(process.cwd(), "src"))));
    expect(names).toEqual(expect.arrayContaining(["header", "sidebar", "tool-toolbar"]));
    const printed = names.filter((n) => !paper.includes(`[data-chrome="${n}"]`));
    expect(printed.sort()).toEqual(WORK);
  });

  it("drops buttons to press, but not one that shows a choice or is a line of words", () => {
    expect(paper).toMatch(
      /:is\(button, a\)\[data-variant\]:not\(\[aria-pressed\], \[role\], \.text-left\)\s*\{\s*display: none !important;/
    );
  });

  it("keeps the title's drawing, as lines", () => {
    expect(css).toMatch(
      /\.ink-lean:not\(\[data-paper="lines"\]\),[^{}]*\{\s*display: none !important;/
    );
    const play = readFileSync(path.join(process.cwd(), "src/components/ink/ink-play.tsx"), "utf8");
    expect(play).toContain('data-paper="lines"');
  });

  it("keeps a drawing that data lies on, as lines too", () => {
    // Left alone, never forced to show: one that its own class hides stays hidden.
    expect(css).toMatch(
      /\.ink-art:not\(\[data-paper="lines"\], \[data-paper="lines"\] \*\)\s*\{\s*display: none !important;/
    );
    expect(paper).not.toMatch(/\[data-paper="lines"\][^{}]*\{\s*display: block/);
    const art = readFileSync(path.join(process.cwd(), "src/components/ink/ink-art.tsx"), "utf8");
    expect(art).toContain('data-paper={prints ? "lines" : undefined}');
  });

  it("keeps a panel's top in one piece with its heading", () => {
    expect(paper).toMatch(
      /\.panel > :first-child:not\(:last-child\):has\([^{]*\{\s*break-inside: avoid;\s*break-after: avoid;/
    );
  });

  it("gives a heading that sorts no box, or Chrome leaves it out on the next sheet", () => {
    expect(paper).toMatch(/thead button:not\([^{]*\)\s*\{\s*display: contents !important;/);
  });

  it("lets a chart shrink to the sheet", () => {
    expect(paper).toMatch(/\.recharts-surface\s*\{\s*max-width: 100% !important;/);
  });

  it("shows a switch that is off too, and light words on the fill they need", () => {
    // Without its fill and its edge, an off switch left its words beside an empty space.
    const kept = paper.match(/:is\(([^{]*)\)\s*\{\s*print-color-adjust: exact;/)?.[1];
    expect(kept).toContain('[role="switch"]');
    expect(kept).toContain('[class~="bg-primary"]');
    expect(paper).toMatch(/\[role="switch"\] \{\s*border-color: var\(--border\) !important;/);
  });

  it("never cuts a folded box, and leaves the folded analysis on the screen", () => {
    // Its empty edge, or the one line that says nothing, took a sheet of its own.
    expect(paper).toMatch(/details:not\(\[open\]\) \{\s*break-inside: avoid;/);
    const analysis = path.join(process.cwd(), "src/components/shared/advanced-analysis.tsx");
    expect(readFileSync(analysis, "utf8")).toContain("print:[&:not([open])]:hidden");
  });

  it("leaves where the keyboard was on the screen", () => {
    expect(paper).toMatch(/\n {2}:focus \{\s*outline: none !important;/);
    expect(paper).toMatch(/:focus:not\([^)]*\) \{\s*--tw-ring-shadow: 0 0 transparent !important;/);
  });

  it("stands Amr once, after the last line, and leaves his chat on the screen", () => {
    // Held to the window's corner, he was printed on every sheet, over its words.
    const amr = paper.match(/\n {2}\[data-amr-button\] \{([^}]*)\}/)?.[1];
    expect(amr).toMatch(/position: relative !important/);
    expect(amr).toMatch(/inset: auto !important/);
    expect(amr).not.toMatch(/display: none/);
    expect(paper).toMatch(/\[data-amr-bubble-region\],\s*#amr-panel \{\s*display: none !important/);
  });
});
