/**
 * The generic workspace CRUDs judge a quarter a write sets: an OKR's
 * quarter and an epic's start and end are exactly one quarter ("2026 Q3",
 * "Q3 2026", "2026-Q3"), and a DORA sample's and a SPACE Pulse score's are
 * the dash form the scorecard and the pulses sort by ("2026-Q3"). A slip such as "2026 Q14", which readers
 * would take as 2026 Q1, or free text is refused on both transports with
 * nothing written. A stored quarter the write leaves alone isn't judged, so
 * a row saved before the check stays editable around.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverUpsertEntity: vi.fn(async () => {}),
    serverListEntities: vi.fn(async () => []),
    serverGetEntity: vi.fn(async () => null),
    serverGetUserStateBlob: vi.fn(async () => null),
  };
});

import { registry } from "@/lib/actions/registry";
import { makeContext } from "@/lib/actions/context";
import * as serverStore from "@/lib/actions/server-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type {
  DoraSample,
  DoraScorecard,
  Epic,
  EpicRoadmap,
  Okr,
  SpacePulse,
  SpaceScore,
  Workspace,
} from "@/lib/stores/workspace-types";
import "@/lib/actions/workspace";

const upsertEntity = vi.mocked(serverStore.serverUpsertEntity);
const getEntity = vi.mocked(serverStore.serverGetEntity);

type Doc = { id: string };

const action = (id: string) => {
  const a = registry.get(id);
  if (!a) throw new Error(`missing action ${id}`);
  return a;
};

/** A create both transports save, or both refuse with `refused` (nothing written). */
async function create(toolId: string, slice: keyof Workspace, entity: Doc, refused?: RegExp) {
  useWorkspaceStore.getState().resetWorkspace();
  upsertEntity.mockClear();
  const a = action(`${toolId}.create`);
  const params = a.paramsSchema.parse({ entity: structuredClone(entity) });
  const inTab = () => a.handler(structuredClone(params), makeContext("u", "agent"));
  const onServer = () => a.mcpHandler!(structuredClone(params), makeContext("u", "mcp"));
  if (refused) {
    await expect(inTab()).rejects.toThrow(refused);
    await expect(onServer()).rejects.toThrow(refused);
    expect(useWorkspaceStore.getState()[slice] ?? []).toEqual([]);
    expect(upsertEntity).not.toHaveBeenCalled();
  } else {
    await inTab();
    await onServer();
    expect(useWorkspaceStore.getState()[slice] as Doc[]).toHaveLength(1);
    expect(upsertEntity).toHaveBeenCalledTimes(1);
  }
}

/** An update of stored `doc` both transports save, or both refuse with `refused`. */
async function update(
  toolId: string,
  slice: keyof Workspace,
  doc: Doc,
  patch: Record<string, unknown>,
  refused?: RegExp
) {
  upsertEntity.mockClear();
  useWorkspaceStore.setState({ [slice]: [doc] } as Partial<Workspace>);
  const a = action(`${toolId}.update`);
  const inTab = () =>
    a.handler({ id: doc.id, patch: structuredClone(patch) }, makeContext("u", "agent"));
  const onServer = () => {
    getEntity.mockResolvedValueOnce(structuredClone(doc) as never);
    return a.mcpHandler!({ id: doc.id, patch: structuredClone(patch) }, makeContext("u", "mcp"));
  };
  if (refused) {
    await expect(inTab()).rejects.toThrow(refused);
    await expect(onServer()).rejects.toThrow(refused);
    expect(useWorkspaceStore.getState()[slice]).toEqual([doc]);
    expect(upsertEntity).not.toHaveBeenCalled();
    return null;
  }
  await inTab();
  await onServer();
  expect(upsertEntity).toHaveBeenCalledTimes(1);
  return {
    inTab: (useWorkspaceStore.getState()[slice] as Doc[]).find((d) => d.id === doc.id),
    onServer: upsertEntity.mock.calls[0][2] as Doc,
  };
}

beforeEach(() => {
  useWorkspaceStore.getState().resetWorkspace();
  getEntity.mockReset().mockResolvedValue(null);
});

describe("an OKR's quarter", () => {
  const okr = (quarter: string): Okr => ({
    id: "okr_q",
    objective: "Customers stay with us",
    quarter,
    keyResults: [],
  });

  it("a create takes exactly one quarter, in any of its spellings", async () => {
    for (const q of ["2026 Q3", "Q3 2026", "2026-Q3", "2026q3"])
      await create("workspace.okr", "okrs", okr(q));
  });

  it('a create with "2026 Q14", a five-digit year or free text is refused', async () => {
    for (const q of ["2026 Q14", "12026 Q3", "next spring", ""]) {
      await create(
        "workspace.okr",
        "okrs",
        okr(q),
        /quarter: .* isn't a quarter; .*Nothing was saved/
      );
    }
  });

  it("an update that sets a slip is refused; one that leaves a stored slip alone saves", async () => {
    await update(
      "workspace.okr",
      "okrs",
      okr("2026 Q3"),
      { quarter: "2026 Q14" },
      /isn't a quarter/
    );
    const saved = await update("workspace.okr", "okrs", okr("next spring"), {
      objective: "Renamed",
    });
    expect(saved?.inTab).toMatchObject({ objective: "Renamed", quarter: "next spring" });
    expect(saved?.onServer).toMatchObject({ objective: "Renamed", quarter: "next spring" });
    // Re-sending the stored slip (a row echoed from list) isn't judged either.
    await update("workspace.okr", "okrs", okr("next spring"), { quarter: "next spring" });
  });
});

