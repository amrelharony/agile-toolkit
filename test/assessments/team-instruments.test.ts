// @vitest-environment node
/**
 * Team Assessments' ten checks (lib/assessments/instruments, the tools
 * plan's P3.1): each passes the engine's rules and can run live; no
 * statement repeats across them; ids follow `<dimension>-<n>` and never
 * equal a dimension's; statements reach phones round-robin, with no hint;
 * every band but the top one has a move; the drafted caps hold; the five
 * checks that can point at one person are sensitive and wait for 5
 * answers; and the picker's order is exactly the tool's listed checks.
 */

import { describe, expect, it } from "vitest";
import { instrumentsFor } from "@/lib/assessments/catalog";
import { instrumentProblems, questionnaireOf } from "@/lib/assessments/instrument";
import { ASSESSMENT_NEXT_TOOLS } from "@/lib/assessments/next-tools";
import { minNFor } from "@/lib/assessments/rounds";
import { questionnaireProblem } from "@/lib/realtime/vote-room/protocol";
import {
  PICKER_CHECKS,
  TEAM_ASSESSMENT_CHECKS,
  TEAM_CHECK_ORDER,
  checkAudience,
  checkWays,
} from "@/lib/team-assessments/checks";
import { allChecks, check } from "../team-assessments/fixtures";

const SENSITIVE = ["five-layers", "team-dynamics", "team-stage", "team-journey", "westrum"];

