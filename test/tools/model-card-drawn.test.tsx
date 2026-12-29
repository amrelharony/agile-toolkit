/** What a saved model card draws: a picture for each section it has, and a dashed ring for each it lacks. */

import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { CardSections } from "@/app/(tools)/model-card/index-card";
import type { ModelCard } from "@/lib/stores/workspace-types";

const show = (over: Partial<ModelCard>) =>
  render(
    <CardSections
      card={{ id: "a", modelName: "Atlas", updatedAt: "2026-12-15T14:17:32.751Z", ...over }}
    />
  ).container;
const empty = (box: HTMLElement) => box.querySelector("[data-empty]");

describe("Model Card Builder: a card's sections", () => {
  it("keeps the order and the words, whatever is missing", () => {
    const box = show({ license: "MIT", intendedUse: "Routing", evaluation: "84%" });
    expect(Array.from(box.querySelectorAll("p"), (p) => p.textContent)).toEqual([
      "Use: Routing",
      "Eval: 84%",
      "License: MIT",
    ]);
    expect(empty(box)?.children).toHaveLength(2);
    expect(empty(box)).toHaveAttribute("aria-hidden", "true");
  });

  it("shows five empty places on a card with a name only, and none on a full one", () => {
    expect(empty(show({}))?.children).toHaveLength(5);
    const full = show({
      intendedUse: "a",
      trainingData: "b",
      evaluation: "c",
      limitations: "d",
      license: "e",
    });
    expect(full.querySelectorAll("p")).toHaveLength(5);
    expect(empty(full)).toBeNull();
  });
});
