import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { WordCloud } from "@/app/(tools)/audience-wall/word-cloud";

/**
 * The Audience Wall's word cloud on its own starter question, "In one word,
 * how is the sprint going?": the answers people give in one word are the
 * ones it has to show.
 */

afterEach(cleanup);

const words = () =>
  within(screen.getByRole("list", { name: "Word cloud" }))
    .getAllByRole("listitem")
    .map((li) => li.textContent);

describe("the word cloud", () => {
  it("shows the most common one-word answers, with their counts for a screen reader", () => {
    render(
      <WordCloud
        texts={["Good", "good", "Good!", "OK", "ok", "Slow", "slow", "Good", "Messy", "OK"]}
      />
    );
    expect(words()).toEqual(["good: 4 posts", "ok: 3 posts", "slow: 2 posts"]);
  });

  it("answers a yes or no question", () => {
    render(<WordCloud texts={["Yes", "yes", "No", "Yes", "no"]} />);
    expect(words()).toEqual(["yes: 3 posts", "no: 2 posts"]);
  });

  it("says why it is empty", () => {
    const { rerender } = render(<WordCloud texts={["It is what it is", "And so on"]} />);
    expect(
      screen.getByText(/^No words stand out yet: the posts only use common ones/)
    ).toBeInTheDocument();
    // Emoji aren't common words such as “the”: there is nothing to count.
    rerender(<WordCloud texts={["👍", "🎉🎉", "👍"]} />);
    expect(screen.getByText("The posts have no words to count.")).toBeInTheDocument();
    rerender(<WordCloud texts={[]} />);
    expect(screen.getByText("No words to show yet.")).toBeInTheDocument();
  });
});
