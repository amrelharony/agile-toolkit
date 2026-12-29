import type { ReactNode } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { addDays } from "@/lib/flow/days";
import { flagStaleness } from "@/lib/flags/model";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { FeatureFlag } from "@/lib/stores/workspace-types";
import { todayLocalISO } from "@/lib/utils/formatters";

/** What the Feature Flag Tracker draws: the flag's state on its pole, and its age on a line. */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/app/(tools)/feature-flag-tracker/charts", () => ({
  FlagAgeChart: () => null,
  FlagSurvivalChart: () => null,
}));

import { FeatureFlagTrackerClient } from "@/app/(tools)/feature-flag-tracker/feature-flag-tracker-client";
import { AgeLine, ageOnLine, flagDrawing } from "@/app/(tools)/feature-flag-tracker/flag-art";

const TODAY = todayLocalISO();
const on = (n: number) => addDays(TODAY, n) as string;
const flag = (over: Partial<FeatureFlag> = {}): FeatureFlag => ({
  id: "f1",
  name: "checkout_v2",
  status: "on",
  purpose: "rollout",
  createdAt: on(-20),
  ...over,
});
const lineOf = (f: FeatureFlag) => ageOnLine(f, flagStaleness(f, TODAY));

describe("the flag on its pole", () => {
  it.each([
    ["on", false, "flag-flying-experiment"],
    ["on", true, "flag-frayed-experiment"],
    ["off", false, "flag-hanging-experiment"],
    ["off", true, "flag-hanging-frayed-experiment"],
    ["retired", false, "flag-folded-experiment"],
  ] as const)("%s, stale: %s", (status, stale, name) => {
    expect(flagDrawing({ status, purpose: "experiment" }, stale).name).toBe(name);
  });
});

describe("a flag's age on a line", () => {
  it("counts from the created day to the day that decides: the team's, else its purpose's", () => {
    expect(lineOf(flag())).toMatchObject({ age: 20, due: 30, by: "purpose" });
    expect(lineOf(flag({ removeBy: on(5) }))).toMatchObject({ age: 20, due: 25, by: "team" });
    expect(lineOf(flag({ purpose: "permission" }))).toMatchObject({ age: 20, due: null });
    expect(lineOf(flag({ purpose: "kill_switch", removeBy: on(5) }))).toMatchObject({ due: null });
  });

  it("is left out where there is nothing to count", () => {
    expect(lineOf(flag({ createdAt: "" }))).toBeNull();
    expect(lineOf(flag({ createdAt: "", removeBy: on(-4) }))).toBeNull();
    expect(lineOf(flag({ status: "retired", retiredAt: TODAY }))).toBeNull();
  });

  const drawn = (f: FeatureFlag) => {
    const line = lineOf(f)!;
    const { container } = render(<AgeLine line={line} />);
    const fills = Array.from(container.querySelectorAll<HTMLElement>(".meter-fill"));
    const pole = container.querySelector<SVGElement>(".meter + div > svg");
    return {
      days: fills.map((el) => Math.round((parseFloat(el.style.width) / 100) * line.span * 10) / 10),
      late: fills[1]?.classList.contains("bg-warning") ?? false,
      pole: pole && Math.round(parseFloat(pole.style.left.replace("calc(", "")) * line.span) / 100,
      sign: container.querySelector('[data-due="purpose"]') !== null,
      open: container.querySelector("[data-open]") !== null,
    };
  };

  it.each([
    ["created today", flag({ createdAt: TODAY }), [0], 30],
    ["on its way", flag(), [20], 30],
    ["on its last day", flag({ createdAt: on(-30) }), [30], 30],
    ["a day over", flag({ createdAt: on(-31) }), [30, 1], 30],
    ["years over", flag({ createdAt: on(-1100) }), [30, 1070], 30],
    ["due before it began", flag({ removeBy: on(-20) }), [0, 20], 0],
  ])("fills to today and stands the pole on the day: %s", (_, f, days, pole) => {
    const line = drawn(f);
    expect(line).toMatchObject({ days, pole, late: days.length > 1, open: false });
    expect(line.sign).toBe(!f.removeBy);
  });

  it("leaves the tube open for a flag that may stay", () => {
    expect(drawn(flag({ purpose: "kill_switch", createdAt: on(-400) }))).toEqual({
      days: [400],
      late: false,
      pole: null,
      sign: false,
      open: true,
    });
  });
});

describe("the page", () => {
  beforeEach(() => {
    useWorkspaceStore.setState({ featureFlags: [] });
    window.localStorage.clear();
  });
  const renderPage = () =>
    render(
      <LiveAnnouncerProvider>
        <TooltipProvider>
          <FeatureFlagTrackerClient />
        </TooltipProvider>
      </LiveAnnouncerProvider>
    );

  it("lowers and raises the flag with its switch, and folds it once retired", () => {
    useWorkspaceStore.setState({ featureFlags: [flag({ createdAt: on(-40) })] });
    renderPage();
    const card = () => screen.getByRole("article", { name: "checkout_v2" });
    const picture = () => card().querySelector<SVGElement>("svg[data-ink]")!.dataset.ink;
    expect(picture()).toBe("flag-frayed-rollout");
    fireEvent.click(within(card()).getByRole("radio", { name: "Off" }));
    expect(picture()).toBe("flag-hanging-frayed-rollout");
    fireEvent.click(within(card()).getByRole("radio", { name: "On" }));
    expect(picture()).toBe("flag-frayed-rollout");
    fireEvent.click(within(card()).getByRole("button", { name: "Retire checkout_v2" }));
    fireEvent.click(within(card()).getByRole("button", { name: "Retire flag" }));
    expect(picture()).toBe("flag-folded-rollout");
    expect(card().querySelector("[data-age-line]")).toBeNull();
  });

  it("prints each purpose's meaning on its tile, and says the chosen one's to a screen reader still", () => {
    renderPage();
    const group = screen.getByRole("radiogroup", { name: "Purpose" });
    const line = group.nextElementSibling!;
    expect(line).toHaveTextContent("What is the flag for?");
    expect(group.querySelectorAll('[aria-hidden="true"].text-xs')).toHaveLength(4);
    fireEvent.click(within(group).getByRole("radio", { name: "Kill switch" }));
    expect(line).toHaveTextContent(/^Turns a feature off in an incident\./);
    expect(line.closest('[aria-hidden="true"]')).toBeNull();
  });
});
