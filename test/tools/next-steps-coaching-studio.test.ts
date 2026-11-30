/**
 * Coaching Studio's next steps (lib/coaching/next-steps.ts, through its
 * lazy rule): an agreed agreement whose review day has come; actions in
 * open sessions past their date, from the session holding the oldest;
 * your own stance readings with none in the last 30 days. Examples never
 * count, and malformed rows are read through the readers.
 */

import { beforeAll, describe, expect, it } from "vitest";
import { coachingSteps } from "@/lib/coaching/next-steps";
import { getNextStepRule, loadNextStepRule } from "@/lib/tools/next-steps";
import {
  emptyWorkspace,
  type CoachingAgreement,
  type CoachingSession,
  type StanceReading,
  type Workspace,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";

const AT = "2026-11-01T09:00:00.000Z";
const TODAY = "2026-12-01";

const session = (over: Partial<CoachingSession> = {}): CoachingSession => ({
  id: "csession_1",
  model: "grow",
  title: "T",
  self: false,
  who: "Noor",
  date: "2026-11-01",
  sections: {},
  status: "open",
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const agreement = (over: Partial<CoachingAgreement> = {}): CoachingAgreement => ({
  id: "cagree_1",
  title: "T",
  parties: [
    { role: "coach", name: "Me", agreedAt: AT },
    { role: "coachee", name: "Noor", agreedAt: AT },
  ],
  sections: {},
  reviewOn: "2026-11-30",
  reviews: [],
  status: "agreed",
  agreedAt: AT,
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const reading = (over: Partial<StanceReading> = {}): StanceReading => ({
  id: "stance_1",
  date: "2026-10-20",
  source: "self",
  points: { coach: 20 },
  createdAt: AT,
  ...over,
});

const ids = (s: Parameters<typeof coachingSteps>[0], today = TODAY) =>
  coachingSteps(s, today).map((x) => x.id);
const none = { sessions: undefined, agreements: undefined, readings: undefined };

describe("coachingSteps", () => {
  it("gives nothing for an empty workspace, or before today is known", () => {
    expect(coachingSteps(none, TODAY)).toEqual([]);
    expect(coachingSteps({ ...none, agreements: [agreement()] }, "")).toEqual([]);
  });

  it("asks to review an agreed agreement whose review day has come, opening it", () => {
    const [step] = coachingSteps({ ...none, agreements: [agreement()] }, TODAY);
    expect(step).toMatchObject({
      id: "coaching-studio-review",
      label: "Review your coaching agreement",
      href: "/coaching-studio?tab=agreements&agreement=cagree_1",
    });
    expect(ids({ ...none, agreements: [agreement({ reviewOn: "2026-12-02" })] })).toEqual([]);
    expect(ids({ ...none, agreements: [agreement({ status: "draft" })] })).toEqual([]);
    expect(
      ids({ ...none, agreements: [agreement({ reviews: [{ at: "2026-11-30T10:00:00.000Z" }] })] })
    ).toEqual([]);
    expect(ids({ ...none, agreements: [agreement({ id: exampleId("a") })] })).toEqual([]);
  });

  it("counts actions past their date in open sessions, from the session with the oldest", () => {
    const steps = coachingSteps(
      {
        ...none,
        sessions: [
          session({ sections: { will: [{ id: "a", text: "A", due: "2026-11-25" }] } }),
          session({
            id: "csession_2",
            model: "oskar",
            sections: {
              action: [
                { id: "b", text: "B", due: "2026-11-20" },
                { id: "c", text: "C", due: "2026-12-05" },
              ],
              // Not the action step: never counted.
              outcome: [{ id: "d", text: "D", due: "2026-11-01" } as never],
            },
          }),
          session({
            id: "csession_3",
            status: "done",
            sections: { will: [{ id: "e", text: "E", due: "2026-11-02" }] },
          }),
          session({
            id: exampleId("s"),
            sections: { will: [{ id: "f", text: "F", due: "2026-11-02" }] },
          }),
        ],
      },
      TODAY
    );
    expect(steps).toEqual([
      {
        id: "coaching-studio-overdue",
        label: "Check in on 2 coaching actions past their date",
        detail: "Ask how they went, or give them a new date.",
        href: "/coaching-studio?session=csession_2",
      },
    ]);
    expect(
      coachingSteps(
        {
          ...none,
          sessions: [session({ sections: { will: [{ id: "a", text: "A", due: "2026-11-25" }] } })],
        },
        TODAY
      )[0].label
    ).toBe("Check in on 1 coaching action past its date");
  });

  it("asks for this month's reading once your own readings are all older than 30 days", () => {
    expect(ids({ ...none, readings: [reading()] })).toEqual(["coaching-studio-stances"]);
    expect(
      ids({ ...none, readings: [reading(), reading({ id: "stance_2", date: "2026-11-15" })] })
    ).toEqual([]);
    // A team round isn't your own reading, and an example never counts.
    expect(
      ids({ ...none, readings: [reading({ source: "team", points: { coach: 9 }, answers: 3 })] })
    ).toEqual([]);
    expect(ids({ ...none, readings: [reading({ id: exampleId("r") })] })).toEqual([]);
    // A self reading that doesn't add up to 20 doesn't read.
    expect(ids({ ...none, readings: [reading({ points: { coach: 3 } })] })).toEqual([]);
    expect(coachingSteps({ ...none, readings: [reading()] }, TODAY)[0].href).toBe(
      "/coaching-studio?tab=stances"
    );
  });

  it("orders the steps review, actions, stances", () => {
    expect(
      ids({
        sessions: [session({ sections: { will: [{ id: "a", text: "A", due: "2026-11-25" }] } })],
        agreements: [agreement()],
        readings: [reading()],
      })
    ).toEqual(["coaching-studio-review", "coaching-studio-overdue", "coaching-studio-stances"]);
  });
});

describe("the coaching-studio rule", () => {
  beforeAll(() => loadNextStepRule("coaching-studio"));

  it("reads the workspace through the lazy rule", () => {
    const rule = getNextStepRule("coaching-studio")!;
    const ws = {
      ...emptyWorkspace,
      coachingAgreements: [agreement({ reviewOn: "2000-01-01" })],
    } as Workspace;
    expect(rule.steps(rule.select(ws)).map((s) => s.id)).toEqual(["coaching-studio-review"]);
  });
});
