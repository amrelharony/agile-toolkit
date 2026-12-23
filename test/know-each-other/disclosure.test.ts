// @vitest-environment node
/**
 * The lines this part appended to Know Each Other's notice leaf, pinned
 * word for word (listed for owner approval, Decision D14): the add form's
 * hint (W2), the AI line beside Ask Amr for prompts (W9), which says what
 * it sends, names the AI service and that no answers or names go, and
 * Remove everyone's Undo lines (W3 for everyone, a visitor's and the
 * owner's).
 */

import { describe, expect, it } from "vitest";
import {
  KNOW_ADD_HINT,
  KNOW_PROMPTS_AI_SENDS,
  KNOW_REMOVE_ALL_TEXT_OWNER,
  KNOW_REMOVE_ALL_TEXT_VISITOR,
  KNOW_REMOVE_TEXT_OWNER,
  KNOW_REMOVE_TEXT_VISITOR,
} from "@/lib/site/know-disclosure";

describe("Know Each Other's appended notice lines", () => {
  it("pins the add form's hint", () => {
    expect(KNOW_ADD_HINT).toBe(
      "Add only what people chose to share. They can ask you to remove it at any time."
    );
  });

  it("pins the AI line: what it sends, to the AI service, and what never goes", () => {
    expect(KNOW_PROMPTS_AI_SENDS).toBe(
      "Sends the theme you type and the prompts already in this list to the AI service. Nobody's answers or names are sent."
    );
    expect(KNOW_PROMPTS_AI_SENDS).toMatch(/^Sends /);
    expect(KNOW_PROMPTS_AI_SENDS).toContain("the AI service");
  });

  it("pins Remove everyone's Undo lines, W3 worded for everyone", () => {
    expect(KNOW_REMOVE_ALL_TEXT_VISITOR).toBe(
      "Removed everything saved here about {people}: their manuals, maps, game facts and Johari words, from this browser. Rules already proposed to the Working Agreement stay there, and backup files you downloaded keep their copy. Share links you already sent can't be called back."
    );
    expect(KNOW_REMOVE_ALL_TEXT_OWNER).toBe(
      "Removed everything saved here about {people}: their manuals, maps, game facts and Johari words, from this browser and, when it next syncs, from your account. Rules already proposed to the Working Agreement stay there, and backup files you downloaded keep their copy. Share links you already sent can't be called back."
    );
    // The same promises as one person's Remove (W3): the account when it syncs, and backups.
    const tail = (s: string) => s.slice(s.indexOf(", from this browser"));
    expect(tail(KNOW_REMOVE_ALL_TEXT_VISITOR)).toBe(tail(KNOW_REMOVE_TEXT_VISITOR));
    expect(tail(KNOW_REMOVE_ALL_TEXT_OWNER)).toBe(tail(KNOW_REMOVE_TEXT_OWNER));
  });

  // T153: removing here can't take back a share link already sent.
  it("says every Remove can't call back share links already sent", () => {
    for (const line of [
      KNOW_REMOVE_TEXT_VISITOR,
      KNOW_REMOVE_TEXT_OWNER,
      KNOW_REMOVE_ALL_TEXT_VISITOR,
      KNOW_REMOVE_ALL_TEXT_OWNER,
    ]) {
      expect(line).toMatch(/ Share links you already sent can't be called back\.$/);
    }
  });
});
