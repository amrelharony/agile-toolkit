// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  isComposed,
  isStoryFinished,
  planConflicts,
  runImport,
  type ImportDeps,
} from "@/lib/comics/import-runner";
import { TRY_ACTION_MAX } from "@/lib/comics/try-action";
import {
  MAX_IMPORT_STORIES,
  PANEL_KEYS,
  PDF_STORIES_FILE,
  STORY_KEYS,
  WEEKLY_SCRIPT_FILE,
  cleanDescription,
  findWeeklyScriptFile,
  pickStory,
  planWeeklyImport,
  type ImportStory,
} from "@/lib/comics/import-weekly";
import { MAX_EP } from "@/lib/comics/entry";
import { STORY_LIMITS, type OwnerStory, type StoredPanel } from "@/lib/comics/story-input";

/**
 * A script in the real file's shape, with its private fields named as they are
 * there. The zip isn't in CI. Checked once by hand against all 100 real scripts.
 */
const SECRET = "PRIVATE-NOTE";
const realShapedScript = (n: number) => ({
  pilot_id: `P${n}`,
  working_title: `Story ${n}`,
  status: SECRET,
  lesson: "A lesson.",
  squad_question: "A question?",
  cast_names: ["Amr", "Dinosaur"],
  cast_ids: [SECRET],
  theme_ids: ["T11", "T08"],
  production_number: n,
  episode_id: `AAW-N${String(n).padStart(3, "0")}`,
  art_files: [1, 2, 3, 4].map((p) => `art/N${String(n).padStart(3, "0")}_P0${p}.png`),
  research_refs: [SECRET],
  originality_review: { note: SECRET },
  art_review: SECRET,
  production_notes: [SECRET],
  provenance: SECRET,
  similarity_note: SECRET,
  panels: [1, 2, 3, 4].map((panel) => ({
    panel,
    visual: `Panel ${panel} shows a printer.`,
    dialogue: [{ speaker: "Amr", line: `Line ${panel}` }],
    embedded_text: ["WELCOME"],
    continuity: [SECRET],
    framing: SECRET,
    scene_id: SECRET,
    visual_action: SECRET,
    dialogue_word_count: 3,
    visible_cast_ids: [SECRET],
  })),
});

function folder(names: string[]) {
  return names.map((path) => ({ path }));
}

function weeklyFolder(count = 100) {
  const art: string[] = [];
  for (let n = 1; n <= count; n += 1) {
    for (let p = 1; p <= 4; p += 1) {
      art.push(`Batch/art/N${String(n).padStart(3, "0")}_P0${p}.png`);
    }
  }
  return folder([...art, `Batch/editorial/${WEEKLY_SCRIPT_FILE}`, "Batch/editorial/Pilots.json"]);
}

const scripts = (count = 100) => ({
  title: "x",
  episodes: Array.from({ length: count }, (_, i) => realShapedScript(i + 1)),
});

describe("the field whitelist", () => {
  it("names exactly the agreed fields", () => {
    expect([...STORY_KEYS]).toEqual([
      "working_title",
      "lesson",
      "squad_question",
      "cast_names",
      "theme_ids",
      "production_number",
      "episode_id",
      "art_files",
      "panels",
      "guess",
      "try_action",
      "try_tool",
      "reviewed",
      "auto_corner",
      "strip",
      "share_crop",
    ]);
    expect([...PANEL_KEYS]).toEqual(["panel", "visual", "dialogue", "embedded_text", "alt", "box"]);
  });

  it("keeps nothing private out of the planned stories", () => {
    const plan = planWeeklyImport(scripts(), weeklyFolder());
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const { stories } = plan;
    const sent = JSON.stringify(
      stories.map(({ panels, ...rest }) => ({ ...rest, panels: panels.map((p) => p.text) }))
    );
    expect(sent).not.toContain(SECRET);
    expect(sent).not.toContain("research");
    expect(sent).not.toContain("continuity");
  });

  it("copies what it should", () => {
    expect(pickStory(realShapedScript(7))).toEqual({
      title: "Story 7",
      lesson: "A lesson.",
      squadQuestion: "A question?",
      castNames: ["Amr", "Dinosaur"],
      themes: ["T11", "T08"],
      productionNumber: 7,
      episodeId: "AAW-N007",
      artFiles: ["art/N007_P01.png", "art/N007_P02.png", "art/N007_P03.png", "art/N007_P04.png"],
      panels: [1, 2, 3, 4].map((panel) => ({
        panel,
        visual: `Panel ${panel} shows a printer.`,
        dialogue: [{ speaker: "Amr", line: `Line ${panel}` }],
        embeddedText: ["WELCOME"],
      })),
      draft: null,
      tryAction: null,
      reviewed: false,
      autoCorner: false,
    });
  });

  it.each([null, "x", {}, { working_title: "A", episode_id: "B", production_number: "1" }])(
    "gives up on %j",
    (raw) => {
      expect(pickStory(raw)).toBeNull();
    }
  );
});