describe("an epic's quarters", () => {
  const epic = (over: Partial<Epic> = {}): Epic => ({
    id: "ep1",
    title: "Checkout",
    startQuarter: "2026 Q3",
    endQuarter: "2026 Q4",
    progress: 0,
    ...over,
  });
  const roadmap = (...epics: Epic[]): EpicRoadmap => ({ id: "epicRoadmap:current", epics });

  it("a create takes epics whose quarters are exactly one each", async () => {
    await create(
      "workspace.epic_roadmap",
      "epicRoadmaps",
      roadmap(epic(), epic({ id: "ep2", startQuarter: "Q1 2027", endQuarter: "2027-Q2" }))
    );
  });

  it("a create with a slip in an epic's start or end is refused, naming it", async () => {
    await create(
      "workspace.epic_roadmap",
      "epicRoadmaps",
      roadmap(epic({ startQuarter: "2026 Q14" })),
      /epics ep1 startQuarter: "2026 Q14" isn't a quarter/
    );
    await create(
      "workspace.epic_roadmap",
      "epicRoadmaps",
      roadmap(epic({ endQuarter: "later" })),
      /epics ep1 endQuarter: "later" isn't a quarter/
    );
  });

  it("an update judges only the epics and quarters it sets", async () => {
    const legacy = epic({ startQuarter: "someday", endQuarter: "someday" });
    // The stored epic's quarters stay as they are; a new epic is judged.
    const saved = await update("workspace.epic_roadmap", "epicRoadmaps", roadmap(legacy), {
      epics: [{ ...legacy, title: "Checkout v2" }, epic({ id: "ep2" })],
    });
    expect((saved?.inTab as EpicRoadmap).epics.map((e) => e.startQuarter)).toEqual([
      "someday",
      "2026 Q3",
    ]);
    await update(
      "workspace.epic_roadmap",
      "epicRoadmaps",
      roadmap(legacy),
      { epics: [legacy, epic({ id: "ep2", endQuarter: "Q5 2026" })] },
      /epics ep2 endQuarter/
    );
    await update(
      "workspace.epic_roadmap",
      "epicRoadmaps",
      roadmap(epic()),
      { epics: [epic({ startQuarter: "2026 Q31" })] },
      /epics ep1 startQuarter/
    );
  });
});

describe("a DORA sample's quarter", () => {
  const sample = (quarter: string, id = "s1"): DoraSample => ({
    id,
    quarter,
    deployFreqPerWeek: 3,
    leadTimeHours: 30,
    changeFailRate: 0.1,
    mttrHours: 4,
  });
  const card = (...samples: DoraSample[]): DoraScorecard => ({
    id: "doraScorecard:current",
    samples,
  });

  it("is the dash form the scorecard sorts by", async () => {
    await create("workspace.dora_scorecard", "doraScorecards", card(sample("2026-Q3")));
    for (const q of ["2026 Q3", "Q3 2026", "2026-Q10", "2026-Q5"]) {
      await create(
        "workspace.dora_scorecard",
        "doraScorecards",
        card(sample(q)),
        /samples s1 quarter: .* isn't a quarter; write one such as "2026-Q3"/
      );
    }
  });

  it("an update judges a new or changed sample, never a stored one left alone", async () => {
    const stored = card(sample("2026 Q2"));
    const saved = await update("workspace.dora_scorecard", "doraScorecards", stored, {
      samples: [sample("2026 Q2"), sample("2026-Q3", "s2")],
    });
    expect((saved?.onServer as DoraScorecard).samples.map((s) => s.quarter)).toEqual([
      "2026 Q2",
      "2026-Q3",
    ]);
    await update(
      "workspace.dora_scorecard",
      "doraScorecards",
      stored,
      { samples: [sample("2026 Q3")] },
      /samples s1 quarter/
    );
  });
});

describe("a SPACE Pulse score's quarter", () => {
  const score = (quarter: string, id = "sc1"): SpaceScore => ({
    id,
    quarter,
    satisfaction: 4,
    performance: 4,
    activity: 3,
    communication: 4,
    efficiency: 3,
  });
  const pulse = (...scores: SpaceScore[]): SpacePulse => ({ id: "spacePulse_q", scores });

  it("is the dash form the pulses sort by", async () => {
    await create("workspace.space_pulse", "spacePulses", pulse(score("2026-Q3")));
    // Only the exact form, as for DORA samples: "2026-q3" is refused too.
    for (const q of ["2026-Q5", "2026 Q3", "Q3 2026", "2026-q3", "next spring"]) {
      await create(
        "workspace.space_pulse",
        "spacePulses",
        pulse(score(q)),
        /scores sc1 quarter: .* isn't a quarter; write one such as "2026-Q3"/
      );
    }
  });

  it("an update judges a new or changed score, never a stored one left alone", async () => {
    const stored = pulse(score("2026-Q5"));
    const saved = await update("workspace.space_pulse", "spacePulses", stored, {
      scores: [score("2026-Q5"), score("2026-Q3", "sc2")],
    });
    for (const doc of [saved?.inTab, saved?.onServer]) {
      expect((doc as SpacePulse).scores.map((s) => s.quarter)).toEqual(["2026-Q5", "2026-Q3"]);
    }
    await update(
      "workspace.space_pulse",
      "spacePulses",
      stored,
      { scores: [score("2026-Q6")] },
      /scores sc1 quarter: "2026-Q6"/
    );
    await update(
      "workspace.space_pulse",
      "spacePulses",
      pulse(score("2026-Q3")),
      { scores: [score("2026-Q3"), score("2026-Q5", "sc2")] },
      /scores sc2 quarter: "2026-Q5"/
    );
  });
});
