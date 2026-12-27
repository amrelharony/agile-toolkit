import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  configure,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";

/**
 * A pasted link or an email address as a name, on a phone. The page's rule
 * (`overflow-wrap: break-word`) breaks it only in a box that may be narrower
 * than the word, and a flex item may not: a name in one of these places made
 * the page 392 to 737 px wide on a 360 px screen. jsdom lays nothing out, so
 * these tests read what lets the text break: `min-w-0` on each flex item
 * around it, or `[overflow-wrap:anywhere]` on or above the text.
 */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ push: () => {}, replace: () => {} }),
}));

import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { RadarFigure } from "@/components/charts/radar-figure";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

const LINK = "https://wiki.example.com/teams/platform-and-payments";

const isFlex = (el: Element | null) =>
  el !== null && (el.classList.contains("flex") || el.classList.contains("inline-flex"));

/** Why the words in `el` can't break where they don't fit; null when they can. */
function stuck(el: Element): string | null {
  if (el.closest('[class*="[overflow-wrap:anywhere]"]')) return null;
  const words = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent?.trim());
  if (isFlex(el) && words) return `the text stands directly in ${el.className}`;
  for (let x = el; isFlex(x.parentElement); x = x.parentElement!) {
    if (!x.classList.contains("min-w-0")) return `no min-w-0 on ${x.tagName} ${x.className}`;
  }
  return null;
}

const show = (ui: ReactNode) =>
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>{ui}</TooltipProvider>
    </LiveAnnouncerProvider>
  );

const loadExample = async () => {
  fireEvent.click((await screen.findAllByRole("button", { name: /^(Load|See) an example/ }))[0]);
};
const tab = async (name: RegExp) => {
  const el = await screen.findByRole("tab", { name });
  fireEvent.mouseDown(el, { button: 0 });
  fireEvent.click(el);
};
const press = async (name: RegExp) => {
  fireEvent.click((await screen.findAllByRole("button", { name }))[0]);
};

const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const sprint = (id: string, status: "active" | "completed", goal?: string) => ({
  id,
  name: `${LINK}/${id}`,
  startDate: day(-3),
  endDate: day(9),
  pointsPlanned: 8,
  status,
  ...(goal ? { goal } : {}),
});

interface Place {
  /** The tool, and what holds the name. */
  where: string;
  page: () => Promise<ComponentType>;
  /** What puts the name on the page; the tool's own example otherwise. */
  open?: () => Promise<void> | void;
  seed?: object;
  find: () => Promise<Element[]>;
}
const text = (re: RegExp) => () => screen.findAllByText(re);
const button = (re: RegExp) => () => screen.findAllByRole("button", { name: re });