describe("the cleaning rule", () => {
  it("drops the sentence naming balloons (AAW-N058)", () => {
    expect(
      cleanDescription(
        "HiPPO RIGHT without glasses reads OLD DECISION NOTE. Wolf asks Then what changed? upperLEFT; HiPPO answers upperRIGHT. Three own-portrait/current-name IDs."
      )
    ).toBe("HiPPO without glasses reads OLD DECISION NOTE. Three own-portrait/current-name IDs.");
  });

  it("drops the camel staging rules (AAW-N062)", () => {
    const out = cleanDescription(
      "Turtle LEFT at low desk reads a laptop showing ACCESS, TRANSPORT, DIETARY and NINE THREADS. Three confirmation folders already lie on desk. Camel CENTRE stands back from desk naturally as a quadruped, does not touch any prop and has no hands. Monkey RIGHT sees the one-line official plan BOOK VENUE. Natural table occlusion of Camel's lower legs is fine; never put Camel on the tabletop."
    );
    expect(out).toBe(
      "Turtle at low desk reads a laptop showing ACCESS, TRANSPORT, DIETARY and NINE THREADS. Three confirmation folders already lie on desk. Monkey sees the one-line official plan BOOK VENUE."
    );
    expect(out).not.toMatch(/quadruped|never|LEFT|RIGHT|CENTRE/);
  });

  it("drops a sentence about what must be readable (AAW-N011)", () => {
    const out = cleanDescription(
      "At an office laptop, Peacock LEFT sends a beautifully decorated email. The large readable subject is YOU WON'T BELIEVE OPTION B. The body says DETAILS ATTACHED and has a small attachment icon."
    );
    expect(out).toBe(
      "At an office laptop, Peacock sends a beautifully decorated email. The body says DETAILS ATTACHED and has a small attachment icon."
    );
  });

  it("strips a joined position word whole (AAW-N055)", () => {
    expect(cleanDescription("Peacock LEFT-CENTRE holds a large loose sheet.")).toBe(
      "Peacock holds a large loose sheet."
    );
  });

  it("leaves ordinary lowercase words alone", () => {
    expect(cleanDescription("Monkey left starts smiling at the right moment.")).toBe(
      "Monkey left starts smiling at the right moment."
    );
    expect(cleanDescription("Mustard stains cover the COPYRIGHT notice.")).toBe(
      "Mustard stains cover the COPYRIGHT notice."
    );
  });

  it.each(["balloon", "must", "exactly", "never", "do not", "readable", "in frame", "quadruped"])(
    "drops a sentence containing %s",
    (word) => {
      expect(cleanDescription(`Amr waits by the door. Keep ${word} here. Duck waves.`)).toBe(
        "Amr waits by the door. Duck waves."
      );
    }
  );

  it("stops at about 220 characters, at a sentence boundary", () => {
    const sentence = "A long sentence about an ordinary office with desks and chairs in it.";
    const out = cleanDescription(Array(8).fill(sentence).join(" "));
    expect(out.length).toBeLessThanOrEqual(220);
    expect(out.endsWith(".")).toBe(true);
  });

  it("keeps one long first sentence, within a limit", () => {
    const out = cleanDescription(`${"word ".repeat(100)}end.`);
    expect(out.length).toBeLessThanOrEqual(320);
    expect(out.length).toBeGreaterThan(220);
  });

  it("is never empty when every sentence is direction", () => {
    const out = cleanDescription("Keep the balloon upperLEFT. Never crop LEFT.");
    expect(out).toBe("Keep the balloon upperLEFT.");
  });
});

describe("planning the weekly batch", () => {
  it("numbers stories 27-126 by production number, and files them as drafts with text", () => {
    const plan = planWeeklyImport(scripts(), weeklyFolder());
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.stories.map((s) => s.ep)).toEqual(Array.from({ length: 100 }, (_, i) => 27 + i));
    const first = plan.stories[0];
    expect(first.sourceId).toBe("AAW-N001");
    expect(first.bookPage).toBeNull();
    expect(first.panels).toHaveLength(4);
    expect(first.panels[0].text.needsReview).toBe(true);
    expect(first.panels[0].text.pathFull).toBe("");
    expect(first.panels[3].file.path).toBe("Batch/art/N001_P04.png");
  });

  it("finds art through art_files: a pilot's file doesn't match its episode name", () => {
    const pilot = {
      ...realShapedScript(1),
      episode_id: "AAW-N900",
      art_files: [1, 2, 3, 4].map((p) => `art/P01_P0${p}.png`),
    };
    const files = weeklyFolder();
    files.push(...folder([1, 2, 3, 4].map((p) => `Batch/art/P01_P0${p}.png`)));
    const plan = planWeeklyImport({ episodes: [pilot, ...scripts().episodes.slice(1)] }, files);
    expect(plan.ok).toBe(true);
    if (plan.ok) expect(plan.stories[0].panels[0].file.path).toBe("Batch/art/P01_P01.png");
  });

  it("takes any number of stories, from one to the limit", () => {
    const five = planWeeklyImport(scripts(5), weeklyFolder(5));
    expect(five.ok && five.stories.map((s) => s.ep)).toEqual([27, 28, 29, 30, 31]);
    const all = planWeeklyImport(scripts(330), weeklyFolder(330));
    expect(all.ok && all.stories.at(-1)?.ep).toBe(356);
    expect(planWeeklyImport({ episodes: [] }, weeklyFolder(1)).ok).toBe(false);
    const tooMany = planWeeklyImport(scripts(MAX_IMPORT_STORIES + 1), weeklyFolder(1));
    expect(tooMany.ok).toBe(false);
    if (!tooMany.ok) expect(tooMany.problems.join(" ")).toContain(`1 to ${MAX_IMPORT_STORIES}`);
  });

  it("refuses a story with no panels, or a number past the last the site allows", () => {
    const empty = scripts(2);
    empty.episodes[1].panels = [];
    empty.episodes[1].art_files = [];
    expect(planWeeklyImport(empty, weeklyFolder(2)).ok).toBe(false);
    const late = scripts(1);
    late.episodes[0].production_number = MAX_EP - 26 + 1;
    expect(planWeeklyImport(late, weeklyFolder(1)).ok).toBe(false);
    // The new editions run well past the old 999 cap: AAW-1600 is episode 1626.
    late.episodes[0].production_number = 1600;
    expect(planWeeklyImport(late, weeklyFolder(1)).ok).toBe(true);
  });

  it("refuses a missing art file, naming it", () => {
    const files = weeklyFolder().filter((f) => !f.path.endsWith("N042_P03.png"));
    const plan = planWeeklyImport(scripts(), files);
    expect(plan.ok).toBe(false);
    if (!plan.ok) expect(plan.problems.join(" ")).toContain("art/N042_P03.png");
  });

  it("refuses a repeated production number", () => {
    const repeated = scripts();
    repeated.episodes[1].production_number = 1;
    expect(planWeeklyImport(repeated, weeklyFolder()).ok).toBe(false);
  });

  it("refuses a file with no episodes", () => {
    expect(planWeeklyImport({}, weeklyFolder()).ok).toBe(false);
  });

  it("prefers the PDF extract's stories file, then the production file", () => {
    const old = { path: `Batch/editorial/${WEEKLY_SCRIPT_FILE}` };
    const extract = { path: `Out/editorial/${PDF_STORIES_FILE}` };
    expect(findWeeklyScriptFile([old, extract])).toBe(extract);
    expect(findWeeklyScriptFile([old])).toBe(old);
    expect(findWeeklyScriptFile([{ path: "Out/stories.json" }])).toBeNull();
  });

  it("finds only the exact script file, ignoring its look-alikes", () => {
    const files = folder([
      "Batch/editorial/Volume_01_Story_Scripts.json",
      "Batch/editorial/Agile_At_Work_First_10_Story_Scripts.json",
      "Batch/editorial/Agile_At_Work_Batch_1_100_Development_Briefs.json",
      `Batch/old/${WEEKLY_SCRIPT_FILE}`,
    ]);
    expect(findWeeklyScriptFile(files)).toBeNull();
    const real = { path: `Batch/editorial/${WEEKLY_SCRIPT_FILE}` };
    expect(findWeeklyScriptFile([...files, real])).toBe(real);
  });
});

