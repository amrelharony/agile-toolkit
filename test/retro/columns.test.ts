import { describe, expect, it } from "vitest";
import { OVERALL_RETRO_FORMAT, retroFormats } from "@/lib/constants/retro-formats";
import { retroColumnFor } from "@/lib/handoffs/targets/retro-board";
import type { HandoffSource } from "@/lib/handoffs/types";
import { isGoodNewsColumn } from "@/lib/retro/columns";
import { customFormatFrom } from "@/lib/retro/custom-format";

/**
 * Which retro columns are for good news (lib/retro/columns): the built-in
 * ones by key, a team's own by name. Recurring themes read a card there as
 * praise, and a hand-off puts an appreciation there and nothing else.
 */

const own = (...columns: string[]) => customFormatFrom({ name: "Ours", columns }, "custom-ours");
const forGoodNews = (name: string) => isGoodNewsColumn(own(name, "Ideas").columns[0]);

describe("a team's own column", () => {
  it("is for good news when that is all its name says", () => {
    const names = [
      ...["Went well", "What went well?", "What’s going well", "Things that went really well"],
      ...["What did we do well?", "What worked", "Worked well", "Good", "The good", "Great work"],
      ...["Liked", "Likes", "What I liked", "I like", "Loved", "What we love", "Glad", "Happy"],
      ...["What made us happy", "Keep", "Keep doing", "Keep it up", "Things to keep", "Continue"],
      ...["What should we keep doing?", "What do we want to continue?", "Win", "Wins", "Our wins"],
      ...[
        "🏆 This sprint’s wins",
        "Thanks",
        "Thank you",
        "Thank-yous",
        "Kudo",
        "Kudos",
        "Kudo cards",
      ],
      ...["Appreciation", "Appreciations", "Much appreciated", "Proud", "What are we proud of?"],
      ...["Kudos & thanks", "Shout-outs", "Shoutouts", "Highlights", "Celebrate", "Grateful for"],
    ];
    expect(names.filter((n) => !forGoodNews(n))).toEqual([]);
  });

  it("could hold either when its name says anything else", () => {
    const names = [
      ...["Not good", "Not so good", "Less good", "Wasn't good", "Could go well", "Not well"],
      ...["What didn't go well", "What didn’t go well", "What didnt go well", "Went less well"],
      ...["What could have gone well", "Should go well", "Nothing went well", "Would like"],
      ...["Went well / Didn't", "What worked, what didn't", "Good and bad", "Good / To improve"],
      ...["Wins & challenges", "Keep or stop", "Like / Dislike", "Happy / Sad", "Unhappy"],
      ...["Disliked", "Discontinue", "Don't continue", "No thanks", "Goodbye", "Winter"],
      // The word is there, but not as praise.
      ...["Quick wins", "Good ideas", "Good to know", "Keep an eye on", "Keep working on"],
      ...["What keeps us up at night", "What does good look like?", "What did it feel like?"],
      // A word this can't read may be the one that turns it round.
      ...[
        "Went well / うまくいかない",
        "👍",
        "To improve",
        "Ideas",
        "Risks",
        "More of what went well",
      ],
    ];
    expect(names.filter(forGoodNews)).toEqual([]);
  });
});

it("reads the built-in columns as before, by key", () => {
  const good = [...retroFormats, OVERALL_RETRO_FORMAT].flatMap((f) =>
    f.columns.filter(isGoodNewsColumn).map((c) => c.key)
  );
  expect(good).toEqual([
    ...["continue", "liked", "wind", "glad", "keep", "keep"],
    ...["experiment-worked", "practice-worked", "highs", "across-helps"],
  ]);
  expect(isGoodNewsColumn({ key: "to-discuss", label: "Kudos to discuss" })).toBe(false);
  // A synced board's column may have no name, or one that isn't text.
  for (const label of [undefined, null, 7]) {
    expect(isGoodNewsColumn({ key: "went-well", label })).toBe(false);
  }
});

describe("a card sent to a team's own columns", () => {
  const goes = (tone: HandoffSource["tone"], ...columns: string[]) =>
    retroColumnFor(own(...columns), tone);

  it("goes under good news only when it is an appreciation", () => {
    expect(goes("concern", "Went well", "To improve", "Ideas")).toBe("to-improve");
    expect(goes(undefined, "Keep", "Worries")).toBe("worries");
    expect(goes("question", "Went well", "To improve", "Ideas")).toBe("to-improve");
    expect(goes("appreciation", "To improve", "Went well", "Ideas")).toBe("went-well");
    // More of and To discuss take one only with nowhere better.
    expect(goes("appreciation", "More of", "Went well")).toBe("went-well");
    expect(goes("appreciation", "Ideas", "More of")).toBe("more-of");
  });

  it("goes where its tone always goes first, and to the first column when no name helps", () => {
    expect(goes("concern", "Went well", "Ideas", "Stop")).toBe("stop");
    expect(goes("appreciation", "Wins", "Glad")).toBe("glad");
    expect(goes("appreciation", "Ideas", "Questions")).toBe("ideas");
    expect(goes("concern", "Wins", "Kudos")).toBe("wins");
  });
});
