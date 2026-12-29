import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { ExampleMap } from "@/lib/stores/workspace-types";

/**
 * The pictures of Example Mapping: where every card of the small map lies (each
 * example under its own rule, everything inside the frame, however many there
 * are), and which drawing stands beside which sentence, question and verdict.
 */

vi.mock("next/navigation", () => ({
  usePathname: () => "/example-mapping",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));

import { ExampleMappingClient } from "@/app/(tools)/example-mapping/example-mapping-client";
import {
  MAP_H,
  MAP_W,
  MapPicture,
  mapSpots,
  type Spot,
} from "@/app/(tools)/example-mapping/map-art";

type Status = ExampleMap["questions"][number]["status"];

/** A map with this many examples under each rule, and these questions. */
const map = (
  examples: number[],
  questions: Status[] = [],
  over: Partial<ExampleMap> = {}
): ExampleMap => ({
  id: "exmap_a",
  title: "Pay with a saved card",
  rules: examples.map((_, i) => ({ id: `r${i}`, text: `Rule number ${i + 1}` })),
  examples: examples.flatMap((n, i) =>
    Array.from({ length: n }, (_, k) => ({ id: `e${i}-${k}`, ruleId: `r${i}`, text: `Case ${k}` }))
  ),
  questions: questions.map((status, i) => ({
    id: `q${i}`,
    text: `Question ${i + 1}`,
    status,
    ...(status === "answered" ? { answer: "Twelve hours" } : {}),
  })),
  timeboxMinutes: 25,
  createdAt: "2026-11-20T09:00:00.000Z",
  updatedAt: "2026-11-20T09:00:00.000Z",
  ...over,
});
const asked = (n: number) =>
  Array.from({ length: n }, (_, i) => (["open", "answered", "dropped"] as const)[i % 3]);

const all = (m: ExampleMap) => {
  const s = mapSpots(m);
  return [s.story, ...s.rules, ...s.examples, ...s.questions, ...s.gaps];
};
const apart = (a: Spot, b: Spot) =>
  a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;

describe("where the small map's cards lie", () => {
  it("puts every example under its own rule, in order", () => {
    const { rules, examples, gaps } = mapSpots(map([2, 1, 3]));
    expect(rules).toHaveLength(3);
    expect(examples).toHaveLength(6);
    expect(gaps).toEqual([]);
    const column = (r: Spot) =>
      examples.filter((e) => e.x >= r.x && e.x + e.w <= r.x + r.w + 0.01).map((e) => e.y);
    expect(rules.map((r) => column(r).length)).toEqual([2, 1, 3]);
    rules.forEach((r) => {
      const ys = column(r);
      expect(ys).toEqual([...ys].sort((a, b) => a - b));
      expect(ys[0]).toBeGreaterThan(r.y + r.h);
    });
  });

  it("leaves a dashed place under a rule that has no example", () => {
    const { rules, examples, gaps } = mapSpots(map([1, 0]));
    expect(examples).toHaveLength(1);
    expect(gaps).toHaveLength(1);
    expect(gaps[0].x).toBeGreaterThan(rules[1].x);
    expect(gaps[0].y).toBe(examples[0].y);
  });

  it("shows an empty map as the pattern to fill in", () => {
    const { story, rules, examples, questions, gaps } = mapSpots(map([]));
    expect([rules, examples, questions]).toEqual([[], [], []]);
    expect(gaps).toHaveLength(9);
    expect(story.w).toBeGreaterThan(0);
  });

  it("does not draw an example whose rule is gone", () => {
    const m = map([1]);
    m.examples.push({ id: "lost", ruleId: "deleted", text: "Nobody's" });
    expect(mapSpots(m).examples).toHaveLength(1);
  });

  it.each([
    ["an empty map", map([])],
    ["one rule", map([1])],
    ["the usual", map([2, 2, 3], ["open", "answered"])],
    ["a full one", map(Array(12).fill(10), asked(30))],
    ["more than a map may hold", map(Array(14).fill(25), asked(60))],
    ["only questions", map([], asked(12))],
  ])("keeps every card of %s apart and inside the frame", (_, m) => {
    const cards = all(m);
    expect(cards).toHaveLength(
      1 + m.rules.length + m.examples.length + m.questions.length + (m.rules.length ? 0 : 9)
    );
    expect(mapSpots(m).width).toBeLessThanOrEqual(MAP_W);
    cards.forEach((c, i) => {
      expect(Math.min(c.x, c.y, c.w, c.h)).toBeGreaterThan(0);
      expect(c.x + c.w).toBeLessThanOrEqual(mapSpots(m).width + 0.01);
      expect(c.y + c.h).toBeLessThanOrEqual(MAP_H);
      cards.slice(i + 1, i + 40).forEach((d) => expect(apart(c, d)).toBe(true));
    });
  });

  it("draws them as a decoration, with whole paths", () => {
    const { container } = render(<MapPicture map={map([2, 0, 7], asked(4))} />);
    const svg = container.querySelector("svg")!;
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg.outerHTML).not.toMatch(/NaN|undefined|Infinity/);
    // One frame to each card and none for the dashed place: 3 rules, 9 examples, 4 questions.
    const frames = Array.from(svg.querySelectorAll("g .ink-rule"), (p) => p.getAttribute("d")!);
    expect(frames.join("").match(/M/g)).toHaveLength(3 + 9 + 4);
  });
});

