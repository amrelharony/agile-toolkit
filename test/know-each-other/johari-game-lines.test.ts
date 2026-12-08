// @vitest-environment node
/**
 * The Johari and game part's own lines, appended to Know Each Other's
 * notice leaf and pinned word for word (listed for owner approval,
 * Decision D14): W7 beside "Show {name}'s window", and W8's one-screen line
 * before a game on this screen.
 *
 * And why "Nothing anyone sends in the room goes to an AI service" holds
 * for this tool: no module the game's deck, the Johari tab or the live
 * registry are built from imports the AI kit. (The Game tab's fact
 * prompts panel has Ask Amr, whose input is the prompt list only.)
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { KNOW_GAME_SCREEN_NOTE, KNOW_JOHARI_WINDOW_NOTE } from "@/lib/site/know-disclosure";

const ROOT = path.resolve(__dirname, "../..");

describe("the Johari and game lines", () => {
  it("pins W7, which names the person and leaves sharing to them", () => {
    expect(KNOW_JOHARI_WINDOW_NOTE).toBe(
      "The window shows {name}'s own words. Share your screen only if they're happy to."
    );
    // Whole sentences, opening on a capital, as the base's notice lines are.
    for (const line of [KNOW_JOHARI_WINDOW_NOTE, KNOW_GAME_SCREEN_NOTE]) {
      expect(line).toMatch(/^[A-Z]/);
      expect(line).toMatch(/\.$/);
      expect(line).not.toMatch(/[—–]| - /);
    }
  });

  it("pins W8 for one screen", () => {
    expect(KNOW_GAME_SCREEN_NOTE).toBe(
      "Each fact shows on this screen. Facts stay hidden everywhere else until you play them."
    );
  });
});

const AI_IMPORT = /(?:from\s+|import\s*\(\s*)["'](?:@\/lib\/ai|@\/components\/ai)(?:\/[^"']*)?["']/;

describe("no AI in the game or the Johari window", () => {
  it.each([
    "src/lib/know-each-other/game.ts",
    "src/lib/know-each-other/johari.ts",
    "src/lib/know-each-other/live.ts",
    "src/app/(tools)/know-each-other/johari-tab.tsx",
    "src/app/(tools)/know-each-other/johari-pass.tsx",
    "src/app/(tools)/know-each-other/johari-counts.tsx",
    "src/app/(tools)/know-each-other/johari-window.tsx",
  ])("%s imports no AI module", (file) => {
    expect(readFileSync(path.join(ROOT, file), "utf8")).not.toMatch(AI_IMPORT);
  });

  it("the Game tab reaches AI only through the fact prompts panel", () => {
    const src = readFileSync(
      path.join(ROOT, "src/app/(tools)/know-each-other/game-tab.tsx"),
      "utf8"
    );
    expect(src).not.toMatch(AI_IMPORT);
    expect(src).toContain('from "./prompts-panel"');
  });
});
