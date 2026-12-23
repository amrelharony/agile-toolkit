/**
 * The line under the word cloud (T122): how many words it leaves out, and
 * why. Past its cap the cloud cuts by use, ties alphabetical, so the words
 * cut are often used as much as the last word shown: the line says only
 * that the cloud has a cap, not that they are used less.
 */
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { WordCloud } from "@/app/(tools)/audience-wall/word-cloud";

describe("the line under the word cloud", () => {
  it("past the cap with nothing repeated, doesn't say the words left out are used less", () => {
    render(<WordCloud texts={["red", "blue", "green"]} max={2} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(
      screen.getByText("1 more word isn't shown: the cloud shows 2 words at most.")
    ).toBeInTheDocument();
    expect(screen.queryByText(/fewer posts/)).toBeNull();
  });

  it("past the cap on a tie at the cut, says the same", () => {
    // Each word in all three posts: "red" is cut only by the alphabet.
    render(<WordCloud texts={["red blue green", "red blue green", "red blue green"]} max={2} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(
      screen.getByText("1 more word isn't shown: the cloud shows 2 words at most.")
    ).toBeInTheDocument();
  });

  it("counts the words used in one post apart from those past the cap", () => {
    render(<WordCloud texts={["red blue green", "red blue green", "red blue", "solo"]} max={2} />);
    expect(
      screen.getByText(
        "1 word used in only one post isn't shown. 1 more word isn't shown: the cloud shows 2 words at most."
      )
    ).toBeInTheDocument();
  });
});