describe("the pictures on the page", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/example-mapping");
    vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  });
  const show = (m: ExampleMap) => {
    useWorkspaceStore.setState({ exampleMaps: [m], stories: [] });
    render(
      <TooltipProvider>
        <LiveAnnouncerProvider>
          <ExampleMappingClient />
        </LiveAnnouncerProvider>
      </TooltipProvider>
    );
  };
  const said = () =>
    within(screen.getByRole("list", { name: "What the map says" }))
      .queryAllByRole("listitem")
      .map((li) => li.querySelector("[data-ink]")?.getAttribute("data-ink") ?? null);

  it("gives each thing the map says its own picture", () => {
    show(map([5, 0, 1, 1, 1], ["open", "open", "open"], { verdict: "ready" }));
    expect(said()).toEqual([
      "map-not-ready",
      "map-too-big",
      "map-busy-rule",
      "map-no-example",
      "map-ready-unbacked",
    ]);
  });

  it("shows an empty map's sentence too, and leaves the ready one to Amr", () => {
    show(map([]));
    expect(said()).toEqual(["map-no-rules"]);
  });

  it("leaves the ready map to Amr", () => {
    show(map([1]));
    expect(screen.getByText(/it looks ready/)).toBeInTheDocument();
    expect(said()).toEqual([null]);
  });

  it("marks a question open, answered or dropped", () => {
    show(map([1], ["open", "answered", "dropped"]));
    const cards = within(screen.getByRole("list", { name: "Questions" })).getAllByRole("listitem");
    expect(cards.map((c) => c.querySelector("[data-question]")?.getAttribute("data-question")))
      // The answered one has the tick instead.
      .toEqual(["open", undefined, "dropped"]);
    expect(cards.map((c) => Boolean(c.querySelector("[data-chosen]")))).toEqual([
      false,
      true,
      false,
    ]);
    expect(within(cards[2]).getByRole("button", { name: /Question 3\. Edit/ })).toHaveClass(
      "line-through"
    );
    expect(within(cards[0]).getByRole("button", { name: /Question 1\. Edit/ })).not.toHaveClass(
      "line-through"
    );
  });

  it("keeps the words of the story card and the verdicts as they were", () => {
    show(map([2, 1], ["open"], { verdict: "split" }));
    // Counts stay next to their ink keys in separate spans on a narrow screen.
    expect(screen.getByText(/^Not in the backlog yet/, { selector: "p" })).toHaveTextContent(
      /^Not in the backlog yet · 2 rules, 3 examples, 1 open question · Split by rule$/
    );
    const verdicts = within(screen.getByRole("radiogroup", { name: "Verdict" }));
    expect(verdicts.getAllByRole("radio").map((r) => r.textContent)).toEqual([
      "Ready to build",
      "Split by rule",
      "Not yet",
      "Undecided",
    ]);
    expect(verdicts.getByRole("radio", { name: "Split by rule" })).toBeChecked();
  });
});
