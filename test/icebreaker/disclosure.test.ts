// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  GAME_TAB_ONLY_LINE,
  ICEBREAKER_BINGO_NOTICE,
  ICEBREAKER_SAVED_LINE,
  TWO_TRUTHS_LIVE_LINE,
  TWO_TRUTHS_PRIVATE_LINE,
} from "@/lib/site/icebreaker-disclosure";
import { GUIDES } from "@/lib/tools/guides/ceremonies";

/**
 * The lines C29 appended to Ice Breaker's notice leaf, pinned word for word
 * for the owner's approval (D14 b): the game lists' owner-aware saving line,
 * and Two Truths' setup lines; and the bingo card notice as the lead
 * reworded it at landing. The leaf's "Chains append" marker stays last.
 */

describe("Ice Breaker's appended notices", () => {
  it("say where the game lists are saved, for a visitor and for the owner", () => {
    expect(ICEBREAKER_SAVED_LINE).toEqual({
      visitor: "Your game lists are saved in this browser only.",
      owner: "Your game lists are saved in this browser and synced to your own account.",
    });
    expect(Object.isFrozen(ICEBREAKER_SAVED_LINE)).toBe(true);
    expect(ICEBREAKER_SAVED_LINE.visitor).not.toMatch(/sync|account/);
  });

  it("tell the host how the tellers share their lie", () => {
    expect(TWO_TRUTHS_PRIVATE_LINE).toBe(
      "Each teller tells you their statements and their lie in private; a chat message is fine."
    );
  });

  it("tell the host what Play on everyone's phones sends", () => {
    expect(TWO_TRUTHS_LIVE_LINE).toBe(
      "Play on everyone's phones shows each teller's name and statements on every phone in the room."
    );
  });

  // The lead's rewording at P3.9b's landing (C32's follow-up): a card link
  // for a built-in list names the list, and the phone builds the card from
  // its own copy, so the card is made "from the link", not from its words.
  it("say a bingo card is made on the phone from the link, and nothing tapped leaves it", () => {
    expect(ICEBREAKER_BINGO_NOTICE).toBe(
      "Your card is made on this device from the link. Nothing you tap leaves this device: your marks are kept in the page's address, so a reload keeps them."
    );
  });

  // The guide's tip carries the page's tab-only line word for word, and says
  // what the page says beside Two Truths' play buttons: on everyone's phones
  // the tellers' names and statements show there too (C29's fixer follow-up,
  // applied to the guide at landing; the page hides the tab-only line while
  // Two Truths is live and shows TWO_TRUTHS_LIVE_LINE beside it).
  it("give the guide's tip the tab-only line, and what Two Truths shows on the phones", () => {
    const tips = GUIDES.find((g) => g.toolId === "icebreaker")?.tips ?? [];
    const tip = tips.find((t) => t.startsWith(GAME_TAB_ONLY_LINE));
    expect(tip).toBe(
      `${GAME_TAB_ONLY_LINE} Played on everyone's phones, Two Truths shows the tellers' names and statements there too.`
    );
  });

  it("are whole sentences with no dash, and the leaf keeps its marker last", () => {
    for (const text of [
      ...Object.values(ICEBREAKER_SAVED_LINE),
      TWO_TRUTHS_PRIVATE_LINE,
      TWO_TRUTHS_LIVE_LINE,
    ]) {
      expect(text).toMatch(/^[A-Z].*\.$/);
      expect(text).not.toMatch(/[—–]| - /);
    }
    const src = readFileSync(join(process.cwd(), "src/lib/site/icebreaker-disclosure.ts"), "utf8");
    expect(src).not.toMatch(/^\s*import\s/m);
    expect(src.trimEnd()).toMatch(/\/\/ Chains append their own constants below this line\.$/);
  });
});