describe("Team Assessments' checks", () => {
  it("are exactly the tool's listed checks, in the picker's order", () => {
    // The picker's cards: the ten team checks, then Levels of conflict (P3.1b).
    expect(new Set(PICKER_CHECKS)).toEqual(
      new Set(instrumentsFor("team-assessments").map((m) => m.id))
    );
    expect(PICKER_CHECKS).toEqual([...TEAM_CHECK_ORDER, "conflict-level"]);
    expect(TEAM_CHECK_ORDER).toHaveLength(10);
    // Every check, the unlisted stakeholders' set with them (the hidden sample aside).
    expect(new Set(TEAM_ASSESSMENT_CHECKS)).toEqual(
      new Set(
        instrumentsFor("team-assessments", { all: true })
          .map((m) => m.id)
          .filter((id) => id !== "_sample")
      )
    );
  });

  it("pass the engine's rules and run live", async () => {
    for (const inst of await allChecks()) {
      expect(instrumentProblems(inst), inst.id).toEqual([]);
      expect(questionnaireProblem(questionnaireOf(inst)), inst.id).toBeNull();
      expect(inst.toolId).toBe("team-assessments");
      expect(inst.version).toBe(1);
      expect(inst.respondent).toBe("team");
    }
  });

  it("group by family in the picker's order", async () => {
    const families = (await allChecks()).map((c) => c.family);
    expect(families).toEqual([
      "Team effectiveness",
      "Team effectiveness",
      "Team effectiveness",
      "Team stage",
      "Team stage",
      "Culture",
      "Scrum",
      "Scrum",
      "Fluency",
      "AI",
    ]);
  });

  it("never repeat a statement, in a check or across them", async () => {
    const seen = new Map<string, string>();
    for (const inst of await allChecks()) {
      for (const item of inst.items) {
        const key = item.text.trim().toLowerCase();
        expect(seen.get(key), `${inst.id}/${item.id} repeats ${seen.get(key)}`).toBeUndefined();
        seen.set(key, `${inst.id}/${item.id}`);
      }
    }
    expect(seen.size).toBe(129);
  });

  it("name statements `<dimension>-<n>`, never a dimension's id", async () => {
    for (const inst of await allChecks()) {
      const dims = new Set(inst.dimensions.map((d) => d.id));
      for (const item of inst.items) {
        expect(dims.has(item.id), `${inst.id}/${item.id}`).toBe(false);
        expect(item.id, inst.id).toMatch(new RegExp(`^${item.dimension}-\\d+$`));
        expect(item.hint, `${inst.id}/${item.id}`).toBeUndefined();
      }
    }
  });

  it("reach phones round-robin: each dimension's first, then each one's second", async () => {
    for (const inst of await allChecks()) {
      const queues = inst.dimensions.map((d) =>
        inst.items
          .filter((i) => i.dimension === d.id)
          .map((i) => i.id)
          .sort((a, b) => Number(a.split("-").pop()) - Number(b.split("-").pop()))
      );
      const expected: string[] = [];
      for (let n = 0; queues.some((q) => q.length > n); n++) {
        for (const q of queues) if (n < q.length) expected.push(q[n]);
      }
      expect(
        inst.items.map((i) => i.id),
        inst.id
      ).toEqual(expected);
      // The phones' questionnaire keeps that order and holds no hint.
      expect(questionnaireOf(inst).questions.map((q) => q.id)).toEqual(expected);
      expect(questionnaireOf(inst).questions.every((q) => q.hint === undefined)).toBe(true);
    }
  });

  it("give every band below the top a move, and only tools a band may name", async () => {
    for (const inst of await allChecks()) {
      for (const d of inst.dimensions) {
        expect(d.bands, `${inst.id}/${d.id}`).toBeDefined();
        const bands = d.bands ?? [];
        for (const b of bands.slice(0, -1)) {
          expect(b.next, `${inst.id}/${d.id}/${b.label}`).toBeTruthy();
        }
        for (const b of bands) {
          if (b.toolId) expect(ASSESSMENT_NEXT_TOOLS).toContain(b.toolId);
        }
      }
    }
  });

  it("hold the drafted caps", async () => {
    for (const inst of await allChecks()) {
      expect(inst.items.length, inst.id).toBeLessThanOrEqual(16);
      expect(inst.dimensions.length, inst.id).toBeLessThanOrEqual(7);
      expect(inst.name.length).toBeLessThanOrEqual(60);
      expect(inst.family.length).toBeLessThanOrEqual(30);
      expect(inst.about.length).toBeLessThanOrEqual(300);
      expect(inst.useWhen.length).toBeLessThanOrEqual(200);
      for (const item of inst.items) expect(item.text.length, item.id).toBeLessThanOrEqual(94);
      for (const d of inst.dimensions) {
        expect(d.label.length).toBeLessThanOrEqual(40);
        expect(d.about.length).toBeLessThanOrEqual(200);
        for (const b of d.bands ?? []) expect((b.next ?? "").length).toBeLessThanOrEqual(200);
      }
      for (const p of inst.scale.points) expect(p.label.length).toBeLessThanOrEqual(40);
      expect(inst.credit?.text, inst.id).toBeTruthy();
    }
  });

  it("wait for 5 answers on the five checks that can point at one person, 3 on the rest", async () => {
    for (const inst of await allChecks()) {
      const sensitive = SENSITIVE.includes(inst.id);
      expect(inst.sensitive === true, inst.id).toBe(sensitive);
      expect(minNFor(inst, "team-assessments"), inst.id).toBe(sensitive ? 5 : 3);
    }
  });

  it("score each its own way, on its own scale", async () => {
    const byId = new Map((await allChecks()).map((c) => [c.id, c]));
    expect(byId.get("five-layers")?.scoring).toEqual({ kind: "ladder", at: 3.5, mode: "unbroken" });
    expect(byId.get("team-journey")?.scoring).toEqual({
      kind: "ladder",
      at: 3.5,
      mode: "unbroken",
    });
    expect(byId.get("team-stage")?.scoring).toEqual({ kind: "profile" });
    expect(byId.get("westrum")?.overall).toBe(true);
    expect(byId.get("westrum")?.bands?.map((b) => b.label)).toEqual([
      "Power-oriented",
      "Rule-oriented",
      "Performance-oriented",
    ]);
    expect(byId.get("westrum")?.scale.id).toBe("agree-7");
    expect(byId.get("fluency-zones")?.scale.id).toBe("fluency-4");
    expect(byId.get("ai-capabilities")?.scale.id).toBe("extent-5");
    expect(byId.get("zombie-scrum")?.scale.id).toBe("true-5");
    expect(byId.get("manifesto")?.scale.id).toBe("true-5");
  });
});

/* ── P3.1b: the stakeholders' Zombie Scrum set and Levels of conflict ── */

