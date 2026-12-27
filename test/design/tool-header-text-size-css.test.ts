// @vitest-environment node
/**
 * The tool header at the browser's 200% text size. With the default font
 * size doubled, a 375 px phone laid /retro out 401 px wide (the saved chip
 * wouldn't wrap), a tablet put the toolbar beside the title at twice its
 * width, and most titles had a word wider than the room beside the drawing.
 * Each time the page was wider than the screen and the phone zoomed out.
 * (At 100% too, a visitor's toolbar beside the title from 640 px left the
 * title 36 to 92 px on a tablet: it now stacks below 64em.)
 *
 * The fix leans on media queries in em, which follow the browser's text size
 * (64em is 1024 px at 16 px, 2048 px at 32 px), written as arbitrary Tailwind
 * variants. This builds the header's and the chip's real classes, read from
 * their source, with the project's Tailwind config and checks what the
 * browser gets: a variant Tailwind can't parse is dropped without a word.
 * (Headless Chrome at 320/360/375 px, 100% and 200% text, has the layout.)
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import postcss, { type AtRule, type Root, type Rule } from "postcss";
import tailwindcss from "tailwindcss";
import loadConfig from "tailwindcss/loadConfig";
import { beforeAll, describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

const wrapper = read("src/components/layout/tool-page-wrapper.tsx");
const chip = read("src/components/data/saved-chip.tsx");

/**
 * Every class in a className="…" (or the fixed classes of a
 * className={cn("…", …)}) whose list contains `marker`.
 */
function classesWith(src: string, marker: string): string[] {
  const lists = Array.from(
    src.matchAll(/className=(?:"([^"]+)"|\{cn\(\s*"([^"]+)")/g),
    (m) => m[1] ?? m[2]
  ).filter((list) => list.split(/\s+/).includes(marker));
  expect(lists, `a className with ${marker}`).toHaveLength(1);
  return lists[0].split(/\s+/);
}

const HEADER = classesWith(wrapper, "ink-host");
const TITLE_ROW = classesWith(wrapper, "[@media_not_all_and_(min-width:64em)]:flex-wrap");
const TITLE_BLOCK = classesWith(wrapper, "[@media_not_all_and_(min-width:64em)]:break-words");
const CHIP_BOX = chip.match(/const CHIP_BOX =\s*"([^"]+)"/)![1].split(/\s+/);

let root: Root;

beforeAll(async () => {
  const config = loadConfig(path.join(ROOT, "tailwind.config.ts"));
  const all = [...HEADER, ...TITLE_ROW, ...TITLE_BLOCK, ...CHIP_BOX];
  const result = await postcss([
    tailwindcss({
      ...config,
      content: [{ raw: `<div class="${all.join(" ")}"></div>`, extension: "html" }],
    }),
  ]).process("@tailwind utilities;", { from: undefined });
  root = result.root;
}, 60_000);

/** A selector as written in CSS (`.\[min\(8rem\2c 100\%\)\]`) back to its class name. */
const unescapeClass = (selector: string) =>
  selector
    .replace(/^\./, "")
    .replace(/\\([0-9a-fA-F]{1,6}\s?|[\s\S])/g, (_, e: string) =>
      /^[0-9a-fA-F]{1,6}\s?$/.test(e) ? String.fromCodePoint(parseInt(e, 16)) : e
    );

/**
 * The declarations of the rule for `cls`, as "prop: value", "; "-joined:
 * inside `@media <media>` (spaces ignored), or outside any at-rule when
 * `media` is null. Null when Tailwind emitted no such rule.
 */
function declarationsOf(cls: string, media: string | null): string | null {
  let found: string | null = null;
  root.walkRules((rule: Rule) => {
    if (unescapeClass(rule.selector) !== cls) return;
    const parent = rule.parent as AtRule | Root;
    // Tailwind names `[@media(min-width:64em)]`'s at-rule "media(min-width:64em)"
    // with no params (no space to split on); the browser reads both forms.
    const at =
      parent.type === "atrule"
        ? `${(parent as AtRule).name} ${(parent as AtRule).params}`.replace(/\s+/g, "")
        : null;
    if (at !== (media === null ? null : `media${media.replace(/\s+/g, "")}`)) return;
    const decls: string[] = [];
    rule.walkDecls((d) => {
      decls.push(`${d.prop}: ${d.value}`);
    });
    found = decls.join("; ");
  });
  return found;
}

describe("the tool header at 200% text", () => {
  it("puts the toolbar beside the title from 64em, so 200% text stacks it below 2048 px", () => {
    expect(HEADER).toEqual(expect.arrayContaining(["flex", "flex-col"]));
    // A px breakpoint holds whatever the text size: sm: crushed a visitor's
    // title on a tablet, and at 200% text the page overflowed.
    expect(HEADER.filter((c) => /^(sm|md|lg|xl):(flex-row|items-start)$/.test(c))).toEqual([]);
    const row = "(min-width: 64em)";
    expect(declarationsOf("[@media(min-width:64em)]:flex-row", row)).toBe("flex-direction: row");
    expect(declarationsOf("[@media(min-width:64em)]:items-start", row)).toBe(
      "align-items: flex-start"
    );
  });

  it("puts the toolbar under the title when it would leave the title less than 24rem", () => {
    // A 1024 px window with the sidebar open: the title had 83 px beside the
    // toolbar, and ran under the star.
    const row = "(min-width: 64em)";
    expect(HEADER).toContain("[@media(min-width:64em)]:flex-wrap");
    expect(declarationsOf("[@media(min-width:64em)]:flex-wrap", row)).toBe("flex-wrap: wrap");
    expect(TITLE_ROW).toContain("[@media(min-width:64em)]:basis-96");
    expect(declarationsOf("[@media(min-width:64em)]:basis-96", row)).toBe("flex-basis: 24rem");
  });

  it("moves a squeezed title under its drawing and breaks a word too wide, only while stacked", () => {
    const stacked = "not all and (min-width: 64em)";
    expect(declarationsOf("[@media_not_all_and_(min-width:64em)]:flex-wrap", stacked)).toBe(
      "flex-wrap: wrap"
    );
    expect(
      declarationsOf("[@media_not_all_and_(min-width:64em)]:min-w-[min(8rem,100%)]", stacked)
    ).toBe("min-width: min(8rem, 100%)");
    expect(declarationsOf("[@media_not_all_and_(min-width:64em)]:break-words", stacked)).toBe(
      "overflow-wrap: break-word"
    );
    // Beside the toolbar (64em up) the title's words stay whole, as before.
    expect(TITLE_BLOCK).not.toContain("break-words");
    expect(TITLE_ROW).not.toContain("flex-wrap");
  });
});

describe("the saved chip at 200% text", () => {
  it("is never wider than its row and has no line that refuses to wrap", () => {
    expect(CHIP_BOX).toContain("max-w-full");
    expect(declarationsOf("max-w-full", null)).toBe("max-width: 100%");
    // Code, not the comments that explain why it's gone.
    const code = chip.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    expect(code).not.toMatch(/whitespace-nowrap/);
  });

  it("has corners that are a full pill at 44 px (half of min-h-11) and a rounded box when taller", () => {
    expect(CHIP_BOX).toEqual(expect.arrayContaining(["pointer-coarse:min-h-11", "min-h-8"]));
    expect(CHIP_BOX).not.toContain("rounded-full");
    expect(declarationsOf("rounded-[1.375rem]", null)).toBe("border-radius: 1.375rem");
    expect(declarationsOf("pointer-coarse:min-h-11", "(pointer: coarse)")).toBe(
      "min-height: 2.75rem"
    );
  });
});
