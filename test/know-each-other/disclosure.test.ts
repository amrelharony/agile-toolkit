// @vitest-environment node
/**
 * The two lines this part appended to Know Each Other's notice leaf, pinned
 * word for word (listed for owner approval, Decision D14): the add form's
 * hint (W2), and the AI line beside Ask Amr for prompts (W9), which says
 * what it sends, names the AI service and that no answers or names go.
 */

import { describe, expect, it } from "vitest";
import { KNOW_ADD_HINT, KNOW_PROMPTS_AI_SENDS } from "@/lib/site/know-disclosure";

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
});
