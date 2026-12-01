/**
 * The Management Kit's next steps, through its lazy rule: agreed levels
 * past their check-again day, a board with a round in whose areas aren't
 * all agreed, and an agreed team value set with no line live in the
 * Working Agreement. Example rows never count, and a malformed row neither
 * crashes nor counts.
 */

import { beforeAll, describe, expect, it } from "vitest";
import { getNextStepRule, loadNextStepRule, type NextStep } from "@/lib/tools/next-steps";
import {
  WORKING_AGREEMENT_ID,
  emptyWorkspace,
  type DelegationArea,
  type DelegationBoard,
  type TeamValueSet,
  type WorkingAgreement,
  type Workspace,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";
import { managementKitSteps } from "@/lib/management-kit/next-step";

const AT = "2026-11-20T09:00:00.000Z";
const round = { at: AT, source: "room" as const, responses: 5, counts: [0, 0, 1, 3, 1, 0, 0] };

const steps = (ws: Partial<Workspace>): NextStep[] => {
  const rule = getNextStepRule("management-kit")!;
  return rule.steps(rule.select({ ...emptyWorkspace, ...ws } as Workspace));
};

const area = (id: string, over: Partial<DelegationArea> = {}): DelegationArea => ({
  id,
  text: `Area ${id}`,
  ...over,
});
const board = (id: string, areas: DelegationArea[], title = "Checkout"): DelegationBoard => ({
  id,
  title,
  leader: "Manager",
  team: "Team",
  areas,
  createdAt: AT,
  updatedAt: AT,
});

beforeAll(async () => {
  await loadNextStepRule("management-kit");
});

describe("management-kit next steps", () => {
  it("has none with no boards, or with only the example", () => {
    expect(steps({})).toEqual([]);
    const ex = board(exampleId("dlg"), [
      area("a1", { level: 5, reviewBy: "2020-01-01" }),
      area("a2", { lastRound: round }),
    ]);
    expect(managementKitSteps({ boards: [ex], sets: [], agreements: [] }, "2026-12-01")).toEqual(
      []
    );
  });

  it("asks to check levels whose day has passed, on the board with the most", () => {
    const due = (id: string) => area(id, { level: 5, agreedAt: AT, reviewBy: "2026-11-30" });
    const s = managementKitSteps(
      {
        boards: [
          board("dlg_a", [due("a1")], "Payments"),
          board("dlg_b", [due("b1"), due("b2"), area("b3", { level: 2 })], "Checkout"),
        ],
        sets: [],
        agreements: [],
      },
      "2026-12-01"
    );
    expect(s).toEqual([
      {
        id: "management-kit-check-again",
        label: "Check the delegation levels again",
        detail: "2 areas on Checkout were due for a check.",
        href: "/management-kit?doc=dlg_b",
      },
    ]);
    // Not yet due on the day itself, and never without a day.
    expect(
      managementKitSteps(
        { boards: [board("dlg_a", [due("a1")])], sets: [], agreements: [] },
        "2026-11-30"
      )
    ).toEqual([]);
    expect(
      managementKitSteps({ boards: [board("dlg_a", [due("a1")])], sets: [], agreements: [] }, "")
    ).toEqual([]);
  });

  it("asks to agree levels once a round is in and some areas still have none", () => {
    const s = steps({
      delegationBoards: [
        board("dlg_a", [area("a1", { lastRound: round }), area("a2"), area("a3", { level: 4 })]),
        board("dlg_b", [area("b1"), area("b2")]),
      ],
    });
    expect(s).toEqual([
      {
        id: "management-kit-agree-levels",
        label: "Agree a level for each decision area",
        detail: "2 areas on Checkout have no agreed level yet.",
        href: "/management-kit?doc=dlg_a",
      },
    ]);
    const one = steps({
      delegationBoards: [board("dlg_a", [area("a1", { lastRound: round })])],
    });
    expect(one[0].detail).toBe("1 area on Checkout has no agreed level yet.");
    // Every area agreed: nothing to agree.
    expect(
      steps({ delegationBoards: [board("dlg_a", [area("a1", { level: 3, lastRound: round })])] })
    ).toEqual([]);
  });

  it("reads rows through the reader: a malformed row neither crashes nor counts", () => {
    expect(
      steps({
        delegationBoards: [
          null,
          { id: 5 },
          { id: "dlg_x", areas: "nope" },
        ] as unknown as DelegationBoard[],
      })
    ).toEqual([]);
  });
});

describe("management-kit next steps: the team's values", () => {
  const set = (id: string, over: Partial<TeamValueSet> = {}): TeamValueSet => ({
    id,
    title: "What we work by",
    date: "2026-11-20",
    shortlist: ["openness", "focus"],
    agreed: ["openness"],
    agreedAt: AT,
    createdAt: AT,
    updatedAt: AT,
    ...over,
  });
  const sent = (target: string) => [{ route: "agreement-rule" as const, targetId: target, at: AT }];
  const agreement = (ids: string[]) =>
    ({
      id: WORKING_AGREEMENT_ID,
      rules: ids.map((id) => ({
        id,
        category: "other",
        text: `Rule ${id}`,
        agreedBy: [],
        consent: [],
      })),
    }) as unknown as WorkingAgreement;
  const step = {
    id: "management-kit-values-to-agreement",
    label: "Turn your team values into working agreements",
    detail: "What we work by: send what each value looks like to the Working Agreement.",
    href: "/management-kit?doc=tvs_a",
  };

  it("asks to turn agreed values into working agreements while no line is in it", () => {
    expect(steps({ teamValueSets: [set("tvs_a")] })).toEqual([step]);
    // A line whose rule was deleted since doesn't count.
    const gone = set("tvs_a", {
      lines: [
        { id: "l1", valueId: "openness", text: "We share early.", sentTo: sent("rule_gone") },
      ],
    });
    expect(steps({ teamValueSets: [gone], workingAgreements: [agreement(["rule_1"])] })).toEqual([
      step,
    ]);
  });

  it("stays quiet once a line's rule is in the agreement, for a draft set, or an example", () => {
    const live = set("tvs_a", {
      lines: [{ id: "l1", valueId: "openness", text: "We share early.", sentTo: sent("rule_1") }],
    });
    expect(steps({ teamValueSets: [live], workingAgreements: [agreement(["rule_1"])] })).toEqual(
      []
    );
    expect(steps({ teamValueSets: [set("tvs_a", { agreed: [] })] })).toEqual([]);
    expect(steps({ teamValueSets: [set(exampleId("tvs"))] })).toEqual([]);
    expect(steps({ teamValueSets: [null, { id: 3 }] as unknown as TeamValueSet[] })).toEqual([]);
  });

  it("names the newest agreed set when several wait", () => {
    const older = set("tvs_old", { agreedAt: "2026-10-01T09:00:00.000Z", title: "Old" });
    const s = steps({ teamValueSets: [older, set("tvs_a")] });
    expect(s).toEqual([step]);
  });
});
