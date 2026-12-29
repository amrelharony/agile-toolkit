/**
 * The book's intro at /comics: what it shows with this week's story and
 * without, the timing its CSS keeps, and where the gallery page puts it.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { StoryCover, StorySummary } from "@/lib/comics/types";

const h = vi.hoisted(() => ({
  summaries: [] as StorySummary[],
  listCalls: 0,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/comics/store", () => ({
  listReleasedWeekly: async () => {
    h.listCalls += 1;
    return h.summaries;
  },
  listStoryTotals: async () => new Map(),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ title, children }: { title: string; children: ReactNode }) => (
    <div data-testid="tool-page-wrapper">
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));

import ComicsPage from "@/app/(tools)/comics/page";
import { BookIntro } from "@/app/(tools)/comics/components/intro/book-intro";
import styles from "@/app/(tools)/comics/components/intro/book-intro.module.css";
import { FIGURE_BOTTOM, FIGURE_TOP, SHEET } from "@/components/agent/mascot/engine/sprite-poses";
import { MASCOT_WAVE_URL } from "@/components/agent/mascot/mascot-asset";
import { COVER_INTRO_URL } from "@/lib/book/art";
import { panelImageUrl } from "@/lib/comics/images";
import { INTRO_ATTR, INTRO_RUN_ATTR, INTRO_SECONDS, OVERLAY_ATTR } from "@/lib/comics/intro";
import { endsAt, sceneAnimations } from "./intro-css";

const SCENE = "src/app/(tools)/comics/components/intro/book-intro";
const CSS_FILE = `${SCENE}.module.css`;

const COVER: StoryCover = { pathSmall: "stories/30/one-768.webp", width: 1536, height: 1024 };
const TITLE = "The Unread Handover";

/** Every string the scene may letter, Skip included (the shared part's). */
const ALLOWED = [
  "Skip intro",
  "Agile at Work",
  "Workplace comics by Amr Elharony",
  "This week's story",
];

const summary = (ep: number, title: string, cover: StoryCover | null = COVER): StorySummary => ({
  ep,
  title,
  lesson: `Lesson of ${title}`,
  castNames: ["Amr"],
  themes: ["T01"],
  sourceId: null,
  cover,
  releaseAt: "2026-10-26T07:00:00.000Z",
  updatedAt: "2026-10-26T07:00:00.000Z",
});

function overlay(): HTMLElement {
  return screen.getByRole("dialog", { name: "Agile at Work intro" });
}

/** The overlay's words once every allowed string is taken out. */
function leftoverText(el: HTMLElement, extra: readonly string[] = []): string {
  let text = el.textContent ?? "";
  for (const allowed of [...extra, ...ALLOWED].sort((a, b) => b.length - a.length)) {
    text = text.split(allowed).join(" ");
  }
  return text;
}

function srcs(el: HTMLElement): (string | null)[] {
  return Array.from(el.querySelectorAll("img")).map((img) => img.getAttribute("src"));
}

