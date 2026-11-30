// @vitest-environment node
/**
 * The assessment catalog (lib/assessments/catalog and catalog.server):
 * each meta equals its loaded instrument, every instrument passes the
 * engine's rules and fits a live round, both catalogs hold the same ids,
 * and every tool a band may suggest is real. New instruments join every
 * case here by their catalog lines alone.
 */

import { describe, expect, it } from "vitest";
import { PSYCH_SAFETY_QUESTIONS } from "@/lib/psych-safety/instrument";
import { VOTE_LIMITS, questionnaireProblem } from "@/lib/realtime/vote-room/protocol";
import { isWithinJsonSize } from "@/lib/realtime/sanitize";
import { getToolById } from "@/lib/constants/tools";
import { ASSESSMENT_TOOL_IDS } from "@/lib/stores/workspace-types";
import {
  ASSESSMENT_CATALOG,
  instrumentMeta,
  instrumentsFor,
  loadInstrument,
  loadableInstrumentIds,
} from "@/lib/assessments/catalog";
import { INSTRUMENTS, serverInstrument } from "@/lib/assessments/catalog.server";
import {
  ASSESSMENT_WIRE_MAX,
  instrumentProblems,
  metaOf,
  questionnaireOf,
} from "@/lib/assessments/instrument";
import { ASSESSMENT_NEXT_TOOLS } from "@/lib/assessments/next-tools";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { stateBody } from "../realtime/vote-room-fixtures";
import { sampleCopy } from "./fixtures";

const HOST = "host_00000000000";
const KEYS = { publicKeys: { sig: `B${"A".repeat(86)}`, ecdh: `B${"C".repeat(86)}` } };

const ids = ASSESSMENT_CATALOG.map((m) => m.id);

async function loadAll(): Promise<AssessmentInstrument[]> {
  const out: AssessmentInstrument[] = [];
  for (const id of ids) {
    const inst = await loadInstrument(id);
    expect(inst, id).not.toBeNull();
    out.push(inst as AssessmentInstrument);
  }
  return out;
}

/** A round's revealed state with every question answered by 999 people at every one of 11 points. */
function revealedState(inst: AssessmentInstrument) {
  const q = questionnaireOf(inst);
  const points = Array.from({ length: VOTE_LIMITS.maxPoints }, (_, k) => ({
    value: k,
    label: "p".repeat(VOTE_LIMITS.maxPointLabelChars),
  }));
  const wide = { ...q, scale: { ...q.scale, points } };
  return {
    ...stateBody(HOST, KEYS as never, {
      tool: "team-assessments",
      questionnaire: wide,
      phase: "revealed",
      ballots: VOTE_LIMITS.maxTallyBallots,
      minN: 3,
      acks: [],
      revealed: wide.questions.map(() => ({
        responses: VOTE_LIMITS.maxTallyBallots,
        distribution: points.map(() => VOTE_LIMITS.maxTallyBallots),
      })),
    }),
    sig: "s".repeat(86),
  };
}