const PLACES: Place[] = [
  {
    where: "card-decks: the deck on screen",
    page: async () => (await import("@/app/(tools)/card-decks/card-decks-client")).CardDecksClient,
    open: loadExample,
    find: text(/^Cards in/),
  },
  {
    where: "community-of-practice: who proposed a topic",
    page: async () =>
      (await import("@/app/(tools)/community-of-practice/community-of-practice-client"))
        .CommunityOfPracticeClient,
    open: async () => {
      await loadExample();
      await tab(/^Topics/);
    },
    find: text(/^Proposed by ./),
  },
  {
    where: "cycle-time: an item in the ageing table",
    page: async () => (await import("@/app/(tools)/cycle-time/cycle-time-client")).CycleTimeClient,
    open: loadExample,
    find: async () => {
      const items = () => document.querySelectorAll(":is(td, dd) > span.flex > span.text-sm");
      await waitFor(() => expect(items().length).toBeGreaterThan(0));
      return Array.from(items());
    },
  },
  {
    where: "decision-log: the record one replaces",
    page: async () =>
      (await import("@/app/(tools)/decision-log/decision-log-client")).DecisionLogClient,
    open: async () => {
      await loadExample();
      await waitFor(() => expect(document.querySelector('[aria-expanded="false"]')).toBeTruthy());
      document
        .querySelectorAll<HTMLElement>('li [aria-expanded="false"]')
        .forEach((b) => act(() => b.click()));
    },
    find: button(/^Supersede[sd] /),
  },
  {
    where: "hypothesis-tracker: what a hypothesis shipped as",
    page: async () =>
      (await import("@/app/(tools)/hypothesis-tracker/hypothesis-tracker-client"))
        .HypothesisTrackerClient,
    open: loadExample,
    find: text(/^Shipped “/),
  },
  {
    where: "know-each-other: a person in Johari",
    page: async () =>
      (await import("@/app/(tools)/know-each-other/know-each-other-client")).KnowEachOtherClient,
    open: async () => {
      await loadExample();
      await tab(/Johari/);
    },
    find: button(/^(Hand the screen to|Show .+ window)/),
  },
  {
    where: "know-each-other: a person in the game",
    page: async () =>
      (await import("@/app/(tools)/know-each-other/know-each-other-client")).KnowEachOtherClient,
    open: async () => {
      await loadExample();
      await tab(/Game/);
    },
    find: button(/^Show facts for/),
  },
  {
    where: "know-each-other: someone from the Team page",
    page: async () =>
      (await import("@/app/(tools)/know-each-other/know-each-other-client")).KnowEachOtherClient,
    seed: { teamMembers: [{ id: "m1", name: LINK }] },
    find: button(/^Add https/),
  },
  {
    where: "picker: who is next for a role",
    page: async () => (await import("@/app/(tools)/picker/picker-client")).PickerClient,
    seed: { teamMembers: [{ id: "m1", name: LINK }] },
    open: () => tab(/Roles/),
    find: button(/^(Give https.* the role|Skip https)/),
  },
  {
    where: "pi-planning: a risk's owner and note",
    page: async () =>
      (await import("@/app/(tools)/pi-planning/pi-planning-client")).PiPlanningClient,
    open: loadExample,
    find: async () => {
      await screen.findAllByText("Owner:");
      return Array.from(document.querySelectorAll("dt + dd.break-words"));
    },
  },
  {
    where: "raci: a check's activity",
    page: async () => (await import("@/app/(tools)/raci/raci-client")).RACIClient,
    open: loadExample,
    find: text(/^“.+” (has|is)|Accountable for/),
  },
  {
    where: "refinement: the sprint a story is in",
    page: async () => (await import("@/app/(tools)/refinement/refinement-client")).RefinementClient,
    seed: {
      sprints: [sprint("s1", "active")],
      stories: [{ id: "a", title: "Pay by card", status: "todo", sprintId: "s1" }],
    },
    find: async () =>
      (await screen.findAllByText(`${LINK}/s1`)).filter((el) => el.closest("li button")),
  },
  {
    where: "root-cause: a cause to put on the loop",
    page: async () => (await import("@/app/(tools)/root-cause/root-cause-client")).RootCauseClient,
    open: async () => {
      await loadExample();
      await press(/^Causal loop/);
    },
    find: button(/^Add “.+” to the loop$/),
  },
  {
    where: "skills-matrix: skills only the Team page has",
    page: async () =>
      (await import("@/app/(tools)/skills-matrix/skills-matrix-client")).SkillsMatrixTool,
    open: loadExample,
    find: text(/listed on the Team page but not here/),
  },
  {
    where: "sprint-planning: a story's owner",
    page: async () =>
      (await import("@/app/(tools)/sprint-planning/sprint-planning-client")).SprintPlanningClient,
    seed: {
      sprints: [sprint("s1", "active")],
      stories: [{ id: "a", title: "Pay by card", status: "todo", sprintId: "s1", owner: LINK }],
    },
    find: text(new RegExp(`^${LINK}$`)),
  },
  {
    where: "sprint-review: a done story's owner",
    page: async () =>
      (await import("@/app/(tools)/sprint-review/sprint-review-client")).SprintReviewClient,
    seed: {
      sprints: [sprint("s1", "active")],
      stories: [{ id: "a", title: "Pay by card", status: "done", sprintId: "s1", owner: LINK }],
    },
    find: text(new RegExp(`^${LINK}$`)),
  },
  {
    where: "sprint-review: who gave feedback",
    page: async () =>
      (await import("@/app/(tools)/sprint-review/sprint-review-client")).SprintReviewClient,
    seed: {
      sprintReviews: [
        {
          id: "sprint-review:current",
          sprintName: "",
          sprintNumber: "",
          features: [],
          meetingDate: "",
          feedbackItems: [{ id: "f", stakeholder: LINK, feedback: "Good", category: "positive" }],
          checklistItems: [],
          committed: 0,
          completed: 0,
          totalBacklog: 0,
          backlogDone: 0,
        },
      ],
    },
    open: () => tab(/Feedback/),
    find: text(new RegExp(`^${LINK}$`)),
  },
  {
    where: "sprint-review: a sprint's name on a button",
    page: async () =>
      (await import("@/app/(tools)/sprint-review/sprint-review-client")).SprintReviewClient,
    seed: {
      sprints: [sprint("s1", "active")],
      sprintReviews: [
        {
          id: "sprint-review:current",
          sprintName: "",
          sprintNumber: "",
          features: [
            { id: "f", name: "Pay", description: "", acceptanceCriteria: "", timeMinutes: 3 },
          ],
          meetingDate: "",
          feedbackItems: [],
          checklistItems: [],
          committed: 0,
          completed: 0,
          totalBacklog: 0,
          backlogDone: 0,
        },
      ],
    },
    open: () => press(/^Open draft$/),
    find: button(/^(Start|Back to) https/),
  },
  {
    where: "team-assessments: one of the versions saved for yourself",
    page: async () =>
      (await import("@/app/(tools)/team-assessments/team-assessments-client"))
        .TeamAssessmentsClient,
    open: loadExample,
    find: async () =>
      within(
        await screen.findByRole("list", { name: "Your views of conflicts, newest first" })
      ).getAllByRole("button", { name: /^Open / }),
  },
  {
    where: "team-mixer: a person in a group",
    page: async () => (await import("@/app/(tools)/team-mixer/team-mixer-client")).TeamMixerClient,
    open: loadExample,
    find: async () => {
      await waitFor(() => expect(document.querySelector("li > span.break-words")).toBeTruthy());
      return Array.from(document.querySelectorAll("li > span.break-words"));
    },
  },
  {
    where: "team-time: who attends a rotation",
    page: async () => (await import("@/app/(tools)/team-time/team-time-client")).TeamTimeClient,
    open: async () => {
      await loadExample();
      await tab(/Rotat/);
      await press(/New rotation/);
    },
    find: async () => {
      await waitFor(() => expect(document.querySelector("fieldset label")).toBeTruthy());
      return Array.from(document.querySelectorAll('fieldset label:has(input[type="checkbox"])'));
    },
  },
  {
    where: "kanban: the sprint's goal, and its name on a button",
    page: async () => (await import("@/app/(tools)/kanban/kanban-client")).KanbanClient,
    seed: { sprints: [sprint("s1", "active", LINK)], stories: [] },
    find: async () => [
      (await screen.findByText("Sprint goal:")).parentElement!,
      await screen.findByRole("link", { name: /^Plan stories into https/ }),
    ],
  },
];

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  useWorkspaceStore.setState(useWorkspaceStore.getInitialState(), true);
});

