/** What Model Migration draws from what is typed and ticked. */

import { beforeEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ModelMigrationClient } from "@/app/(tools)/model-migration/model-migration-client";
import { changeBar, changeIn } from "@/app/(tools)/model-migration/move-picture";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { ModelMigration } from "@/lib/stores/workspace-types";

describe("Model migration: a change read from its field", () => {
  it("takes a number with its sign and unit, and nothing it would have to guess", () => {
    expect(["+2.1", "-18", "−18%", "3 points", "0", " + 4 % "].map(changeIn)).toEqual([
      2.1, -18, -18, 3, 0, 4,
    ]);
    for (const text of ["", "TBD", "same", "about 3", "3 points worse", "2-4", "123456", undefined])
      expect(changeIn(text)).toBeNull();
  });

  it("draws the bar from zero to its side, on a scale that holds it", () => {
    expect(changeBar(2.5, 5)).toEqual({ end: 5, left: 50, width: 25 });
    expect(changeBar(-25, 50)).toEqual({ end: 50, left: 25, width: 25 });
    expect(changeBar(0, 5).width).toBe(0);
    expect([5, 7, 18, 40, 140, 900].map((v) => changeBar(v, 5).end)).toEqual([
      5, 10, 20, 50, 200, 1000,
    ]);
    expect(changeBar(-9999, 5)).toMatchObject({ end: 10000 });
  });
});

describe("Model migration: the page's picture", () => {
  beforeEach(() => useWorkspaceStore.setState({ modelMigrations: [], llmEvals: [] }));
  const show = (over: Partial<ModelMigration> = {}) => {
    useWorkspaceStore.setState({
      modelMigrations: [
        {
          id: "modelMigration:current",
          fromModel: "alpha",
          toModel: "beta",
          evalDeltaPct: "+2.1",
          costDeltaPct: "to be measured",
          steps: ["One", "Two", "Three"].map((text, i) => ({ id: text, text, done: i === 0 })),
          ...over,
        },
      ],
    });
    return render(<ModelMigrationClient />, { wrapper: TooltipProvider }).container;
  };

  it("draws a bar for a number and none for words", () => {
    const [change, words] = Array.from(show().querySelectorAll("[data-change]"));
    expect(change.querySelector(".bg-success")).not.toBeNull();
    expect(words.querySelector(".bg-success, .bg-danger")).toBeNull();
  });

  it("says a dearer or a weaker model in red", () => {
    const bars = show({ evalDeltaPct: "-3", costDeltaPct: "+40" }).querySelectorAll(
      "[data-change] .bg-danger"
    );
    expect(bars).toHaveLength(2);
  });

  it("keeps the marks out of the steps' names", () => {
    show();
    for (const name of ["One", "Two", "Three"]) {
      const step = screen.getByRole("button", { name });
      expect(step.closest("li")).toHaveTextContent(new RegExp(`^${name}$`));
      expect(step).toHaveAttribute("aria-pressed", String(name === "One"));
    }
  });

  it("stands with no steps at all", () => {
    show({ steps: [] });
    expect(screen.getByText("No steps yet.")).toBeInTheDocument();
  });
});