describe("the catalog", () => {
  it("lists each id once, alphabetical, the sample among them", () => {
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual(ids);
    expect(ids).toContain("_sample");
  });

  it("has a loader for every meta, and no other", () => {
    expect([...loadableInstrumentIds()].sort()).toEqual([...ids].sort());
  });

  it("holds the same ids on the server", () => {
    expect(Object.keys(INSTRUMENTS).sort()).toEqual([...ids].sort());
    for (const id of ids) expect(serverInstrument(id)?.id).toBe(id);
    expect(serverInstrument("nope")).toBeNull();
    expect(serverInstrument("toString")).toBeNull();
  });

  it("gives each meta exactly as its loaded instrument says (and the server's copy is the same)", async () => {
    for (const inst of await loadAll()) {
      expect(instrumentMeta(inst.id), inst.id).toEqual(metaOf(inst));
      expect(serverInstrument(inst.id), inst.id).toBe(inst);
    }
  });

  it("passes every instrument against the engine's rules, live round included", async () => {
    for (const inst of await loadAll()) {
      expect(instrumentProblems(inst), inst.id).toEqual([]);
      expect(questionnaireProblem(questionnaireOf(inst)), inst.id).toBeNull();
      expect(JSON.stringify(questionnaireOf(inst)).length).toBeLessThanOrEqual(ASSESSMENT_WIRE_MAX);
      expect(ASSESSMENT_TOOL_IDS).toContain(inst.toolId);
    }
  });

  it("fits the largest instrument's revealed round, at 11 points, in the vote room's state", async () => {
    const all = await loadAll();
    const largest = all.reduce((a, b) =>
      JSON.stringify(questionnaireOf(b)).length > JSON.stringify(questionnaireOf(a)).length ? b : a
    );
    expect(isWithinJsonSize(revealedState(largest), VOTE_LIMITS.maxPayloadChars)).toBe(true);
  });

  it("leaves room for a check at the wire cap: its revealed round still fits", () => {
    // 32 statements whose questionnaire weighs just under ASSESSMENT_WIRE_MAX.
    const base = all32(200, 0);
    const room = ASSESSMENT_WIRE_MAX - JSON.stringify(questionnaireOf(base)).length;
    const hint = Math.min(VOTE_LIMITS.maxHintChars, Math.floor((room - 32 * 10) / 32));
    const inst = all32(200, hint);
    const size = JSON.stringify(questionnaireOf(inst)).length;
    expect(size).toBeLessThanOrEqual(ASSESSMENT_WIRE_MAX);
    expect(size).toBeGreaterThan(ASSESSMENT_WIRE_MAX - 400);
    expect(instrumentProblems(inst)).toEqual([]);
    expect(isWithinJsonSize(revealedState(inst), VOTE_LIMITS.maxPayloadChars)).toBe(true);
  });

  it("asks at least 5 answers of every sensitive check", async () => {
    for (const inst of await loadAll()) {
      if (inst.sensitive) expect(inst.minResponses, inst.id).toBeGreaterThanOrEqual(5);
    }
    for (const m of ASSESSMENT_CATALOG) {
      if (m.sensitive) expect(m.minResponses, m.id).toBeGreaterThanOrEqual(5);
    }
  });

  it("never reuses Psych Safety's published statements", async () => {
    const published = new Set(PSYCH_SAFETY_QUESTIONS.map((q) => q.text.trim().toLowerCase()));
    for (const inst of await loadAll()) {
      for (const item of inst.items) {
        expect(published.has(item.text.trim().toLowerCase()), `${inst.id}/${item.id}`).toBe(false);
      }
    }
  });

  it("offers a tool its listed checks only, unless asked for all", () => {
    expect(instrumentsFor("team-assessments").map((m) => m.id)).not.toContain("_sample");
    expect(instrumentsFor("team-assessments", { all: true }).map((m) => m.id)).toContain("_sample");
    expect(instrumentsFor("sm-growth", { all: true }).every((m) => m.toolId === "sm-growth")).toBe(
      true
    );
  });

  it("loads nothing for an id it doesn't hold", async () => {
    expect(await loadInstrument("nope")).toBeNull();
    expect(await loadInstrument("constructor")).toBeNull();
    expect(await loadInstrument(null)).toBeNull();
    expect(instrumentMeta("nope")).toBeUndefined();
    expect(instrumentMeta(undefined)).toBeUndefined();
  });
});

describe("ASSESSMENT_NEXT_TOOLS", () => {
  it("is 36 real tools, alphabetical, each once", () => {
    expect(ASSESSMENT_NEXT_TOOLS).toHaveLength(36);
    expect([...ASSESSMENT_NEXT_TOOLS].sort()).toEqual([...ASSESSMENT_NEXT_TOOLS]);
    expect(new Set(ASSESSMENT_NEXT_TOOLS).size).toBe(ASSESSMENT_NEXT_TOOLS.length);
    for (const id of ASSESSMENT_NEXT_TOOLS) expect(getToolById(id), id).toBeDefined();
  });

  it("holds the five tools P3.1 asked for", () => {
    for (const id of [
      "dora-scorecard",
      "icebreaker",
      "platform-maturity",
      "product-goal",
      "release-readiness",
    ]) {
      expect(ASSESSMENT_NEXT_TOOLS).toContain(id);
    }
  });
});

/** The sample with 32 statements of `text` characters and hints of `hint` (none at 0). */
function all32(text: number, hint: number): AssessmentInstrument {
  const base = sampleCopy();
  return {
    ...base,
    items: Array.from({ length: 32 }, (_, k) => ({
      id: `statement-${String(k).padStart(2, "0")}`,
      text: "w".repeat(text),
      ...(hint > 0 ? { hint: "h".repeat(hint) } : {}),
      dimension: base.dimensions[k % base.dimensions.length].id,
    })),
    retiredItemIds: [],
  };
}
