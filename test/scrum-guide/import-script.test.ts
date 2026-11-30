// @vitest-environment node
/**
 * scripts/import-scrum-guide.mjs — reads a saved copy of scrumguides.org's
 * page into guide-2020.ts, so nobody types the Guide. These cases run it on
 * a page of our own words with the Guide's headings and the page's shape:
 * the column, the title's superscript, the site's note, li > p, the quote,
 * strong over em, the empty paragraph and the licence paragraph's links.
 * Anything it doesn't know must fail the import. (The lead proves it on the
 * owner's file and commits the generated module with its own test.)
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_OUT,
  MARK,
  SITE_NOTE_START,
  buildGuideModule,
  guideFacts,
  parseArgs,
  parseGuide,
} from "../../scripts/import-scrum-guide.mjs";
import { GUIDE_ATTRIBUTION } from "@/lib/scrum-guide/credit";
import {
  GUIDE_SECTIONS,
  guidePlainText,
  guideWordCount,
  type GuideSection,
  type GuideText,
} from "@/lib/scrum-guide/ids";

const CONTRACT = { GUIDE_SECTIONS, GUIDE_ATTRIBUTION, guidePlainText, guideWordCount };
const OPTS = { sections: GUIDE_SECTIONS, attribution: GUIDE_ATTRIBUTION };

const LICENCE_A = "https://example.org/licence/legal";
const LICENCE_B = "https://example.org/licence";

/** Each part's body on the test page (our own words); a part not named gets one paragraph. */
const BODIES: Record<string, string> = {
  definition: "<ol>\n<li><p>Step   one</p></li>\n<li><p>Step two</p></li>\n</ol>",
  values: "<p>Five values: <strong><em>Alpha, Beta</em></strong>, said plainly.</p>",
  team: "<p>  Spaced \n  <em> out </em>  words  </p><ul><li><p>A</p></li><li><p>B</p></li></ul>",
  "product-goal": "<blockquote>\n<p><em>A quoted line.</em></p>\n</blockquote>",
  acknowledgements: "",
  history: `<p>Some history.</p><p><br></p><p><em>${GUIDE_ATTRIBUTION.copyright} and our own closing words, <a href="${LICENCE_A}">${LICENCE_A}</a> and <a href="${LICENCE_B}">${LICENCE_B}</a>.</em></p>`,
};

function page(
  opts: {
    sections?: readonly GuideSection[];
    bodies?: Record<string, string>;
    title?: string;
    note?: string;
  } = {}
): string {
  const sections = opts.sections ?? GUIDE_SECTIONS;
  const bodies = { ...BODIES, ...opts.bodies };
  const parts = sections
    .map(
      (s) =>
        `<h${s.level} id="${s.id}">${s.title}</h${s.level}>\n${bodies[s.id] ?? `<p>Words about ${s.id}.</p>`}`
    )
    .join("\n");
  return `<!doctype html><html><head><title>t</title></head><body>
<div class="container"><div class="row">
<div class="col-md-3"><ul><li><a href="#purpose">Contents</a></li></ul></div>
<div class="col-md-9">
<div class="page-header"><h1>${opts.title ?? "The 2020 Scrum Guide<sup>TM<sup></sup></sup>"}</h1></div>
<p>${opts.note ?? `${SITE_NOTE_START} of the PDF, <a href="/guide.pdf">here</a>.`}</p>
${parts}
</div></div></div>
<footer><p>© 2025 The site. All rights reserved.</p></footer>
</body></html>`;
}

const part = (guide: GuideText, id: string) => guide.sections.find((s) => s.id === id)!;

