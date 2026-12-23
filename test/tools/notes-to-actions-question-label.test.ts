import { describe, expect, it } from "vitest";
import { extractByRules } from "@/lib/notes-to-actions/extract";
import { KIND_ONE } from "@/lib/notes-to-actions/model";

/**
 * Notes to Actions (audit V3 T138): a "Question:" label comes off the
 * question's words, as "Decision:", "Bug:" and "Blocker:" do, so the
 * preview doesn't read "Question: Question: …".
 */

const found = (notes: string) => extractByRules({ notes, date: "2026-12-15" });

describe("Notes to Actions: the Question label", () => {
  it("takes the label off a question, with or without its question mark", () => {
    const items = found(
      [
        "Question: who owns the data migration?",
        "Q: when is the code freeze?",
        "question: the budget for the spring offsite",
      ].join("\n")
    );
    expect(items.map((i) => [i.kind, i.text])).toEqual([
      ["question", "Who owns the data migration?"],
      ["question", "When is the code freeze?"],
      ["question", "The budget for the spring offsite"],
    ]);
    // The quote stays the line as written.
    expect(items[0].quote).toBe("Question: who owns the data migration?");
    expect(`${KIND_ONE.question}: ${items[0].text}`).toBe("Question: Who owns the data migration?");
  });
});