function panel(over: Partial<StoredPanel> = {}): StoredPanel {
  return {
    pathFull: "",
    pathSmall: "",
    width: 0,
    height: 0,
    alt: "Shown.",
    dialogue: [],
    signs: [],
    needsReview: true,
    creditCorner: "bottom-right",
    ...over,
  };
}

const withArt = (over: Partial<StoredPanel> = {}) =>
  panel({ pathFull: "f.webp", pathSmall: "s.webp", width: 10, height: 10, ...over });

function serverStory(ep: number, sourceId: string, over: Partial<OwnerStory> = {}): OwnerStory {
  return {
    ep,
    collection: ep <= 26 ? "book" : "weekly",
    sourceId,
    title: "T",
    lesson: "",
    squadQuestion: "",
    castNames: [],
    themes: [],
    panels: [],
    sharePath: null,
    coverPath: null,
    tryAction: null,
    bookPage: null,
    releaseAt: null,
    firstReleasedAt: null,
    updatedAt: "x",
    ...over,
  };
}

function planned(ep: number, sourceId: string, alt = "Shown."): ImportStory<string> {
  return {
    ep,
    sourceId,
    title: `Story ${ep}`,
    lesson: "",
    squadQuestion: "",
    castNames: [],
    themes: [],
    bookPage: null,
    panels: [1, 2].map((n) => ({ file: `${sourceId}-${n}`, text: panel({ alt }) })),
  };
}

function fakeDeps(start: OwnerStory[] = []) {
  const stories = new Map(start.map((s) => [s.ep, s]));
  const deps: ImportDeps<string> = {
    createStory: vi.fn(async (story: ImportStory<string>) => {
      const created = serverStory(story.ep, story.sourceId, {
        panels: story.panels.map((p) => p.text),
      });
      stories.set(story.ep, created);
      return created;
    }),
    savePanels: vi.fn(async (ep: number, panels: StoredPanel[], sharePath: string | null) => {
      const saved = { ...stories.get(ep)!, panels, sharePath };
      stories.set(ep, saved);
      return saved;
    }),
    convertAndUpload: vi.fn(async (file: string) => ({
      pathFull: `${file}.full`,
      pathSmall: `${file}.small`,
      sharePath: `${file}.share`,
      width: 10,
      height: 10,
    })),
    composeAndUpload: vi.fn(async (panels: { file: string }[]) => ({
      sharePath: `${panels[0].file}.composed-share`,
      coverPath: `${panels[0].file}.cover`,
    })),
    saveShare: vi.fn(async (ep: number, art: { sharePath: string; coverPath: string }) => {
      const saved = { ...stories.get(ep)!, ...art };
      stories.set(ep, saved);
      return saved;
    }),
  };
  return { deps, stories };
}

describe("a folder cut from the PDFs, with Claude's drafts", () => {
  const G = {
    question: "What happens next?",
    options: ["She asks the team", "He decides alone", "They wait a week"],
    happened: 0,
  };
  /** What extract-weekly-pdf.py writes for one story, drafts merged. */
  const extracted = (n: number, extra: Record<string, unknown> = {}) => ({
    episode_id: `AAW-N${String(n).padStart(3, "0")}`,
    production_number: n,
    working_title: `Story ${n}`,
    lesson: "A lesson.",
    squad_question: "A question?",
    cast_names: ["HiPPO", "Retrospective Turtle"],
    theme_ids: [],
    art_files: [1, 2, 3, 4].map((p) => `art/N${String(n).padStart(3, "0")}_P0${p}.jpg`),
    panels: [1, 2, 3, 4].map((panel) => ({
      panel,
      visual: "",
      dialogue: [{ speaker: "HiPPO", line: `Line ${panel}` }],
      embedded_text: [],
      alt: `Panel ${panel}: HiPPO and Turtle at a laptop.`,
    })),
    ...extra,
  });
  const extractFolder = (count: number) =>
    folder([
      `Out/editorial/${PDF_STORIES_FILE}`,
      ...Array.from({ length: count }, (_, i) =>
        [1, 2, 3, 4].map((p) => `Out/art/N${String(i + 1).padStart(3, "0")}_P0${p}.jpg`)
      ).flat(),
    ]);

  it("uses the drafted descriptions and lines, still marked for review", () => {
    const plan = planWeeklyImport({ episodes: [extracted(1)] }, extractFolder(1));
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const [first] = plan.stories[0].panels;
    expect(first.text.alt).toBe("Panel 1: HiPPO and Turtle at a laptop.");
    expect(first.text.dialogue).toEqual([{ speaker: "HiPPO", line: "Line 1" }]);
    expect(first.text.needsReview).toBe(true);
    expect(first.file.path).toBe("Out/art/N001_P01.jpg");
  });

  it("carries the guess, the line and the tool as a draft, keeping only what passes", () => {
    const plan = planWeeklyImport(
      {
        episodes: [
          extracted(1, { guess: G, try_action: "Ask one person first.", try_tool: "retro" }),
          extracted(2, { guess: { ...G, happened: 9 }, try_tool: "ai-red-team" }),
          extracted(3),
        ],
      },
      extractFolder(3)
    );
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.stories.map((s) => s.draft)).toEqual([
      { guess: G, tryAction: "Ask one person first.", tryTool: "retro" },
      null,
      null,
    ]);
    // The line waits in the draft with its guess: nothing goes out with the story.
    expect(plan.stories.map((s) => s.tryAction)).toEqual([undefined, undefined, undefined]);
  });

  it("keeps a drafted line for approval even with no guess or tool beside it", () => {
    for (const draft of [
      { try_action: "  Ask one person first. " },
      { guess: null, try_action: "Ask one person first.", try_tool: null },
    ]) {
      const plan = planWeeklyImport({ episodes: [extracted(1, draft)] }, extractFolder(1));
      if (!plan.ok) throw new Error("planned");
      // Only an edition's own line goes live with the story; Claude's waits.
      expect(plan.stories[0].tryAction ?? null).toBeNull();
      expect(plan.stories[0].draft).toEqual({
        guess: null,
        tryAction: "Ask one person first.",
        tryTool: null,
      });
    }
  });

  it("brings no strip geometry and keeps every panel for review", () => {
    const plan = planWeeklyImport({ episodes: [extracted(1, { guess: G })] }, extractFolder(1));
    if (!plan.ok) throw new Error("planned");
    const [story] = plan.stories;
    expect(story.shareCrop).toBeUndefined();
    expect(story.autoCorner).toBeUndefined();
    expect(story.panels.every((p) => p.box === undefined && p.text.needsReview)).toBe(true);
  });

  it("never sends the draft with the story itself", () => {
    const plan = planWeeklyImport({ episodes: [extracted(1, { guess: G })] }, extractFolder(1));
    if (!plan.ok) throw new Error("planned");
    const text = JSON.stringify(plan.stories[0].panels.map((p) => p.text));
    expect(text).not.toContain("What happens next?");
  });
});

