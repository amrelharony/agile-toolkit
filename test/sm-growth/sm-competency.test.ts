// @vitest-environment node
/**
 * The sm-competency instrument (Scrum Master Growth's self-check, P3.5's
 * content step), beyond the base's catalog test (which already checks it
 * against the engine's rules and pins its meta): the eight areas P3.5
 * names, four first-person statements each, the five-point practice
 * scale, and three bands per area whose ideas point to real next tools.
 */

import { describe, expect, it } from "vitest";
import { instrumentMeta, instrumentsFor, loadInstrument } from "@/lib/assessments/catalog";
import { serverInstrument } from "@/lib/assessments/catalog.server";
import { instrumentProblems } from "@/lib/assessments/instrument";
import { isAssessmentNextTool } from "@/lib/assessments/next-tools";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { TOOL_LIST_MAX } from "@/lib/stores/workspace-types";

async function load(): Promise<AssessmentInstrument> {
  const inst = await loadInstrument("sm-competency");
  expect(inst).not.toBeNull();
  return inst as AssessmentInstrument;
}

const key = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

describe("the Scrum Master self-check", () => {
  it("is Scrum Master Growth's listed self check, answered by one person", async () => {
    const inst = await load();
    expect(instrumentProblems(inst)).toEqual([]);
    expect(inst.toolId).toBe("sm-growth");
    expect(inst.respondent).toBe("self");
    expect(inst.minResponses).toBe(1);
    expect(inst.scoring).toEqual({ kind: "mean" });
    expect(inst.overall).toBe(true);
    expect(inst.version).toBe(1);
    expect(inst.listed).not.toBe(false);
    expect(inst.sensitive).not.toBe(true);
    expect(inst.credit).toBeUndefined();
    expect(instrumentsFor("sm-growth").map((m) => m.id)).toEqual(["sm-competency"]);
    expect(instrumentMeta("sm-competency")?.listed).toBe(true);
    expect(serverInstrument("sm-competency")).toBe(inst);
  });

  it("rates on the practice scale, from Not yet to I help others do it", async () => {
    const inst = await load();
    expect(inst.scale.id).toBe("sm-practice");
    expect(inst.scale.points).toEqual([
      { value: 1, label: "Not yet" },
      { value: 2, label: "Sometimes" },
      { value: 3, label: "Usually" },
      { value: 4, label: "Reliably" },
      { value: 5, label: "I help others do it" },
    ]);
  });

  it("covers the eight areas P3.5 names, in our own labels", async () => {
    const inst = await load();
    expect(inst.dimensions.map((d) => [d.id, d.label])).toEqual([
      ["empiricism", "Scrum and empiricism"],
      ["events", "Events that work"],
      ["self-managing", "A self-managing team"],
      ["done", "Quality and Done"],
      ["clearing", "Clearing the way"],
      ["product", "Helping the Product Owner"],
      ["organisation", "Scrum in the organisation"],
      ["reflection", "Learning and reflection"],
    ]);
    // Not another framework's areas (Decision D15 c's default: no credit, so no borrowed model).
    const labels = inst.dimensions.map((d) => key(d.label));
    for (const other of [
      "agile-lean practitioner",
      "professional coaching",
      "facilitating",
      "teaching",
      "mentoring",
      "technical mastery",
      "business mastery",
      "transformation mastery",
    ]) {
      expect(labels).not.toContain(other);
    }
  });

  it("asks 32 first-person statements, four in each area, each at most 140 characters", async () => {
    const inst = await load();
    expect(inst.items).toHaveLength(32);
    expect(inst.items.length).toBe(TOOL_LIST_MAX.assessmentItems);
    for (const d of inst.dimensions) {
      expect(
        inst.items.filter((i) => i.dimension === d.id),
        d.id
      ).toHaveLength(4);
    }
    expect(new Set(inst.items.map((i) => key(i.text))).size).toBe(32);
    for (const item of inst.items) {
      expect(item.text.length, item.id).toBeLessThanOrEqual(140);
      expect(item.text, item.id).toMatch(/\bI\b/);
      expect(item.text, item.id).toMatch(/^[A-Z].*\.$/);
      expect(item.text, item.id).not.toMatch(/["“”]/);
      expect(item.reversed, item.id).toBeUndefined();
    }
  });

  it("keeps the two statements P3.5 drafted", async () => {
    const texts = (await load()).items.map((i) => i.text);
    expect(texts).toContain(
      "I agree each event's purpose and timebox with the team before it starts."
    );
    expect(texts).toContain("Quiet people get heard in the sessions I run.");
  });

  it("never rewards running an event past its timebox, which the 2020 Guide makes a maximum", async () => {
    const inst = await load();
    const events = inst.dimensions.find((d) => d.id === "events");
    const texts = [
      ...inst.items.filter((i) => i.dimension === "events").map((i) => i.text),
      ...(events?.bands ?? []).flatMap((b) => [b.meaning, b.next ?? ""]),
    ];
    expect(texts.length).toBeGreaterThan(4);
    for (const text of texts) expect(text).not.toMatch(/\bextend|\boverrun|\brun over\b/i);
    expect(inst.items.find((i) => i.id === "evt-timebox")?.text).toMatch(/within their timebox/);
  });

  it("gives every area three bands, each with a meaning, an idea and a tool to try it with", async () => {
    const inst = await load();
    expect(inst.bands).toBeUndefined();
    const ideas: string[] = [];
    for (const d of inst.dimensions) {
      expect(
        d.bands?.map((b) => [b.min, b.max, b.label]),
        d.id
      ).toEqual([
        [1, 2.5, "Starting out"],
        [2.5, 3.75, "Growing"],
        [3.75, 5, "Strong"],
      ]);
      for (const b of d.bands ?? []) {
        expect(b.meaning.length, `${d.id}/${b.label}`).toBeGreaterThan(20);
        expect(b.next?.length ?? 0, `${d.id}/${b.label}`).toBeGreaterThan(20);
        expect(b.next?.length ?? 0, `${d.id}/${b.label}`).toBeLessThanOrEqual(200);
        expect(isAssessmentNextTool(b.toolId), `${d.id}/${b.label}`).toBe(true);
        ideas.push(key(b.next ?? ""));
      }
    }
    // The 24 ideas are the tool's whole list of steps: each one different.
    expect(ideas).toHaveLength(24);
    expect(new Set(ideas).size).toBe(24);
  });

  it("names no certification or other body's model", async () => {
    const inst = await load();
    const texts = [
      inst.name,
      inst.about,
      inst.useWhen,
      inst.family,
      ...inst.dimensions.flatMap((d) => [
        d.label,
        d.about,
        ...(d.bands ?? []).flatMap((b) => [b.label, b.meaning, b.next ?? ""]),
      ]),
      ...inst.items.map((i) => i.text),
    ];
    for (const text of texts) {
      expect(text).not.toMatch(
        /Professional Scrum|certif|\bPSM\b|\bCSM\b|scrum\.org|growth wheel/i
      );
    }
  });
});
