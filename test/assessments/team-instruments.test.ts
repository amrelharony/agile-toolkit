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
import { TEAM_CHECK_ORDER } from "@/lib/team-assessments/checks";
import { allChecks } from "../team-assessments/fixtures";

const SENSITIVE = ["five-layers", "team-dynamics", "team-stage", "team-journey", "westrum"];

describe("Team Assessments' checks", () => {
  it("are exactly the tool's listed checks, in the picker's order", () => {
    expect(new Set(TEAM_CHECK_ORDER)).toEqual(
      new Set(instrumentsFor("team-assessments").map((m) => m.id))
    );
    expect(TEAM_CHECK_ORDER).toHaveLength(10);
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