type Box = { x: number; y: number; width: number; height: number };

/**
 * Strip geometry exactly as a real part folder from aaw-editions.py has it: a
 * 2 x 2 strip (AAW-976), two panels side by side (AAW-1017) and one panel
 * (AAW-1188). The art isn't in CI.
 */
const LAYOUTS: Record<
  "four" | "two" | "one",
  { strip: { width: number; height: number; ratio: string }; crop: Box; boxes: Box[] }
> = {
  four: {
    strip: { width: 1254, height: 1254, ratio: "1:1" },
    crop: { x: 6, y: 0, width: 1242, height: 652 },
    boxes: [
      { x: 0, y: 0, width: 622, height: 652 },
      { x: 633, y: 0, width: 621, height: 652 },
      { x: 0, y: 661, width: 622, height: 593 },
      { x: 633, y: 661, width: 621, height: 593 },
    ],
  },
  two: {
    strip: { width: 1448, height: 1086, ratio: "4:3" },
    crop: { x: 0, y: 82, width: 1448, height: 760 },
    boxes: [
      { x: 0, y: 0, width: 717, height: 1086 },
      { x: 732, y: 0, width: 716, height: 1086 },
    ],
  },
  one: {
    strip: { width: 1672, height: 941, ratio: "16:9" },
    crop: { x: 0, y: 16, width: 1672, height: 878 },
    boxes: [{ x: 0, y: 0, width: 1672, height: 941 }],
  },
};

const editionId = (n: number) => `AAW-${String(n).padStart(3, "0")}`;

/** One edition as scripts/aaw-editions.py writes it into stories.json. */
function edition(n: number, layout = LAYOUTS.four, extra: Record<string, unknown> = {}) {
  const id = editionId(n);
  return {
    episode_id: id,
    production_number: n,
    working_title: `Edition ${n}`,
    lesson: "Broad mandates collide with privacy rules when teams skip redaction.",
    squad_question: "",
    try_action: "Audit one logging pipeline for credentials this week.",
    cast_names: ["HiPPO", "Dependency Spider"],
    theme_ids: ["T12"],
    art_files: layout.boxes.map((_, i) => `art/${id}-P0${i + 1}.png`),
    reviewed: true,
    auto_corner: true,
    strip: { ...layout.strip },
    share_crop: { ...layout.crop },
    panels: layout.boxes.map((box, i) => ({
      panel: i + 1,
      visual: `HiPPO points at an audit binder in panel ${i + 1}.`,
      dialogue: [{ speaker: "HiPPO", line: `Line ${i + 1}` }],
      embedded_text: [],
      box: { ...box },
    })),
    ...extra,
  };
}

const editionFolder = (editions: ReturnType<typeof edition>[]) =>
  folder([
    `Part-01/editorial/${PDF_STORIES_FILE}`,
    ...editions.flatMap((e) => e.art_files.map((f) => `Part-01/${f}`)),
  ]);

