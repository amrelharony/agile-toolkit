// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ICEBREAKER_SAVED_LINE,
  TWO_TRUTHS_LIVE_LINE,
  TWO_TRUTHS_PRIVATE_LINE,
} from "@/lib/site/icebreaker-disclosure";

/**
 * The lines C29 appended to Ice Breaker's notice leaf, pinned word for word
 * for the owner's approval (D14 b): the game lists' owner-aware saving line,
 * and Two Truths' setup lines. The leaf's "Chains append" marker stays last.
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