/** The file behind every inline background image in `el`: only Amr's wave should be one. */
function backgrounds(el: HTMLElement): string[] {
  return Array.from(el.querySelectorAll<HTMLElement>("*"))
    .map((node) => node.style.backgroundImage)
    .filter(Boolean)
    .map((image) => image.replace(/^url\(["']?|["']?\)$/g, ""));
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://ref.supabase.co");
  h.summaries = [];
  h.listCalls = 0;
  window.history.replaceState(null, "", "/comics");
});

afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute(INTRO_ATTR);
  document.documentElement.removeAttribute(INTRO_RUN_ATTR);
  vi.unstubAllEnvs();
});

describe("the book intro", () => {
  it("is the book's named dialog with Skip", () => {
    render(<BookIntro latest={null} />);
    const dialog = overlay();
    expect(dialog).toHaveAttribute(OVERLAY_ATTR, "book");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(within(dialog).getByRole("button", { name: "Skip intro" })).toBeTruthy();
    // The dialog carries the exit, whose end is what ends the intro.
    expect(dialog).toHaveClass(styles.overlay);
  });

  it("letters the cover under its art, and opens onto this week's story and its panel", () => {
    render(<BookIntro latest={{ title: TITLE, cover: COVER }} />);
    const dialog = overlay();
    expect(within(dialog).getByText("This week's story")).toBeTruthy();
    expect(within(dialog).getByText(TITLE)).toBeTruthy();
    expect(dialog.textContent).toContain("Agile at Work");
    expect(dialog.textContent).toContain("Workplace comics by Amr Elharony");
    expect(leftoverText(dialog, [TITLE]).trim()).toBe("");
  });

  it("shows only the story's panel, the book's cover and Amr's wave", () => {
    render(<BookIntro latest={{ title: TITLE, cover: COVER }} />);
    const dialog = overlay();
    const images = Array.from(dialog.querySelectorAll("img")).map((img) => img.getAttribute("src"));
    expect(images).toEqual([panelImageUrl(COVER.pathSmall), COVER_INTRO_URL]);
    expect(dialog.querySelector("svg")).toBeNull();
    expect(backgrounds(dialog)).toEqual([MASCOT_WAVE_URL]);
    expect(dialog.querySelector("[data-amr-pose]")).toHaveAttribute("data-amr-pose", "waving");
  });

  it("letters the title alone while the story has no art", () => {
    render(<BookIntro latest={{ title: TITLE, cover: null }} />);
    const dialog = overlay();
    expect(srcs(dialog)).toEqual([COVER_INTRO_URL]);
    expect(dialog.querySelector("svg")).toBeNull();
    expect(within(dialog).getByText("This week's story")).toBeTruthy();
    expect(within(dialog).getByText(TITLE)).toBeTruthy();
    expect(backgrounds(dialog)).toEqual([MASCOT_WAVE_URL]);
    expect(leftoverText(dialog, [TITLE]).trim()).toBe("");
  });

  it("opens onto nothing but Amr before any story is out", () => {
    render(<BookIntro latest={null} />);
    const dialog = overlay();
    expect(srcs(dialog)).toEqual([COVER_INTRO_URL]);
    expect(dialog.querySelector("svg")).toBeNull();
    expect(within(dialog).queryByText("This week's story")).toBeNull();
    expect(backgrounds(dialog)).toEqual([MASCOT_WAVE_URL]);
    expect(dialog.querySelector("[data-amr-pose]")).toHaveAttribute("data-amr-pose", "waving");
    expect(leftoverText(dialog).trim()).toBe("");
  });

  it("fronts the book with its cover's art, lazily, over the lettered cover", () => {
    render(<BookIntro latest={null} />);
    const art = Array.from(overlay().querySelectorAll("img")).find(
      (img) => img.getAttribute("src") === COVER_INTRO_URL
    )!;
    // The lettering says what the cover says, so the art adds no words.
    expect(art).toHaveAttribute("alt", "");
    // Fetched only when the intro shows: the head script preloads it then.
    expect(art).toHaveAttribute("loading", "lazy");
    expect(art).toHaveClass(styles.art);
    const front = art.parentElement!;
    expect(front.textContent).toContain("Agile at Work");
    expect(front.lastElementChild).toBe(art);
  });

  it("letters in paragraphs, never headings, since the page has its own h1", () => {
    render(<BookIntro latest={{ title: TITLE, cover: COVER }} />);
    expect(within(overlay()).queryAllByRole("heading")).toEqual([]);
  });

  it("moves Amr only through wrappers: his own element keeps just his frames", () => {
    render(<BookIntro latest={null} />);
    const amr = overlay().querySelector("[data-amr-pose]")!;
    expect(amr.getAttribute("class")).toBe("intro-amr");
    expect(amr.parentElement!.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it("renders the same markup every time, with no hooks and no client boundary", () => {
    const source = readFileSync(path.join(process.cwd(), `${SCENE}.tsx`), "utf8");
    expect(source).not.toMatch(/^\s*["']use client["']/m);
    expect(source).not.toMatch(/\buse[A-Z]\w*\(/);
    expect(source).not.toMatch(/Math\.random|Date\.now|new Date/);
  });
});

describe("the book intro's timing", () => {
  const animations = sceneAnimations(CSS_FILE);
  const css = readFileSync(path.join(process.cwd(), CSS_FILE), "utf8").replace(
    /\/\*[\s\S]*?\*\//g,
    ""
  );

  /** Each @keyframes block's steps, as property → value. */
  function keyframes(): Map<string, Record<string, string>[]> {
    const found = new Map<string, Record<string, string>[]>();
    for (const head of Array.from(css.matchAll(/@keyframes\s+([\w-]+)\s*\{/g))) {
      let depth = 1;
      let i = head.index! + head[0].length;
      const start = i;
      while (depth > 0) {
        if (css[i] === "{") depth += 1;
        if (css[i] === "}") depth -= 1;
        i += 1;
      }
      const steps = Array.from(css.slice(start, i - 1).matchAll(/[^{}]+\{([^{}]*)\}/g)).map(
        (step) =>
          Object.fromEntries(
            Array.from(step[1].matchAll(/([a-z-]+)\s*:\s*([^;]+)/g)).map((d) => [d[1], d[2].trim()])
          )
      );
      found.set(head[1], steps);
    }
    return found;
  }

  it("gives the overlay one animation, its exit, ending with the intro", () => {
    const own = animations.filter((a) => a.selector === ".overlay");
    expect(own).toHaveLength(1);
    expect(endsAt(own[0])).toBeCloseTo(INTRO_SECONDS.book, 9);
  });

  it("leaves the overlay invisible when the exit is over", () => {
    const [exit] = animations.filter((a) => a.selector === ".overlay");
    const steps = keyframes().get(exit.name)!;
    expect(steps.at(-1)).toMatchObject({ opacity: "0", visibility: "hidden" });
  });

  it("ends everything by then, and loops nothing", () => {
    expect(animations.length).toBeGreaterThan(1);
    for (const animation of animations) {
      expect(animation.iterations, animation.name).toBe(1);
      expect(endsAt(animation), animation.name).toBeLessThanOrEqual(INTRO_SECONDS.book + 1e-9);
    }
  });

  /** Every animation in the module, one shorthand each, as written. */
  const shorthands = Array.from(css.matchAll(/(?:^|[;{])\s*animation\s*:\s*([^;]+);/g)).flatMap(
    (decl) => decl[1].split(/,(?![^(]*\))/).map((one) => one.trim())
  );

  it("fills every animation both ways, so each holds its first and last frames", () => {
    expect(shorthands).toHaveLength(animations.length);
    for (const one of shorthands) expect(one).toMatch(/\bboth$/);
  });

  it("writes every time as a literal, which is what the timing checks can read", () => {
    // sceneAnimations skips a function token, so var(--d) or calc() as a delay
    // would read as no delay at all. Only a timing curve may take parentheses.
    for (const one of shorthands) {
      expect(one.replace(/(?:cubic-bezier|steps)\([^)]*\)/g, ""), one).not.toMatch(/\(/);
    }
  });

  it("styles plain classes only, so no rule can reach into Amr's own element", () => {
    const rules = css.replace(/@keyframes\s+[\w-]+\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
    const selectors = Array.from(rules.matchAll(/([^{}]+)\{[^{}]*\}/g)).map((rule) =>
      rule[1].trim()
    );
    expect(selectors.length).toBeGreaterThan(1);
    for (const selector of selectors) expect(selector).toMatch(/^\.[A-Za-z][\w-]*$/);
  });

  it("colours with the theme's tokens only", () => {
    expect(css).not.toMatch(
      /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\(/i
    );
  });

  it("animates only transform, opacity, clip-path and visibility", () => {
    const allowed = new Set([
      "transform",
      "opacity",
      "clip-path",
      "visibility",
      "animation-timing-function",
    ]);
    const all = keyframes();
    for (const animation of animations) expect(all.has(animation.name), animation.name).toBe(true);
    for (const [name, steps] of Array.from(all)) {
      for (const step of steps) {
        for (const property of Object.keys(step))
          expect(allowed.has(property), `${name}: ${property}`).toBe(true);
      }
    }
  });

  it("lets a short landscape page's wider window outrank the base one", () => {
    // Same specificity, so the later rule wins: the override has to follow.
    const base = css.search(/\n\.window \{[^}]*aspect-ratio: 1200 \/ 630;/);
    const landscape = css.search(
      /@media \(orientation: landscape\) and \(max-height: 540px\) \{\s*\.window \{\s*aspect-ratio: 2 \/ 1;/
    );
    expect(base).toBeGreaterThan(-1);
    expect(landscape).toBeGreaterThan(base);
  });

  /** The rules for one class inside every upright-phone block, in source order. */
  const PHONE = "@media (orientation: portrait) and (max-width: 640px) {";
  const onPhone = (selector: string) =>
    css
      .split(PHONE)
      .slice(1)
      .flatMap((rest) => {
        let depth = 1;
        let end = 0;
        while (depth > 0) {
          if (rest[end] === "{") depth += 1;
          if (rest[end] === "}") depth -= 1;
          end += 1;
        }
        const block = rest.slice(0, end - 1);
        return Array.from(block.matchAll(/([^{}]+)\{([^{}]*)\}/g))
          .filter((rule) => rule[1].trim() === selector)
          .map((rule) => rule[2]);
      });
  const number = (rule: string, pattern: RegExp) => Number(rule.match(pattern)![1]);

  it("moves the open book by --shift and --rise, the upright phone's after the base ones", () => {
    expect(keyframes().get("book-glide")!.at(-1)!.transform).toBe(
      "translate(var(--shift), var(--rise))"
    );
    // A media query adds no specificity, so the phone's rules must come later.
    const phone = css.indexOf(PHONE);
    expect(css.indexOf("--book-w: min(72vw, 52vh);")).toBeGreaterThan(-1);
    expect(css.indexOf("--book-w: min(72vw, 52vh);")).toBeLessThan(phone);
    expect(css.indexOf("--book-w: min(72vw, 52dvh);")).toBeGreaterThan(-1);
    expect(css.indexOf("--book-w: min(72vw, 52dvh);")).toBeLessThan(phone);
    const base = css.search(/\n\.amrAtFold \{/);
    expect(base).toBeGreaterThan(-1);
    expect(css.search(/\n {2}\.amrAtFold \{/)).toBeGreaterThan(base);
  });

  it("fills an upright phone's width with the book, and keeps it in the middle", () => {
    const [scene, sceneDvh] = onPhone(".scene");
    const width = number(scene, /--book-w: min\((\d+)vw, \d+vh, /);
    expect(width).toBeGreaterThanOrEqual(80);
    expect(sceneDvh).toContain(scene.match(/--book-w: min\(\d+vw, \d+/)![0]);
    // It may drift by what the leaves add, but never to one side of the screen.
    const shift = number(scene, /--shift: calc\(var\(--book-w\) \* (-?[\d.]+)\)/);
    expect(Math.abs(shift)).toBeLessThan(0.05);
    // The leaves, 3.2% of the book, stay on the screen with it.
    expect(50 + width * (0.5 + 0.032 + shift)).toBeLessThan(100);
  });

  it("leaves room on a short phone for Skip above the lifted book and Amr below it", () => {
    const [scene] = onPhone(".scene");
    const [amr] = onPhone(".amrAtFold");
    const rise = number(scene, /--rise: calc\(var\(--book-w\) \* (-[\d.]+)\)/);
    const below = number(amr, /bottom: calc\(var\(--book-w\) \* (-[\d.]+)/);
    const vw = number(scene, /min\((\d+)vw/);
    const vh = number(scene, /, (\d+)vh, /);
    // Skip is 1rem down and 2.75rem tall, whatever the reader's text size.
    expect(scene).toMatch(/--below-skip: calc\(max\(1rem, [^;]+\) \+ 2\.75rem\);/);
    const lift = number(scene, /calc\(\(50vh - var\(--below-skip\)\) \/ ([\d.]+)\)/);
    expect(lift).toBeCloseTo(0.5 - rise);
    for (const [w, h, rem] of [
      [320, 454, 16],
      [320, 568, 16],
      [360, 560, 16],
      [375, 553, 16],
      [375, 553, 24],
      [390, 664, 32],
    ]) {
      const skip = 3.75 * rem;
      const book = Math.min((w * vw) / 100, (h * vh) / 100, (h / 2 - skip) / lift);
      const size = `${w} × ${h}, ${rem} px text`;
      expect(h / 2 + (rise - 0.5) * book, size).toBeGreaterThan(skip - 0.01);
      expect(h / 2 + (rise + 0.5 - below) * book, size).toBeLessThan(h - 16);
    }
  });

  it("stays in the middle of an upright phone while Amr is alone on the page", () => {
    const upright = css.indexOf("--rise: calc(var(--book-w)");
    expect(css.search(/\n\.sceneAlone \{\s*--rise: 0px;\s*\}/)).toBeGreaterThan(upright);
    const { unmount } = render(<BookIntro latest={null} />);
    expect(overlay().querySelector(`.${styles.sceneAlone}`)).not.toBeNull();
    unmount();
    render(<BookIntro latest={{ title: TITLE, cover: COVER }} />);
    expect(overlay().querySelector(`.${styles.sceneAlone}`)).toBeNull();
  });

  // tan(atan2(length, length)) is the only way to make a scale out of two lengths,
  // and Safari's engine gets it wrong when one is in vw: it drew Amr at several
  // times his size, or upside down, depending on the phone's width.
  it("sizes Amr with lengths, never by a scale worked out from them", () => {
    expect(css).not.toMatch(/atan2?\(/);
    expect(css).toMatch(/\.amr \{[^}]*width: var\(--amr-w\);/);
    render(<BookIntro latest={{ title: TITLE, cover: COVER }} />);
    const amr = overlay().querySelector<HTMLElement>("[data-amr-pose]")!;
    expect(amr.style.width).toBe("var(--amr-w)");
    expect(amr.style.getPropertyValue("--cell-w")).toBe("var(--amr-w)");
    const spot = amr.closest<HTMLElement>(`.${styles.amr}`)!;
    const part = (name: string) => Number(spot.style.getPropertyValue(name));
    // His cell's own proportions, whatever his height.
    expect(part("--amr-cell-h") / part("--amr-cell-w")).toBeCloseTo(SHEET.cellH / SHEET.cellW);
    expect(part("--amr-cell-h")).toBeCloseTo(SHEET.cellH / (FIGURE_BOTTOM - FIGURE_TOP));
  });

  it("shows the panel in its own shape on an upright phone, never taller than 3:2", () => {
    const [rule, ...more] = onPhone(".window");
    expect(more).toEqual([]);
    expect(rule).toMatch(/aspect-ratio: max\(1\.5, var\(--art\)\);/);
    // Under large text it's the window that shrinks, never the title.
    expect(rule).toMatch(/flex: 0 1 auto;\s*min-height: 0;/);
    expect(css).toMatch(/\n\.caption \{\s*flex: none;/);
    const base = css.search(/\n\.window \{[^}]*aspect-ratio: 1200 \/ 630;/);
    expect(css.indexOf("max(1.5, var(--art))")).toBeGreaterThan(base);
    // The story cards' own shape, wider than the cap.
    const cover = { ...COVER, width: 768, height: 403 };
    render(<BookIntro latest={{ title: TITLE, cover }} />);
    const window = overlay().querySelector<HTMLElement>(".intro-window")!;
    expect(Number(window.style.getPropertyValue("--art"))).toBeCloseTo(768 / 403);
  });

  it("draws nothing of its own: no images or gradients in the CSS", () => {
    expect(css).not.toMatch(/url\(|gradient\(/);
  });
});

describe("on the gallery page", () => {
  it("plays outside ToolPageWrapper, opening onto the story the gallery leads with", async () => {
    h.summaries = [
      summary(30, "Newest story"),
      summary(29, "Older story", { ...COVER, pathSmall: "stories/29/one-768.webp" }),
    ];
    render(await ComicsPage());
    const dialog = overlay();
    expect(screen.getByTestId("tool-page-wrapper").contains(dialog)).toBe(false);
    expect(within(dialog).getByText("Newest story")).toBeTruthy();
    expect(within(dialog).queryByText("Older story")).toBeNull();
    expect(dialog.querySelector("img")?.getAttribute("src")).toBe(
      panelImageUrl("stories/30/one-768.webp")
    );
  });

  it("reads the list once, for the intro and the gallery both", async () => {
    h.summaries = [summary(30, "Newest story")];
    render(await ComicsPage());
    expect(h.listCalls).toBe(1);
  });

  it("opens onto Amr alone before anything is released", async () => {
    render(await ComicsPage());
    const dialog = overlay();
    expect(srcs(dialog)).toEqual([COVER_INTRO_URL]);
    expect(screen.getByTestId("tool-page-wrapper").contains(dialog)).toBe(false);
    expect(within(dialog).queryByText("This week's story")).toBeNull();
    expect(dialog.querySelector("[data-amr-pose]")).not.toBeNull();
  });

  it("offers Replay intro, which plays the book's intro again", async () => {
    render(await ComicsPage());
    fireEvent.click(await screen.findByRole("button", { name: "Replay intro" }));
    expect(document.documentElement.getAttribute(INTRO_ATTR)).toBe("book");
    expect(document.activeElement).toBe(
      within(overlay()).getByRole("button", { name: "Skip intro" })
    );
  });
});