describe("a part folder of the illustrated editions", () => {
  const plan = (...editions: ReturnType<typeof edition>[]) =>
    planWeeklyImport({ source: "aaw-editions", episodes: editions }, editionFolder(editions));

  it("numbers AAW-n as episode 26 + n, with its field note and its own Try line, no draft", () => {
    const result = plan(edition(1), edition(976), edition(1600, LAYOUTS.one));
    if (!result.ok) throw new Error(result.problems.join(" "));
    expect(result.stories.map((s) => s.ep)).toEqual([27, 1002, 1626]);
    const [first] = result.stories;
    expect(first.sourceId).toBe("AAW-001");
    expect(first.lesson).toBe(
      "Broad mandates collide with privacy rules when teams skip redaction."
    );
    expect(first.squadQuestion).toBe("");
    expect(first.tryAction).toBe("Audit one logging pipeline for credentials this week.");
    expect(first.draft).toBeNull();
    expect(first.panels[3].file.path).toBe("Part-01/art/AAW-001-P04.png");
  });

  it("describes a reviewed panel with its staging whole, and reviews one too long to fit", () => {
    const long = `${"HiPPO waves a binder at the team. ".repeat(20)}End.`;
    const staging = "HiPPO points at an audit binder; the RIGHT column must never be read aloud.";
    const story = edition(1, LAYOUTS.two);
    story.panels[0].visual = `  ${staging}\n `;
    story.panels[1].visual = long;
    const result = plan(story);
    if (!result.ok) throw new Error(result.problems.join(" "));
    const [first, second] = result.stories[0].panels.map((p) => p.text);
    // Not cut down by the art-direction cleaner: a checked storyboard describes the picture.
    expect(first.alt).toBe(staging);
    expect(first.needsReview).toBe(false);
    expect(long.length).toBeGreaterThan(STORY_LIMITS.alt);
    expect(second.needsReview).toBe(true);
    expect(second.alt.length).toBeLessThanOrEqual(STORY_LIMITS.alt);
  });

  it("sends a reviewed edition's panels past the review queue, and no others", () => {
    const result = plan(edition(1), edition(2, LAYOUTS.four, { reviewed: false }));
    if (!result.ok) throw new Error(result.problems.join(" "));
    expect(result.stories[0].panels.map((p) => p.text.needsReview)).toEqual([
      false,
      false,
      false,
      false,
    ]);
    expect(result.stories[1].panels.every((p) => p.text.needsReview)).toBe(true);
    // Only a real yes counts.
    const truthy = plan(edition(3, LAYOUTS.one, { reviewed: "true" }));
    expect(truthy.ok && truthy.stories[0].panels[0].text.needsReview).toBe(true);
  });

  it.each(Object.entries(LAYOUTS))(
    "carries a %s-panel strip's share crop, each panel's box and the auto corner",
    (_name, layout) => {
      const result = plan(edition(5, layout));
      if (!result.ok) throw new Error(result.problems.join(" "));
      const [story] = result.stories;
      expect(story.shareCrop).toEqual(layout.crop);
      expect(story.panels.map((p) => p.box)).toEqual(layout.boxes);
      expect(story.autoCorner).toBe(true);
      expect(isComposed(story)).toBe(true);
    }
  );

  it("puts each box with its panel, whatever order the file lists them in", () => {
    const shuffled = edition(5);
    shuffled.panels.reverse();
    const result = plan(shuffled);
    if (!result.ok) throw new Error(result.problems.join(" "));
    expect(result.stories[0].panels.map((p) => p.box)).toEqual(LAYOUTS.four.boxes);
    expect(result.stories[0].panels[0].text.dialogue[0].line).toBe("Line 1");
  });

  it("keeps nothing the importer doesn't read", () => {
    const extra = edition(7, LAYOUTS.four, { field_note_file: SECRET, strip_sha256: SECRET });
    (extra.panels[0].box as Record<string, unknown>).sha256 = SECRET;
    (extra.strip as Record<string, unknown>).note = SECRET;
    const result = plan(extra);
    if (!result.ok) throw new Error(result.problems.join(" "));
    const sent = JSON.stringify(result.stories);
    expect(sent).not.toContain(SECRET);
    expect(sent).not.toContain("1:1");
  });

  const broken: [string, (e: ReturnType<typeof edition>) => void, RegExp][] = [
    [
      "a share crop outside the strip",
      (e) => (e.share_crop.x = 100),
      /AAW-009's share crop runs outside its 1254 x 1254 strip/,
    ],
    [
      "a box outside the strip",
      (e) => (e.panels[3].box.x = 700),
      /AAW-009's panel 4 box runs outside its strip/,
    ],
    [
      "a panel without a box",
      (e) => delete (e.panels[1] as Partial<(typeof e.panels)[number]>).box,
      /AAW-009's panel 2 has no readable box/,
    ],
    [
      "a box with a fraction",
      (e) => (e.panels[0].box.width = 621.5),
      /AAW-009's panel 1 has no readable box/,
    ],
    [
      "a box starting above the strip",
      (e) => (e.panels[2].box.y = -1),
      /AAW-009's panel 3 has no readable box/,
    ],
    [
      "a size written as text",
      (e) => ((e.strip as Record<string, unknown>).width = "1254"),
      /AAW-009 has strip geometry but no readable strip size/,
    ],
    [
      "boxes but no strip",
      (e) => delete (e as Partial<typeof e>).strip,
      /AAW-009 has strip geometry but no readable strip size/,
    ],
    [
      "boxes but no share crop",
      (e) => delete (e as Partial<typeof e>).share_crop,
      /AAW-009 has no readable share crop/,
    ],
    [
      "a share crop that isn't 1200 x 630's shape",
      (e) => (e.share_crop = { x: 0, y: 0, width: 1254, height: 1254 }),
      /AAW-009's share crop isn't the share image's shape/,
    ],
    [
      "a share crop that touches no panel",
      (e) => {
        e.panels = [{ ...e.panels[0], box: { x: 0, y: 0, width: 100, height: 100 } }];
        e.art_files = [e.art_files[0]];
        e.share_crop = { x: 200, y: 200, width: 400, height: 210 };
      },
      /AAW-009's share crop touches none of its panels/,
    ],
  ];

  it.each(broken)("refuses %s, naming the edition", (_label, damage, problem) => {
    const bad = edition(9);
    damage(bad);
    const result = plan(edition(8), bad);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.problems.join(" ")).toMatch(problem);
  });

  it("takes a Try this week line up to the limit, and refuses a longer one up front", () => {
    expect(plan(edition(1, LAYOUTS.one, { try_action: "x".repeat(TRY_ACTION_MAX) })).ok).toBe(true);
    const long = plan(edition(1, LAYOUTS.one, { try_action: "x".repeat(TRY_ACTION_MAX + 1) }));
    expect(long.ok).toBe(false);
    if (!long.ok) {
      expect(long.problems.join(" ")).toContain(
        `AAW-001's Try this week line is ${TRY_ACTION_MAX + 1} characters`
      );
    }
    expect(TRY_ACTION_MAX).toBe(400);
  });

  it("takes a field note up to the lesson's limit, and refuses a longer one up front", () => {
    expect(STORY_LIMITS.lesson).toBe(800);
    expect(plan(edition(1, LAYOUTS.one, { lesson: "x".repeat(800) })).ok).toBe(true);
    const long = plan(edition(1, LAYOUTS.one, { lesson: "x".repeat(801) }));
    expect(!long.ok && long.problems.join(" ")).toContain("AAW-001's lesson is 801 characters");
  });

  it("imports an edition with no Try line, and no draft for it", () => {
    const result = plan(edition(1, LAYOUTS.two, { try_action: undefined }));
    if (!result.ok) throw new Error(result.problems.join(" "));
    expect(result.stories[0].tryAction).toBeUndefined();
    expect(result.stories[0].draft).toBeNull();
  });
});