// Each case loads a whole tool, which takes a busy machine a while.
configure({ asyncUtilTimeout: 20_000 });

describe("a long link as a name breaks inside a phone's screen", { timeout: 60_000 }, () => {
  it.each(PLACES.map((p) => [p.where, p] as const))("%s", async (_where, place) => {
    if (place.seed) useWorkspaceStore.setState(place.seed);
    const Page = await place.page();
    show(<Page />);
    await place.open?.();
    const found = await place.find();
    expect(found.length).toBeGreaterThan(0);
    expect(found.map(stuck).filter(Boolean)).toEqual([]);
  });

  it("on a choice of a toggle group, which is never wider than its row", () => {
    show(
      <ToggleGroup
        label="Deck"
        options={[{ value: "a", label: LINK }]}
        value="a"
        onValueChange={() => {}}
      />
    );
    expect(stuck(screen.getByText(LINK))).toBeNull();
    expect(screen.getByRole("radiogroup")).toHaveClass("max-w-full");
  });

  it("in a radar's legend", () => {
    const axes = ["a", "b", "c"].map((id) => ({ id, label: id }));
    show(
      <RadarFigure
        label="Answers"
        axes={axes}
        range={{ min: 0, max: 5 }}
        series={[LINK, `${LINK}/2`].map((label) => ({ label, values: [1, 2, 3] }))}
      />
    );
    for (const el of screen.getAllByText(new RegExp(`^${LINK}(/2)?$`))) {
      if (el.closest('[aria-hidden="true"]')) expect(stuck(el)).toBeNull();
    }
  });
});