describe("the importer reads a well-formed page", () => {
  const guide = parseGuide(page(), OPTS) as GuideText;

  it("reads the title with ™ and every part in order, at its level", () => {
    expect(guide.title).toBe("The 2020 Scrum Guide™");
    expect(guide.sections.map((s) => [s.id, s.level, s.title])).toEqual(
      GUIDE_SECTIONS.map((s) => [s.id, s.level, s.title])
    );
  });

  it("skips the site's note, the contents and the footer", () => {
    const all = guidePlainText(guide);
    expect(all).not.toContain(SITE_NOTE_START);
    expect(all).not.toContain("Contents");
    expect(all).not.toContain("All rights reserved");
    expect(part(guide, "purpose").blocks).toEqual([
      { kind: "p", runs: [{ text: "Words about purpose." }] },
    ]);
  });

  it("keeps lists of li > p, the quote, and strong over em as one run", () => {
    expect(part(guide, "definition").blocks).toEqual([
      { kind: "ol", items: [[{ text: "Step one" }], [{ text: "Step two" }]] },
    ]);
    expect(part(guide, "values").blocks[0]).toEqual({
      kind: "p",
      runs: [
        { text: "Five values: " },
        { text: "Alpha, Beta", em: true, strong: true },
        { text: ", said plainly." },
      ],
    });
    expect(part(guide, "product-goal").blocks).toEqual([
      { kind: "quote", runs: [{ text: "A quoted line.", em: true }] },
    ]);
  });

  it("collapses whitespace across runs and trims each block, as a browser shows it", () => {
    expect(part(guide, "team").blocks[0]).toEqual({
      kind: "p",
      runs: [{ text: "Spaced " }, { text: "out ", em: true }, { text: "words" }],
    });
    expect(part(guide, "team").blocks[1]).toEqual({
      kind: "ul",
      items: [[{ text: "A" }], [{ text: "B" }]],
    });
  });

  it("skips empty paragraphs and keeps a part with no text of its own", () => {
    expect(part(guide, "acknowledgements").blocks).toEqual([]);
    expect(part(guide, "history").blocks).toHaveLength(2);
  });

  it("keeps the licence notice last, with its addresses as link runs", () => {
    const last = part(guide, "history").blocks.at(-1)!;
    expect(last.kind).toBe("p");
    const runs = last.kind === "p" ? last.runs : [];
    expect(runs[0].text.startsWith(GUIDE_ATTRIBUTION.copyright)).toBe(true);
    expect(runs.every((r) => r.em)).toBe(true);
    expect(runs.filter((r) => r.href).map((r) => [r.text, r.href])).toEqual([
      [LICENCE_A, LICENCE_A],
      [LICENCE_B, LICENCE_B],
    ]);
  });
});

