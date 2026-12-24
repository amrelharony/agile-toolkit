import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, configure, fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";

/**
 * Two clears within the eight seconds of an Undo: two toasts stand, and each
 * one's Undo brings back what its own clear took, whichever is pressed first.
 * One copy kept for both gave the older toast the newer clear's work, and the
 * first set of work could not be brought back.
 */

const undoes = vi.hoisted(() => [] as { label: string; revert: () => void }[]);
vi.mock("@/lib/utils/undoable", async (original) => ({
  ...(await original<object>()),
  undoable: (a: { label: string; apply: () => void; revert: () => void }) => {
    undoes.push(a);
    a.apply();
  },
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { DOD_DOC_ID } from "@/lib/stores/workspace-types";
import { DORA_DOC_ID } from "@/lib/dora/samples";
import { MATURITY_ID } from "@/lib/maturity/assessment";
import { usePickerStore } from "@/lib/picker/store";
import { SKILLS_MATRIX_ID } from "@/lib/skills/coverage";
import { useTeamMixerStore } from "@/lib/team-mixer/store";
import { WA_ID } from "@/lib/working-agreement/model";
import { DS_ID } from "@/app/(tools)/design-sprint/doc";
import { newDesignSprintPlan } from "@/lib/design-sprint/plan";
import { useRefinementStore } from "@/app/(tools)/refinement/store";
import { EMPTY_CONFIG, useReleasePlannerStore } from "@/app/(tools)/release-planner/store";
import { useWalkingSkeletonStore } from "@/app/(tools)/walking-skeleton/store";

const AT = "2026-10-01T09:00:00.000Z";
const ws = () => useWorkspaceStore.getState();
const setWs = (patch: object) => useWorkspaceStore.setState(patch);
const idsOf = (rows: readonly { id: string }[] | undefined) => (rows ?? []).map((r) => r.id);
const saved = (key: string) => JSON.parse(localStorage.getItem(key) ?? "[]");
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

interface Case {
  tool: string;
  page: () => Promise<ComponentType>;
  /** The page's button, and the one in its dialog. */
  buttons: [string, string];
  /** The work the first clear takes, there when the page opens. */
  first: () => void;
  /** The work the second one takes. */
  second: () => void;
  /** What is there now, by id. */
  now: () => string[];
  /** The ids after the first clear is undone, and after both are. */
  back?: [string[], string[]];
}

const scored = (framework: string) => (id: string) => () =>
  setWs({ prioritizations: [{ id, framework, title: `Row ${id}`, updatedAt: AT }] });
const scoredNow = () => idsOf(ws().prioritizations);

const CASES: Case[] = [
  {
    tool: "value-stream",
    page: async () =>
      (await import("@/app/(tools)/value-stream/value-stream-client")).ValueStreamClient,
    buttons: ["Clear the current state", "Clear stages"],
    ...(() => {
      const stage = (id: string) => () =>
        setWs({
          valueStreamStages: [
            { id, name: `Stage ${id}`, processTime: 1, leadTime: 2, completeAccurate: 90 },
          ],
        });
      return { first: stage("a"), second: stage("b") };
    })(),
    now: () => idsOf(ws().valueStreamStages),
  },
  {
    tool: "value-effort-matrix",
    page: async () =>
      (await import("@/app/(tools)/value-effort-matrix/value-effort-matrix-client"))
        .ValueEffortMatrixClient,
    buttons: ["Clear matrix", "Clear matrix"],
    first: scored("value-effort")("a"),
    second: scored("value-effort")("b"),
    now: scoredNow,
  },
  {
    tool: "kano-model",
    page: async () => (await import("@/app/(tools)/kano-model/kano-model-client")).KanoModelClient,
    buttons: ["Clear features", "Clear features"],
    first: scored("kano")("a"),
    second: scored("kano")("b"),
    now: scoredNow,
  },
  {
    tool: "eisenhower",
    page: async () => (await import("@/app/(tools)/eisenhower/eisenhower-client")).EisenhowerClient,
    buttons: ["Clear matrix", "Clear matrix"],
    first: scored("eisenhower")("a"),
    second: scored("eisenhower")("b"),
    now: scoredNow,
  },
  {
    tool: "parking-lot",
    page: async () =>
      (await import("@/app/(tools)/parking-lot/parking-lot-client")).ParkingLotClient,
    buttons: ["Clear decided points", "Clear points"],
    ...(() => {
      const point = (id: string) => () =>
        setWs({
          parkingLotItems: [
            { id, text: `Point ${id}`, status: "discussed", createdAt: AT, updatedAt: AT },
          ],
        });
      return { first: point("a"), second: point("b") };
    })(),
    now: () => idsOf(ws().parkingLotItems),
  },
  {
    tool: "dora-scorecard",
    page: async () =>
      (await import("@/app/(tools)/dora-scorecard/dora-scorecard-client")).DoraScorecardClient,
    buttons: ["Clear all samples", "Clear samples"],
    ...(() => {
      const sample = (id: string, quarter: string) => () =>
        setWs({
          doraScorecards: [
            {
              id: DORA_DOC_ID,
              samples: [
                {
                  id,
                  quarter,
                  deployFreqPerWeek: 5,
                  leadTimeHours: 24,
                  changeFailRate: 0.1,
                  mttrHours: 2,
                },
              ],
            },
          ],
        });
      return { first: sample("a", "2026-Q1"), second: sample("b", "2026-Q2") };
    })(),
    now: () => idsOf(ws().doraScorecards?.find((d) => d.id === DORA_DOC_ID)?.samples),
  },
  {
    tool: "stakeholder-map",
    page: async () =>
      (await import("@/app/(tools)/stakeholder-map/stakeholder-map-client")).StakeholderMapClient,
    buttons: ["Clear all", "Remove all"],
    first: () =>
      localStorage.setItem(
        "agile-toolkit:stakeholder-map",
        JSON.stringify([
          {
            id: "a",
            name: "a",
            interest: null,
            authority: null,
            currentSentiment: null,
            desiredSentiment: null,
          },
        ])
      ),
    second: () => {
      type(/^Stakeholder name/, "b");
      press("Add stakeholder");
    },
    now: () => saved("agile-toolkit:stakeholder-map").map((s: { name: string }) => s.name),
  },
  {
    tool: "one-on-one",
    page: async () => (await import("@/app/(tools)/one-on-one/one-on-one-client")).OneOnOneClient,
    buttons: ["Clear all", "Clear 1:1s"],
    first: () =>
      localStorage.setItem(
        "agile-toolkit:one-on-one",
        JSON.stringify([{ id: "a", manager: "Mia", report: "a", date: "2026-10-01", agenda: [] }])
      ),
    second: () => {
      type(/^Manager/, "Mona");
      type(/^Report/, "b");
      press("Start meeting");
    },
    now: () => saved("agile-toolkit:one-on-one").map((m: { report: string }) => m.report),
  },
  {
    tool: "onboarding-tracker",
    page: async () =>
      (await import("@/app/(tools)/onboarding-tracker/onboarding-tracker-client"))
        .OnboardingTrackerClient,
    buttons: ["Clear all", "Remove everyone"],
    first: () =>
      localStorage.setItem(
        "agile-toolkit:onboarding-tracker",
        JSON.stringify([{ id: "a", name: "a", startDate: "2026-10-01", milestones: [] }])
      ),
    second: () => {
      type(/^Name/, "b");
      press("Add onboardee");
    },
    now: () => saved("agile-toolkit:onboarding-tracker").map((p: { name: string }) => p.name),
  },
  {
    tool: "onboarding-tracker's milestones",
    page: async () =>
      (await import("@/app/(tools)/onboarding-tracker/onboarding-tracker-client"))
        .OnboardingTrackerClient,
    buttons: ["Use the built-ins", "Use the built-ins"],
    first: () =>
      localStorage.setItem(
        "agile-toolkit:onboarding-tracker:templates",
        JSON.stringify([{ id: "a", name: "a", targetDays: 5 }])
      ),
    second: () => {
      type("Milestone", "b");
      type("Target (days)", "21");
      press("Add milestone");
    },
    now: () =>
      (saved("agile-toolkit:onboarding-tracker:templates") ?? [])
        .map((t: { name: string }) => t.name)
        .filter((name: string) => name.length === 1),
  },
  {
    tool: "capacity-planner",
    page: async () =>
      (await import("@/app/(tools)/capacity-planner/capacity-planner-client"))
        .CapacityPlannerClient,
    buttons: ["Reset", "Reset plan"],
    ...(() => {
      const plan = (id: string) => () =>
        setWs({
          capacityPlans: [
            {
              id: "capacity-planner:current",
              members: [
                { id, name: `Dev ${id}`, role: "Developer", availability: 100, daysOff: 0 },
              ],
              config: {
                sprintDays: 10,
                ceremonyOverhead: 15,
                focusFactor: 0.8,
                hoursPerDay: 8,
                pointsCommitted: "",
              },
            },
          ],
        });
      return { first: plan("a"), second: plan("b") };
    })(),
    now: () => idsOf(ws().capacityPlans?.[0]?.members),
  },
  {
    tool: "skills-matrix",
    page: async () =>
      (await import("@/app/(tools)/skills-matrix/skills-matrix-client")).SkillsMatrixTool,
    buttons: ["Reset", "Reset matrix"],
    ...(() => {
      const skill = (id: string) => () =>
        setWs({
          skillsMatrices: [
            {
              id: SKILLS_MATRIX_ID,
              version: 2,
              members: [],
              skills: [{ id, name: `Skill ${id}` }],
              grid: {},
            },
          ],
        });
      return { first: skill("a"), second: skill("b") };
    })(),
    now: () => idsOf(ws().skillsMatrices?.[0]?.skills),
  },
  {
    tool: "maturity",
    page: async () => (await import("@/app/(tools)/maturity/maturity-client")).MaturityTool,
    buttons: ["Reset", "Reset assessment"],
    ...(() => {
      const check = (id: string, assessedAt: string) => () =>
        setWs({
          maturityAssessments: [
            {
              id: MATURITY_ID,
              scores: {},
              targetLevel: 4,
              history: [{ id, assessedAt, scores: { "technical-excellence": 3 } }],
            },
          ],
        });
      return { first: check("a", "2026-05-01"), second: check("b", "2026-06-01") };
    })(),
    now: () => idsOf(ws().maturityAssessments?.[0]?.history),
  },
  {
    tool: "refinement",
    page: async () => (await import("@/app/(tools)/refinement/refinement-client")).RefinementClient,
    buttons: ["Reset checklist", "Reset checklist"],
    ...(() => {
      const check = (id: string) => () =>
        useRefinementStore.setState({
          history: [
            {
              id,
              storyName: `Check ${id}`,
              date: "2026-10-10",
              checks: [],
              totalCriteria: 8,
              metCount: 6,
              passRate: 75,
            },
          ],
        });
      return { first: check("a"), second: check("b") };
    })(),
    now: () => idsOf(useRefinementStore.getState().history),
  },
  {
    tool: "meeting-audit",
    page: async () =>
      (await import("@/app/(tools)/meeting-audit/meeting-audit-client")).MeetingAuditClient,
    buttons: ["Start a new round", "Start a new round"],
    ...(() => {
      const rated = (question: string) => () =>
        setWs({
          meetingAudits: [
            {
              id: "m1",
              meeting: "Weekly sync",
              cadence: "weekly",
              minutes: 60,
              attendees: 6,
              purpose: "Share progress.",
              ratings: { [question]: 4 },
              createdAt: AT,
              updatedAt: AT,
            },
          ],
        });
      return { first: rated("outcome"), second: rated("purpose") };
    })(),
    now: () => Object.keys(ws().meetingAudits?.[0]?.ratings ?? {}),
    back: [["outcome"], ["outcome", "purpose"]],
  },
  {
    tool: "team-mixer",
    page: async () => (await import("@/app/(tools)/team-mixer/team-mixer-client")).TeamMixerClient,
    buttons: ["Reset", "Reset Team Mixer"],
    first: () => useTeamMixerStore.setState({ people: [{ id: "a", name: "Ana" }] }),
    second: () => useTeamMixerStore.setState({ people: [{ id: "b", name: "Ben" }] }),
    now: () => idsOf(useTeamMixerStore.getState().people),
  },
  {
    tool: "walking-skeleton",
    page: async () =>
      (await import("@/app/(tools)/walking-skeleton/walking-skeleton-client"))
        .WalkingSkeletonClient,
    buttons: ["Clear", "Clear skeleton"],
    ...(() => {
      const step = (id: string) => () =>
        useWalkingSkeletonStore.setState({
          steps: [{ id, text: `Step ${id}`, layer: "ui", done: false }] as never,
        });
      return { first: step("a"), second: step("b") };
    })(),
    now: () => idsOf(useWalkingSkeletonStore.getState().steps),
  },
  {
    tool: "team-time",
    page: async () => (await import("@/app/(tools)/team-time/team-time-client")).TeamTimeClient,
    buttons: ["Clear Team Time", "Clear Team Time"],
    ...(() => {
      const person = (id: string) => () =>
        setWs({
          teamTimePeople: [
            {
              id,
              name: `Person ${id}`,
              timeZone: "Africa/Cairo",
              start: "09:00",
              end: "17:00",
              workingDays: [0, 1, 2, 3, 4],
              updatedAt: AT,
            },
          ],
        });
      return { first: person("a"), second: person("b") };
    })(),
    now: () => idsOf(ws().teamTimePeople),
  },
  {
    tool: "working-agreement",
    page: async () =>
      (await import("@/app/(tools)/working-agreement/working-agreement-client"))
        .WorkingAgreementClient,
    buttons: ["Clear the charter", "Clear charter"],
    ...(() => {
      const rule = (id: string) => () =>
        setWs({
          workingAgreements: [
            { id: WA_ID, rules: [{ id, category: "work", text: `Rule ${id}`, agreedBy: [] }] },
          ],
        });
      return { first: rule("a"), second: rule("b") };
    })(),
    now: () => idsOf(ws().workingAgreements?.[0]?.rules),
  },
  {
    tool: "release-planner",
    page: async () =>
      (await import("@/app/(tools)/release-planner/release-planner-client")).ReleasePlannerClient,
    buttons: ["Reset", "Reset planner"],
    first: () => useReleasePlannerStore.setState({ config: { ...EMPTY_CONFIG, backlogSize: 120 } }),
    second: () =>
      useReleasePlannerStore.setState({ config: { ...EMPTY_CONFIG, scopeChangePct: 15 } }),
    now: () => {
      const { backlogSize, scopeChangePct } = useReleasePlannerStore.getState().config;
      return [...(backlogSize === 120 ? ["a"] : []), ...(scopeChangePct === 15 ? ["b"] : [])];
    },
  },
  {
    tool: "dod-builder",
    page: async () =>
      (await import("@/app/(tools)/dod-builder/dod-builder-client")).DodBuilderClient,
    buttons: ["Clear the criteria", "Clear criteria"],
    ...(() => {
      const item = (id: string) => () =>
        setWs({
          definitionsOfDone: [
            {
              id: DOD_DOC_ID,
              history: [],
              items: [{ id, label: `Criterion ${id}`, category: "testing", required: true }],
            },
          ],
        });
      return { first: item("a"), second: item("b") };
    })(),
    now: () => idsOf(ws().definitionsOfDone?.[0]?.items),
  },
  {
    tool: "nps-csat",
    page: async () => (await import("@/app/(tools)/nps-csat/nps-csat-client")).NpsCsatClient,
    buttons: ["Clear all", "Clear responses"],
    ...(() => {
      const answer = (id: string) => () =>
        setWs({ npsResponses: [{ id, kind: "nps", date: "2026-10-01", score: 9 }] });
      return { first: answer("a"), second: answer("b") };
    })(),
    now: () => idsOf(ws().npsResponses),
  },
  {
    tool: "picker",
    page: async () => (await import("@/app/(tools)/picker/picker-client")).PickerClient,
    buttons: ["Reset the Picker", "Reset Picker"],
    first: () => usePickerStore.setState({ shortlist: ["a"] }),
    second: () => usePickerStore.setState({ shortlist: ["b"] }),
    now: () => usePickerStore.getState().shortlist,
  },
  {
    // One plan at a time: the second Undo leaves the first plan where it is.
    tool: "design-sprint",
    page: async () =>
      (await import("@/app/(tools)/design-sprint/design-sprint-client")).DesignSprintClient,
    buttons: ["Reset", "Reset sprint"],
    ...(() => {
      const plan = (id: string) => () =>
        setWs({
          designSprints: [
            {
              id: DS_ID,
              sprint: newDesignSprintPlan(
                { name: `Sprint ${id}`, startDate: "2026-10-19" },
                { id, newId: () => crypto.randomUUID() }
              ),
            },
          ],
        });
      return { first: plan("a"), second: plan("b") };
    })(),
    now: () => idsOf([ws().designSprints?.[0]?.sprint ?? { id: "none" }]),
    back: [["a"], ["a"]],
  },
];

beforeEach(() => {
  undoes.length = 0;
  localStorage.clear();
  useWorkspaceStore.setState(useWorkspaceStore.getInitialState(), true);
});
afterEach(cleanup);

// Each case loads a whole tool, which takes a busy machine a while.
configure({ asyncUtilTimeout: 20_000 });

describe("cleared twice within an Undo", { timeout: 60_000 }, () => {
  it.each(CASES)("$tool brings back what each clear took", async (c) => {
    const Page = await c.page();
    c.first();
    const before = c.now();
    render(
      <LiveAnnouncerProvider>
        <TooltipProvider>
          <Page />
        </TooltipProvider>
      </LiveAnnouncerProvider>
    );
    const clear = async () => {
      fireEvent.click(await screen.findByRole("button", { name: c.buttons[0] }));
      fireEvent.click(
        within(screen.getByRole("dialog")).getByRole("button", { name: c.buttons[1] })
      );
    };
    const taken = undoes.length;
    await clear();
    act(() => c.second());
    await clear();
    const [first, second] = undoes.slice(taken).filter((u) => u.label === undoes.at(-1)!.label);
    const [one, both] = c.back ?? [before, ["a", "b"]];
    act(() => first.revert());
    expect(c.now()).toEqual(one);
    act(() => second.revert());
    expect([...c.now()].sort()).toEqual(both);
  });
});