describe("running an import", () => {
  let convert: ReturnType<typeof fakeDeps>;

  beforeEach(() => {
    convert = fakeDeps();
  });

  it("creates each story, uploads panel by panel and saves after each", async () => {
    const { deps, stories } = convert;
    const result = await runImport({ plan: [planned(27, "AAW-N001")], existing: [], deps });
    expect(result.storiesDone).toBe(1);
    expect(result.panelsDone).toBe(2);
    expect(deps.savePanels).toHaveBeenCalledTimes(2);
    const saved = stories.get(27)!;
    expect(saved.panels.map((p) => p.pathFull)).toEqual(["AAW-N001-1.full", "AAW-N001-2.full"]);
    expect(saved.sharePath).toBe("AAW-N001-1.share");
    expect(isStoryFinished(saved)).toBe(true);
    // An older folder's story: its share image is panel 1's crop, and there's no cover.
    expect(deps.composeAndUpload).not.toHaveBeenCalled();
    expect(deps.saveShare).not.toHaveBeenCalled();
    expect(vi.mocked(deps.convertAndUpload).mock.calls.map((c) => c[4])).toEqual([false, false]);
  });

  it("asks for a share image on the first panel only", async () => {
    const { deps } = convert;
    await runImport({ plan: [planned(27, "AAW-N001")], existing: [], deps });
    expect(vi.mocked(deps.convertAndUpload).mock.calls.map((c) => c[2])).toEqual([true, false]);
  });

  it("gives the share image the story's own credit corner, or else the first panel's", async () => {
    const { deps } = convert;
    const own = { ...planned(27, "AAW-N001"), shareCorner: "bottom-left" as const };
    own.panels[0].text = { ...own.panels[0].text, creditCorner: "top-left" };
    await runImport({ plan: [own, planned(28, "AAW-N002")], existing: [], deps });
    const calls = vi.mocked(deps.convertAndUpload).mock.calls;
    expect(calls[0][1].creditCorner).toBe("top-left");
    expect(calls[0][3]).toBe("bottom-left");
    // No corner of its own: the share image follows the panel, as before.
    expect(calls[2][3]).toBe(planned(28, "AAW-N002").panels[0].text.creditCorner);
  });

  it("skips a finished story, found by source id", async () => {
    const finished = serverStory(27, "AAW-N001", {
      panels: [withArt(), withArt()],
      sharePath: "share.jpg",
    });
    const { deps } = fakeDeps([finished]);
    const result = await runImport({
      plan: [planned(27, "AAW-N001")],
      existing: [finished],
      deps,
    });
    expect(result.skipped).toBe(1);
    expect(result.storiesDone).toBe(1);
    expect(deps.createStory).not.toHaveBeenCalled();
    expect(deps.convertAndUpload).not.toHaveBeenCalled();
    expect(deps.savePanels).not.toHaveBeenCalled();
  });

  it("finds a story that moved to another number since the last run", async () => {
    const moved = serverStory(40, "AAW-N001", {
      panels: [withArt(), panel()],
      sharePath: "share.jpg",
    });
    const { deps, stories } = fakeDeps([moved]);
    await runImport({ plan: [planned(27, "AAW-N001")], existing: [moved], deps });
    expect(deps.createStory).not.toHaveBeenCalled();
    expect(stories.get(40)!.panels[1].pathFull).toBe("AAW-N001-2.full");
  });

  it("resumes partway through a story without redoing its panels or text", async () => {
    const partial = serverStory(27, "AAW-N001", {
      panels: [withArt({ alt: "Edited by the owner" }), panel({ alt: "Also edited" })],
      sharePath: "share.jpg",
    });
    const { deps, stories } = fakeDeps([partial]);
    await runImport({ plan: [planned(27, "AAW-N001")], existing: [partial], deps });
    expect(deps.convertAndUpload).toHaveBeenCalledTimes(1);
    expect(deps.convertAndUpload).toHaveBeenCalledWith(
      "AAW-N001-2",
      expect.anything(),
      false,
      expect.anything(),
      false
    );
    const saved = stories.get(27)!;
    expect(saved.panels[0].alt).toBe("Edited by the owner");
    expect(saved.panels[1].alt).toBe("Also edited");
    expect(saved.sharePath).toBe("share.jpg");
  });

  it("redoes a first panel missing its share image", async () => {
    const partial = serverStory(27, "AAW-N001", {
      panels: [withArt(), withArt()],
      sharePath: null,
    });
    const { deps, stories } = fakeDeps([partial]);
    await runImport({ plan: [planned(27, "AAW-N001")], existing: [partial], deps });
    expect(deps.convertAndUpload).toHaveBeenCalledTimes(1);
    expect(stories.get(27)!.sharePath).toBe("AAW-N001-1.share");
  });

  it("carries on after a failure, and a second run finishes the job", async () => {
    const { deps, stories } = convert;
    vi.mocked(deps.convertAndUpload).mockRejectedValueOnce(new Error("offline"));
    const plan = [planned(27, "AAW-N001"), planned(28, "AAW-N002")];
    const first = await runImport({ plan, existing: [], deps });
    expect(first.failures).toEqual([{ ep: 27, title: "Story 27", message: "offline" }]);
    expect(first.storiesDone).toBe(1);

    const second = await runImport({ plan, existing: Array.from(stories.values()), deps });
    expect(second.failures).toEqual([]);
    expect(second.skipped).toBe(1);
    expect(isStoryFinished(stories.get(27)!)).toBe(true);
  });

  it("stops between panels when asked, leaving what's done saved", async () => {
    const { deps } = convert;
    let calls = 0;
    const result = await runImport({
      plan: [planned(27, "AAW-N001"), planned(28, "AAW-N002")],
      existing: [],
      deps,
      shouldStop: () => {
        calls += 1;
        return calls > 2; // Story check, first panel, then stop before the second.
      },
    });
    expect(result.panelsDone).toBe(1);
    expect(deps.createStory).toHaveBeenCalledTimes(1);
  });

  it("leaves a story's draft before any of its art, and only once its art has started", async () => {
    const order: string[] = [];
    const { deps } = convert;
    deps.saveDraft = vi.fn(async (ep: number) => {
      order.push(`draft ${ep}`);
    });
    vi.mocked(deps.convertAndUpload).mockImplementation(async (file) => {
      order.push(`art ${String(file)}`);
      return { pathFull: "f", pathSmall: "s", sharePath: "sh", width: 10, height: 10 };
    });
    const draft = { guess: null, tryAction: "Ask first.", tryTool: null };
    await runImport({ plan: [{ ...planned(27, "AAW-N001"), draft }], existing: [], deps });
    expect(order[0]).toBe("draft 27");
    expect(order.filter((o) => o.startsWith("art"))).toHaveLength(2);
    expect(deps.saveDraft).toHaveBeenCalledWith(27, draft);
  });

  it("uploads none of a story's art when its draft didn't save, and tries again next run", async () => {
    const { deps, stories } = convert;
    deps.saveDraft = vi.fn().mockRejectedValueOnce(new Error("guess_unavailable"));
    const draft = { guess: null, tryAction: "Ask first.", tryTool: null };
    const plan = [{ ...planned(27, "AAW-N001"), draft }];
    const first = await runImport({ plan, existing: [], deps });
    expect(first.failures).toHaveLength(1);
    expect(deps.convertAndUpload).not.toHaveBeenCalled();
    const second = await runImport({ plan, existing: Array.from(stories.values()), deps });
    expect(second.failures).toEqual([]);
    expect(deps.saveDraft).toHaveBeenCalledTimes(2);
  });

  it("doesn't leave the draft again on a story whose art has started", async () => {
    const partial = serverStory(27, "AAW-N001", {
      panels: [withArt(), panel()],
      sharePath: "share.jpg",
    });
    const { deps } = fakeDeps([partial]);
    deps.saveDraft = vi.fn(async () => {});
    const draft = { guess: null, tryAction: "Ask first.", tryTool: null };
    await runImport({ plan: [{ ...planned(27, "AAW-N001"), draft }], existing: [partial], deps });
    expect(deps.saveDraft).not.toHaveBeenCalled();
  });

  it("spots a number already held by another story, but not its own", () => {
    const existing = [serverStory(27, "OTHER"), serverStory(28, "AAW-N002")];
    expect(
      planConflicts(
        [planned(27, "AAW-N001"), planned(28, "AAW-N002"), planned(29, "AAW-N003")],
        existing
      )
    ).toEqual([27]);
  });

  it("needs only numbers and source ids, as the portal's summaries give them", () => {
    // AAW-N002 has moved to 35 in a reorder: its own number in the plan is free.
    const summaries = [
      { ep: 27, sourceId: "OTHER" },
      { ep: 35, sourceId: "AAW-N002" },
    ];
    expect(planConflicts([planned(27, "AAW-N001"), planned(28, "AAW-N002")], summaries)).toEqual([
      27,
    ]);
  });
});

