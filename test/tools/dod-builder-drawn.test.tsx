import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DOD_DOC_ID } from "@/lib/dod/model";
import { resetSelectedSprint } from "@/lib/sprints/use-selected-sprint";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { DodCategory, DodCriterion, Story } from "@/lib/stores/workspace-types";

/** What the Definition of Done's pictures say: how many stories are stamped, and what is still open. */

vi.mock("@/lib/data/use-legacy-migration-mode", () => ({ useLegacyMigrationMode: () => "off" }));
vi.mock("@/lib/auth/auth-provider", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/auth-provider")>()),
  useAuthOptional: () => null,
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/app/(tools)/dod-builder/charts", () => ({
  DodAdherenceChart: () => null,
  DodControlChart: () => null,
}));

import { StampedStories } from "@/app/(tools)/dod-builder/dod-art";
import { DodBuilderClient } from "@/app/(tools)/dod-builder/dod-builder-client";

const crit = (id: string, label: string, category: DodCategory): DodCriterion => ({
  id,
  label,
  category,
  required: true,
});
const CRITERIA = [
  crit("rev", "Code reviewed", "code"),
  crit("unit", "Unit tests", "testing"),
  crit("ci", "Tests pass in CI", "testing"),
];

/** The page with a done story for each list of ticks. */
function showPage(ticks: readonly string[][]) {
  const stories = ticks.map(
    (checked, i): Story => ({
      id: `s${i}`,
      title: `Story ${i}`,
      status: "done",
      dodChecks: { checked, updatedAt: "t" },
    })
  );
  useWorkspaceStore.setState({
    definitionsOfDone: [{ id: DOD_DOC_ID, items: CRITERIA, history: [] }],
    stories,
    sprints: [],
    teamMembers: [],
  });
  return render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <DodBuilderClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  ).container;
}

beforeEach(() => {
  window.localStorage.clear();
  resetSelectedSprint();
});

const ALL = ["rev", "unit", "ci"];
const stamped = (el: Element) =>
  el.querySelectorAll('[data-stamped] [data-ink="dod-stamped-story"]');

describe("the stamped stories", () => {
  it.each([
    [0, 0, ""],
    [1, 1, ""],
    [12, 12, ""],
    // One place too few for all of them: the last one holds a number for the rest.
    [13, 11, "+2"],
    [250, 11, "+239"],
  ])("draws %i as %i cards and “%s”", (count, cards, rest) => {
    const { container } = render(<StampedStories count={count} />);
    expect(stamped(container)).toHaveLength(cards);
    expect(container.textContent).toBe(rest);
  });
});

describe("the done stories", () => {
  it("gives each story that misses the DoD a box for every criterion still open", () => {
    const page = showPage([ALL, ["rev"], ALL, ["rev", "unit"]]);
    const cards = within(
      screen.getByRole("list", { name: "Done stories missing the DoD" })
    ).getAllByRole("listitem");
    // Read out as before: a sentence, its criteria with commas between them.
    expect(cards.map((c) => c.textContent)).toEqual([
      "Story 1 still needs Unit tests, Tests pass in CI",
      "Story 3 still needs Tests pass in CI",
    ]);
    expect(cards.map((c) => c.querySelectorAll("[data-tick='open']").length)).toEqual([2, 1]);
    expect(stamped(page)).toHaveLength(2);
  });

  it("stamps none when no story meets it", () => {
    expect(stamped(showPage([["rev"], []]))).toHaveLength(0);
  });

  it("stamps every story when all meet it", () => {
    const page = showPage([ALL, ALL, ALL]);
    expect(screen.getByText("Every done story meets the DoD.")).toBeInTheDocument();
    expect(stamped(page)).toHaveLength(3);
  });
});

describe("the seal on Adherence", () => {
  const seal = (page: Element) =>
    page.querySelector('[data-ink^="dod-seal"]')?.getAttribute("data-ink");
  const open = (met: number, of: number) =>
    Array.from({ length: of }, (_, i) => (i < met ? ALL : ["rev"]));

  it.each([
    ["is stamped when all of them meet it", open(3, 3), "dod-seal-stamped"],
    ["stays blank while one doesn't", open(2, 3), "dod-seal-blank"],
    ["stays blank for too few stories to give a share of", open(2, 2), "dod-seal-blank"],
    // 299 of 300 reads 100%, and still isn't all of them.
    ["stays blank when the share only rounds to 100%", open(299, 300), "dod-seal-blank"],
  ])("%s", (_, ticks, name) => {
    expect(seal(showPage(ticks))).toBe(name);
  });
});

it("puts each group's own picture beside its name on the clipboard", () => {
  showPage([]);
  for (const [name, art] of [
    ["Code", "dod-code"],
    ["Testing", "dod-testing"],
  ]) {
    const group = screen.getByRole("region", { name });
    expect(group.querySelector("[data-ink]")).toHaveAttribute("data-ink", art);
  }
});