describe("the generated module", () => {
  const { guide, facts, source } = buildGuideModule(page(), CONTRACT);

  it("carries the header and the whole credit", () => {
    expect(source.startsWith(`/**\n * ${MARK}`)).toBe(true);
    expect(MARK).toBe("Generated by scripts/import-scrum-guide.mjs; don't edit.");
    expect(source).toContain(GUIDE_ATTRIBUTION.text);
    expect(source).toContain(GUIDE_ATTRIBUTION.licenceUrl);
    expect(source).toContain(GUIDE_ATTRIBUTION.sourceUrl);
    expect(source).toContain('import type { GuideText } from "./ids";');
  });

  it("exports the text, its word count and its checksum over guidePlainText", () => {
    const text = guidePlainText(guide as GuideText);
    expect(facts.words).toBe(guideWordCount(text));
    expect(facts.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(guideFacts(guide, CONTRACT)).toEqual(facts);
    expect(source).toContain(`export const GUIDE_WORDS = ${facts.words};`);
    expect(source).toContain(`export const GUIDE_SHA256 = "${facts.sha256}";`);
    expect(source).toContain("export const GUIDE_2020: GuideText = ");
  });

  it("changes its checksum when one word changes", () => {
    const other = buildGuideModule(page({ bodies: { purpose: "<p>Other words.</p>" } }), CONTRACT);
    expect(other.facts.sha256).not.toBe(facts.sha256);
  });
});

describe("the importer fails on anything it doesn't know", () => {
  const fails = (html: string, message: RegExp) =>
    expect(() => parseGuide(html, OPTS)).toThrow(message);

  it("a heading that isn't the next part, or at another level", () => {
    const renamed = GUIDE_SECTIONS.map((s) =>
      s.id === "sprint" ? { ...s, title: "The Sprints" } : s
    );
    fails(page({ sections: renamed }), /Heading "The Sprints" \(h3\) isn't the next part/);
    const moved = GUIDE_SECTIONS.map((s) => (s.id === "people" ? { ...s, level: 3 as const } : s));
    fails(page({ sections: moved }), /Heading "People" \(h3\)/);
  });

  it("a missing part, and an extra heading after the last", () => {
    fails(
      page({ sections: GUIDE_SECTIONS.filter((s) => s.id !== "history") }),
      /The page has 30 parts, not 31: "Scrum Guide History" is missing/
    );
    fails(
      page({ bodies: { history: `${BODIES.history}<h2>Appendix</h2>` } }),
      /An extra heading "Appendix" follows the last part/
    );
  });

  it("a block or an inline tag it doesn't know", () => {
    fails(
      page({ bodies: { theory: "<table><tr><td>x</td></tr></table>" } }),
      /theory's <table> is a block/
    );
    fails(
      page({ bodies: { theory: "<p>A <span>span</span>.</p>" } }),
      /theory's <p> holds a <span>/
    );
    fails(
      page({ bodies: { theory: "<ul><li><p>a</p><p>b</p></li></ul>" } }),
      /holds something other than one <p>/
    );
    fails(
      page({ bodies: { theory: "<blockquote>Bare</blockquote>" } }),
      /holds something other than one <p>/
    );
  });

  it("a title that isn't the 2020 Scrum Guide's, or a second h1", () => {
    fails(page({ title: "The 2017 Scrum Guide" }), /The title reads "The 2017 Scrum Guide"/);
    fails(page({ bodies: { theory: "<h1>Again</h1>" } }), /2 h1 headings/);
  });

  it("a page without the site's note before the first heading", () => {
    fails(page({ note: "A redesigned page." }), /The site's note/);
  });

  it("a link outside the licence notice, or one whose text isn't its address", () => {
    fails(
      page({ bodies: { theory: '<p>See <a href="https://example.org">this</a>.</p>' } }),
      /theory's <p> links "this"/
    );
    fails(
      page({
        bodies: {
          history: `<p><em>${GUIDE_ATTRIBUTION.copyright} <a href="${LICENCE_A}">the licence</a>.</em></p>`,
        },
      }),
      /links "the licence"/
    );
  });

  it("a last paragraph that isn't the licence notice", () => {
    fails(page({ bodies: { history: "<p>Just history.</p>" } }), /isn't the licence notice/);
  });
});

describe("the command line", () => {
  it("takes the saved page, --out and --check", () => {
    expect(parseArgs(["saved.html"])).toEqual({
      html: "saved.html",
      out: DEFAULT_OUT,
      check: false,
    });
    expect(parseArgs(["saved.html", "--out", "x/g.ts", "--check"])).toEqual({
      html: "saved.html",
      out: "x/g.ts",
      check: true,
    });
    expect(DEFAULT_OUT).toBe("src/lib/scrum-guide/guide-2020.ts");
  });

  it("refuses no page, two pages, an --out with no path or a flag it doesn't know", () => {
    expect(parseArgs([])).toBeNull();
    expect(parseArgs(["a.html", "b.html"])).toBeNull();
    expect(parseArgs(["a.html", "--out"])).toBeNull();
    expect(parseArgs(["a.html", "--force"])).toBeNull();
  });

  it("loads ids.ts and credit.ts on their own, so neither may import anything", () => {
    for (const file of ["src/lib/scrum-guide/ids.ts", "src/lib/scrum-guide/credit.ts"]) {
      const source = readFileSync(path.join(process.cwd(), file), "utf8");
      expect(source, file).not.toMatch(/^import /m);
    }
  });
});