/** An edition as planWeeklyImport plans it: a 2 x 2 strip, reviewed, with its own line. */
function plannedEdition(ep: number, sourceId: string): ImportStory<string> {
  return {
    ...planned(ep, sourceId),
    panels: LAYOUTS.four.boxes.map((box, i) => ({
      file: `${sourceId}-${i + 1}`,
      text: panel({ needsReview: false }),
      box,
    })),
    tryAction: "Audit one pipeline.",
    autoCorner: true,
    shareCrop: LAYOUTS.four.crop,
    draft: null,
  };
}

describe("running an edition import", () => {
  /** A story with every panel's art, as an earlier run left it. */
  const allArt = (over: Partial<OwnerStory> = {}) =>
    serverStory(27, "AAW-001", {
      panels: [1, 2, 3, 4].map((n) => withArt({ pathFull: `p${n}.full`, needsReview: false })),
      ...over,
    });

  it("makes each panel once, then the share image and cover from the top row", async () => {
    const { deps, stories } = fakeDeps();
    const result = await runImport({ plan: [plannedEdition(27, "AAW-001")], existing: [], deps });
    expect(result.failures).toEqual([]);
    expect(result.storiesDone).toBe(1);
    expect(result.panelsDone).toBe(4);

    const calls = vi.mocked(deps.convertAndUpload).mock.calls;
    expect(calls.map((c) => c[0])).toEqual(["AAW-001-1", "AAW-001-2", "AAW-001-3", "AAW-001-4"]);
    // No panel makes a share image, and every credit finds its own corner.
    expect(calls.map((c) => c[2])).toEqual([false, false, false, false]);
    expect(calls.map((c) => c[4])).toEqual([true, true, true, true]);
    expect(vi.mocked(deps.savePanels).mock.calls.map((c) => c[2])).toEqual([
      null,
      null,
      null,
      null,
    ]);

    // The crop lies in the top row: panels 3 and 4 aren't decoded for it.
    expect(deps.composeAndUpload).toHaveBeenCalledTimes(1);
    expect(deps.composeAndUpload).toHaveBeenCalledWith(
      [
        { file: "AAW-001-1", box: LAYOUTS.four.boxes[0] },
        { file: "AAW-001-2", box: LAYOUTS.four.boxes[1] },
      ],
      LAYOUTS.four.crop,
      "bottom-right",
      true
    );
    expect(deps.saveShare).toHaveBeenCalledWith(27, {
      sharePath: "AAW-001-1.composed-share",
      coverPath: "AAW-001-1.cover",
    });
    const saved = stories.get(27)!;
    expect(saved.sharePath).toBe("AAW-001-1.composed-share");
    expect(saved.coverPath).toBe("AAW-001-1.cover");
    expect(isStoryFinished(saved, true)).toBe(true);
  });

  it("leaves a story whose panels were changed in the portal to the owner", async () => {
    const { deps } = fakeDeps();
    // Panel 2 deleted in the portal after the share step failed.
    const story = allArt();
    story.panels = [story.panels[0], story.panels[2], story.panels[3]];
    const result = await runImport({
      plan: [plannedEdition(27, "AAW-001")],
      existing: [story],
      deps,
    });
    expect(result.failures).toEqual([
      expect.objectContaining({ ep: 27, message: expect.stringMatching(/changed in the portal/) }),
    ]);
    expect(deps.convertAndUpload).not.toHaveBeenCalled();
    expect(deps.composeAndUpload).not.toHaveBeenCalled();
    expect(deps.savePanels).not.toHaveBeenCalled();
  });

  it("creates the story with its own Try line, and leaves no draft", async () => {
    const { deps } = fakeDeps();
    deps.saveDraft = vi.fn(async () => {});
    await runImport({ plan: [plannedEdition(27, "AAW-001")], existing: [], deps });
    expect(vi.mocked(deps.createStory).mock.calls[0][0].tryAction).toBe("Audit one pipeline.");
    expect(deps.saveDraft).not.toHaveBeenCalled();
  });

  it("saves the corner each panel's credit was drawn in", async () => {
    const { deps, stories } = fakeDeps();
    vi.mocked(deps.convertAndUpload).mockImplementation(async (file) => ({
      pathFull: `${file}.full`,
      pathSmall: `${file}.full`,
      sharePath: null,
      width: 620,
      height: 620,
      creditCorner: file === "AAW-001-2" ? "top-left" : "bottom-left",
    }));
    await runImport({ plan: [plannedEdition(27, "AAW-001")], existing: [], deps });
    expect(stories.get(27)!.panels.map((p) => p.creditCorner)).toEqual([
      "bottom-left",
      "top-left",
      "bottom-left",
      "bottom-left",
    ]);
  });

  it("picks up after a stop between panels, redoing nothing", async () => {
    const { deps, stories } = fakeDeps();
    const plan = [plannedEdition(27, "AAW-001")];
    let calls = 0;
    // The story check, panels 1 and 2, then stop before panel 3.
    const first = await runImport({ plan, existing: [], deps, shouldStop: () => ++calls > 3 });
    expect(first.panelsDone).toBe(2);
    expect(first.storiesDone).toBe(0);
    expect(deps.composeAndUpload).not.toHaveBeenCalled();
    expect(isStoryFinished(stories.get(27)!, true)).toBe(false);

    const second = await runImport({ plan, existing: Array.from(stories.values()), deps });
    expect(second.panelsDone).toBe(2);
    expect(deps.createStory).toHaveBeenCalledTimes(1);
    expect(vi.mocked(deps.convertAndUpload).mock.calls.map((c) => c[0])).toEqual([
      "AAW-001-1",
      "AAW-001-2",
      "AAW-001-3",
      "AAW-001-4",
    ]);
    expect(deps.composeAndUpload).toHaveBeenCalledTimes(1);
    expect(isStoryFinished(stories.get(27)!, true)).toBe(true);
  });

  it("picks up after a stop between the last panel and the share image", async () => {
    const { deps, stories } = fakeDeps();
    const plan = [plannedEdition(27, "AAW-001")];
    let calls = 0;
    // The story check, four panels, then stop before the share image.
    const first = await runImport({ plan, existing: [], deps, shouldStop: () => ++calls > 5 });
    expect(first.panelsDone).toBe(4);
    expect(first.storiesDone).toBe(0);
    expect(deps.composeAndUpload).not.toHaveBeenCalled();
    const stopped = stories.get(27)!;
    expect(stopped.panels.every((p) => p.pathFull)).toBe(true);
    expect(isStoryFinished(stopped, true)).toBe(false);

    const second = await runImport({ plan, existing: [stopped], deps });
    expect(second.skipped).toBe(0);
    expect(second.storiesDone).toBe(1);
    expect(second.panelsDone).toBe(0);
    expect(deps.convertAndUpload).toHaveBeenCalledTimes(4);
    expect(deps.composeAndUpload).toHaveBeenCalledTimes(1);
    expect(isStoryFinished(stories.get(27)!, true)).toBe(true);
  });

  it("tries the share image again next run when it fails, without redoing panels", async () => {
    const { deps, stories } = fakeDeps();
    vi.mocked(deps.composeAndUpload).mockRejectedValueOnce(new Error("offline"));
    const plan = [plannedEdition(27, "AAW-001")];
    const first = await runImport({ plan, existing: [], deps });
    expect(first.failures).toEqual([{ ep: 27, title: "Story 27", message: "offline" }]);
    expect(deps.saveShare).not.toHaveBeenCalled();

    const second = await runImport({ plan, existing: Array.from(stories.values()), deps });
    expect(second.failures).toEqual([]);
    expect(deps.convertAndUpload).toHaveBeenCalledTimes(4);
    expect(deps.composeAndUpload).toHaveBeenCalledTimes(2);
    expect(isStoryFinished(stories.get(27)!, true)).toBe(true);
  });

  it("isn't finished with a share image and no cover, and makes both again", async () => {
    const partial = allArt({ sharePath: "old-share.jpg" });
    expect(isStoryFinished(partial)).toBe(true);
    expect(isStoryFinished(partial, true)).toBe(false);
    const { deps, stories } = fakeDeps([partial]);
    await runImport({ plan: [plannedEdition(27, "AAW-001")], existing: [partial], deps });
    expect(deps.convertAndUpload).not.toHaveBeenCalled();
    expect(deps.composeAndUpload).toHaveBeenCalledTimes(1);
    expect(stories.get(27)!.coverPath).toBe("AAW-001-1.cover");
  });

  it("doesn't redo a panel 1 that has art just because there's no share image yet", async () => {
    const partial = allArt({ sharePath: null });
    const { deps } = fakeDeps([partial]);
    await runImport({ plan: [plannedEdition(27, "AAW-001")], existing: [partial], deps });
    expect(deps.convertAndUpload).not.toHaveBeenCalled();
    expect(deps.composeAndUpload).toHaveBeenCalledTimes(1);
  });

  it("leaves a finished edition alone, cover and all", async () => {
    const done = allArt({ sharePath: "s.jpg", coverPath: "c.webp" });
    const { deps } = fakeDeps([done]);
    const result = await runImport({
      plan: [plannedEdition(27, "AAW-001")],
      existing: [done],
      deps,
    });
    expect(result.skipped).toBe(1);
    expect(deps.convertAndUpload).not.toHaveBeenCalled();
    expect(deps.composeAndUpload).not.toHaveBeenCalled();
    expect(deps.saveShare).not.toHaveBeenCalled();
  });

  it("composes from every panel a two-panel or one-panel crop touches", async () => {
    const { deps } = fakeDeps();
    const two: ImportStory<string> = {
      ...plannedEdition(27, "AAW-001"),
      panels: LAYOUTS.two.boxes.map((box, i) => ({ file: `two-${i + 1}`, text: panel(), box })),
      shareCrop: LAYOUTS.two.crop,
    };
    const one: ImportStory<string> = {
      ...plannedEdition(28, "AAW-002"),
      panels: [{ file: "one-1", text: panel(), box: LAYOUTS.one.boxes[0] }],
      shareCrop: LAYOUTS.one.crop,
    };
    await runImport({ plan: [two, one], existing: [], deps });
    const composed = vi.mocked(deps.composeAndUpload).mock.calls;
    expect(composed[0][0].map((p) => p.file)).toEqual(["two-1", "two-2"]);
    expect(composed[1][0].map((p) => p.file)).toEqual(["one-1"]);
  });
});
