import { exampleId } from "@/components/tool-frame/example-data";
import type { AdkarDoc } from "@/lib/stores/workspace-types";
import { ADKAR_DOC_ID } from "@/lib/adkar/model";
import { addDays } from "@/lib/flow/days";
import { todayIso } from "@/lib/sprints/series";

/** The example in memory: a doc with three initiatives. */
export interface AdkarExample {
  doc: AdkarDoc;
}

/**
 * Three changes a platform team is rolling out, with dated history from
 * their start dates: trunk-based development is at Ability but Support's
 * barrier is still Desire (it moved past them), the new incident process
 * is held at Knowledge for the on-call group, and the design system is in
 * Reinforcement with every group above 3. One step back is in the history.
 * Trunk-based development also has its lenses: a Kotter check with three
 * steps done and one partly, Lean Change insights, two options and two
 * experiments (one past its look-back day), and Support's change curve.
 *
 * Everything carries `example-` ids and stays in the page's memory: the
 * agent and the next steps never see it.
 */
export function buildExample(now: Date = new Date()): AdkarExample {
  const today = todayIso(now);
  const day = (n: number) => addDays(today, -n) ?? today;
  return {
    doc: {
      id: ADKAR_DOC_ID,
      initiatives: [
        {
          id: exampleId("adkar-trunk"),
          name: "Trunk-based development",
          owner: "Priya",
          startDate: day(75),
          description: "Short-lived branches and feature flags instead of release branches.",
          currentStage: "ability",
          stageHistory: [
            { stage: "awareness", enteredAt: day(75) },
            { stage: "desire", enteredAt: day(61) },
            { stage: "knowledge", enteredAt: day(40) },
            { stage: "ability", enteredAt: day(12) },
          ],
          groups: [
            {
              id: exampleId("adkar-trunk-devs"),
              name: "Developers",
              scores: { awareness: 5, desire: 4, knowledge: 4, ability: 3 },
              assessedAt: day(5),
            },
            {
              id: exampleId("adkar-trunk-support"),
              name: "Support",
              scores: { awareness: 4, desire: 2 },
              assessedAt: day(5),
              note: "Worried about more incidents during rollout",
              // The change curve: from pushing back to frustrated to trying it out.
              curve: [
                {
                  id: exampleId("adkar-curve-1"),
                  stage: "resisting",
                  on: day(40),
                  source: "typed",
                },
                {
                  id: exampleId("adkar-curve-2"),
                  stage: "frustrated",
                  on: day(20),
                  source: "room",
                  counts: [0, 1, 4, 1, 0, 0, 0],
                  answers: 6,
                },
                { id: exampleId("adkar-curve-3"), stage: "trying", on: day(6), source: "typed" },
              ],
            },
          ],
          // How the change is led: three steps done, one partly.
          kotter: {
            urgency: {
              status: "done",
              note: "Release-branch merge pain shown at the review",
              on: day(60),
            },
            coalition: { status: "done", on: day(55) },
            vision: { status: "done", note: "One sentence: ship small, ship often", on: day(50) },
            volunteers: {
              status: "partly",
              note: "Two teams said yes, Support hasn't",
              on: day(20),
            },
          },
          leanChange: {
            insights: [
              {
                id: exampleId("adkar-insight-1"),
                text: "Support worries that more releases mean more incidents.",
                on: day(30),
              },
              {
                id: exampleId("adkar-insight-2"),
                text: "Developers like smaller pull requests once they try them.",
                on: day(25),
              },
              {
                id: exampleId("adkar-insight-3"),
                text: "Feature flags are new to most of the team.",
                on: day(18),
              },
            ],
            options: [
              {
                id: exampleId("adkar-option-1"),
                text: "Start with one service and grow from there",
                value: 4,
                cost: 2,
              },
              {
                id: exampleId("adkar-option-2"),
                text: "Show Support the incident numbers every week",
                value: 3,
                cost: 1,
              },
            ],
            experiments: [
              {
                id: exampleId("adkar-experiment-1"),
                text: "Feature flags on the billing service for two weeks",
                optionId: exampleId("adkar-option-1"),
                expect: "Rollbacks take minutes, not hours",
                stage: "review",
                startedOn: day(24),
                reviewOn: day(4),
              },
              {
                id: exampleId("adkar-experiment-2"),
                text: "Support joins one release review a week",
                optionId: exampleId("adkar-option-2"),
                expect: "Support asks fewer questions after releases",
                stage: "introduce",
                startedOn: day(10),
                reviewOn: day(-4),
              },
            ],
          },
        },
        {
          id: exampleId("adkar-incidents"),
          name: "New incident process",
          owner: "Sam",
          startDate: day(50),
          currentStage: "knowledge",
          stageHistory: [
            { stage: "awareness", enteredAt: day(50) },
            { stage: "desire", enteredAt: day(38) },
            { stage: "knowledge", enteredAt: day(30) },
            { stage: "desire", enteredAt: day(24) },
            { stage: "knowledge", enteredAt: day(14) },
          ],
          groups: [
            {
              id: exampleId("adkar-incidents-oncall"),
              name: "On-call engineers",
              scores: { awareness: 5, desire: 4, knowledge: 2 },
              assessedAt: day(3),
            },
          ],
        },
        {
          id: exampleId("adkar-design"),
          name: "Shared design system",
          owner: "Alex",
          startDate: day(150),
          currentStage: "reinforcement",
          stageHistory: [
            { stage: "awareness", enteredAt: day(150) },
            { stage: "desire", enteredAt: day(130) },
            { stage: "knowledge", enteredAt: day(100) },
            { stage: "ability", enteredAt: day(70) },
            { stage: "reinforcement", enteredAt: day(35) },
          ],
          groups: [
            {
              id: exampleId("adkar-design-web"),
              name: "Web team",
              scores: { awareness: 5, desire: 5, knowledge: 4, ability: 4, reinforcement: 4 },
              assessedAt: day(20),
            },
          ],
        },
      ],
    },
  };
}