describe("Team Assessments' P3.1b checks", () => {
  const b = async () => ({
    outside: await check("zombie-scrum-outside"),
    conflict: await check("conflict-level"),
  });

  it("pass the engine's rules, and the stakeholders' set runs live", async () => {
    const { outside, conflict } = await b();
    for (const inst of [outside, conflict]) {
      expect(instrumentProblems(inst), inst.id).toEqual([]);
      expect(questionnaireProblem(questionnaireOf(inst)), inst.id).toBeNull();
      expect(inst.toolId).toBe("team-assessments");
      expect(inst.version).toBe(1);
      for (const item of inst.items) expect(item.hint, item.id).toBeUndefined();
    }
  });

  it("keep the stakeholders' set off the picker, on Zombie Scrum's areas, every statement optional", async () => {
    const { outside } = await b();
    const zombie = await check("zombie-scrum");
    expect(outside.listed).toBe(false);
    expect(PICKER_CHECKS).not.toContain("zombie-scrum-outside");
    expect(outside.dimensions).toBe(zombie.dimensions);
    expect(outside.scale).toBe(zombie.scale);
    expect(outside.family).toBe("Scrum");
    expect(outside.respondent).toBe("team");
    expect(checkAudience(outside.id)).toBe("stakeholders");
    expect(checkWays(outside.id)).toEqual(["room", "device"]);
    expect(minNFor(outside, "team-assessments")).toBe(3);
    expect(outside.items).toHaveLength(8);
    for (const item of outside.items) {
      expect(item.optional, item.id).toBe(true);
      expect(item.id).toMatch(new RegExp(`^${item.dimension}-s\\d+$`));
      expect(item.reversed).toBeUndefined();
    }
    expect(outside.items.map((i) => i.id)).toEqual([
      "needs-s1",
      "release-s1",
      "learning-s1",
      "autonomy-s1",
      "needs-s2",
      "release-s2",
      "learning-s2",
      "autonomy-s2",
    ]);
  });

  it("make Levels of conflict one person's: alone, never in a room, read as a ladder from the top", async () => {
    const { conflict } = await b();
    expect(conflict.respondent).toBe("self");
    expect(conflict.family).toBe("Coach only");
    expect(conflict.sensitive).toBeUndefined();
    expect(conflict.minResponses).toBe(1);
    expect(minNFor(conflict, "team-assessments")).toBe(1);
    expect(checkAudience(conflict.id)).toBe("self");
    expect(checkWays(conflict.id)).toEqual(["self"]);
    expect(conflict.scale.id).toBe("signal-3");
    expect(conflict.scale.points.map((p) => p.label)).toEqual([
      "Not seen",
      "Now and then",
      "Often",
    ]);
    expect(conflict.scoring).toEqual({ kind: "ladder", at: 2, mode: "highest" });
    expect(conflict.dimensions.map((d) => d.id)).toEqual(["l1", "l2", "l3", "l4", "l5"]);
    expect(conflict.items).toHaveLength(15);
    // Round-robin: each level's first signal, then each one's second, then third.
    expect(conflict.items.slice(0, 6).map((i) => i.id)).toEqual([
      "l1-1",
      "l2-1",
      "l3-1",
      "l4-1",
      "l5-1",
      "l1-2",
    ]);
    for (const d of conflict.dimensions) {
      const [notClear, present] = d.bands ?? [];
      expect(notClear).toMatchObject({ min: 1, max: 2, label: "Not clear" });
      expect(present).toMatchObject({ min: 2, max: 3, label: "Present" });
      expect(present.next, d.id).toBeTruthy();
      if (present.toolId) expect(ASSESSMENT_NEXT_TOOLS).toContain(present.toolId);
    }
    expect(conflict.dimensions[1].bands?.[1].toolId).toBe("one-on-one");
  });

  it("hold the drafted caps and never repeat a statement across all twelve checks (152)", async () => {
    const { outside, conflict } = await b();
    const seen = new Map<string, string>();
    for (const inst of [...(await allChecks()), outside, conflict]) {
      for (const item of inst.items) {
        const key = item.text.trim().toLowerCase();
        expect(seen.get(key), `${inst.id}/${item.id} repeats ${seen.get(key)}`).toBeUndefined();
        seen.set(key, `${inst.id}/${item.id}`);
      }
    }
    expect(seen.size).toBe(152);
    for (const inst of [outside, conflict]) {
      expect(inst.items.length).toBeLessThanOrEqual(16);
      expect(inst.dimensions.length).toBeLessThanOrEqual(7);
      expect(inst.name.length).toBeLessThanOrEqual(60);
      expect(inst.about.length).toBeLessThanOrEqual(300);
      expect(inst.useWhen.length).toBeLessThanOrEqual(200);
      for (const item of inst.items) expect(item.text.length, item.id).toBeLessThanOrEqual(94);
      for (const d of inst.dimensions) {
        expect(d.label.length).toBeLessThanOrEqual(40);
        expect(d.about.length).toBeLessThanOrEqual(200);
        for (const band of d.bands ?? []) {
          expect((band.next ?? "").length).toBeLessThanOrEqual(200);
        }
      }
      for (const p of inst.scale.points) expect(p.label.length).toBeLessThanOrEqual(40);
      expect(inst.credit?.text, inst.id).toBeTruthy();
    }
    expect(conflict.credit?.text).toBe(
      "After Speed B. Leas's five levels of conflict, as Lyssa Adkins uses them in Coaching Agile Teams. The labels, signals and moves are our own."
    );
  });
});
