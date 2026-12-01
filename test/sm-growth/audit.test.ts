// @vitest-environment node
/**
 * lib/sm-growth/audit.ts — Scrum Master Growth's Scrum audit lines (P3.5's
 * content step): unique ids the audit CRUD accepts, eight sections in
 * order, lines within their length, links only to real Guide parts and
 * tools, and the Scrum Master's own section in the first person.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getToolById } from "@/lib/constants/tools";
import { isGuideSectionId } from "@/lib/scrum-guide/ids";
import {
  SM_AUDIT_ITEMS,
  SM_AUDIT_ITEM_ID_RE,
  SM_AUDIT_SECTIONS,
  SM_AUDIT_TEXT_MAX,
  SM_AUDIT_VERSION,
} from "@/lib/sm-growth/audit";
import { TOOL_LIST_MAX } from "@/lib/stores/workspace-types";

const key = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

describe("the Scrum audit's lines", () => {
  it("holds 28 lines, within the audit's cap", () => {
    expect(SM_AUDIT_ITEMS).toHaveLength(28);
    expect(SM_AUDIT_ITEMS.length).toBeLessThanOrEqual(TOOL_LIST_MAX.smAuditLines);
    expect(SM_AUDIT_VERSION).toBe(1);
  });

  it("gives every line its own id, in the form the audit CRUD accepts", () => {
    expect(new Set(SM_AUDIT_ITEMS.map((l) => l.id)).size).toBe(SM_AUDIT_ITEMS.length);
    for (const l of SM_AUDIT_ITEMS) expect(l.id).toMatch(SM_AUDIT_ITEM_ID_RE);
    // The CRUD's own rule (workspace.sm_audit's SM_ITEM_ID), repeated here.
    expect(SM_AUDIT_ITEM_ID_RE.source).toBe("^[a-z][a-z0-9-]{0,23}$");
    const crud = readFileSync(
      path.resolve(__dirname, "../../src/lib/actions/workspace/index.ts"),
      "utf8"
    );
    expect(crud).toContain("const SM_ITEM_ID = /^[a-z][a-z0-9-]{0,23}$/;");
  });

  it("names the eight sections P3.5 lists, in order, each with 3 or 4 lines grouped together", () => {
    expect(SM_AUDIT_SECTIONS.map((s) => s.id)).toEqual([
      "sprint",
      "planning",
      "daily",
      "review",
      "retro",
      "backlog",
      "done",
      "role",
    ]);
    expect(SM_AUDIT_SECTIONS.map((s) => s.label)).toEqual([
      "The Sprint and its goal",
      "Sprint Planning",
      "Daily Scrum",
      "Sprint Review",
      "Sprint Retrospective",
      "Product Backlog and Product Goal",
      "Definition of Done and the Increment",
      "My own work as Scrum Master",
    ]);
    const order = SM_AUDIT_SECTIONS.map((s) => s.id as string);
    const seen = SM_AUDIT_ITEMS.map((l) => order.indexOf(l.section));
    expect(seen.every((i) => i >= 0)).toBe(true);
    expect([...seen].sort((a, b) => a - b)).toEqual(seen);
    for (const s of SM_AUDIT_SECTIONS) {
      const n = SM_AUDIT_ITEMS.filter((l) => l.section === s.id).length;
      expect(n, s.id).toBeGreaterThanOrEqual(3);
      expect(n, s.id).toBeLessThanOrEqual(4);
    }
  });

  it("keeps every line to 140 characters, one plain sentence, each said once", () => {
    expect(new Set(SM_AUDIT_ITEMS.map((l) => key(l.text))).size).toBe(SM_AUDIT_ITEMS.length);
    for (const l of SM_AUDIT_ITEMS) {
      expect(l.text.trim(), l.id).toBe(l.text);
      expect(l.text.length, l.id).toBeGreaterThan(20);
      expect(l.text.length, l.id).toBeLessThanOrEqual(SM_AUDIT_TEXT_MAX);
      expect(l.text, l.id).toMatch(/^[A-Z].*\.$/);
      expect(l.text, l.id).not.toMatch(/["“”]/);
    }
  });

  it("links only to real parts of the Guide and real tools", () => {
    for (const l of SM_AUDIT_ITEMS) {
      if (l.guideRef !== undefined) expect(isGuideSectionId(l.guideRef), l.id).toBe(true);
      if (l.toolId !== undefined) expect(getToolById(l.toolId), l.id).toBeDefined();
    }
    expect(SM_AUDIT_ITEMS.filter((l) => l.guideRef).length).toBeGreaterThanOrEqual(20);
  });

  it("leaves how the work gets done to the Developers, as the 2020 Guide's third planning topic does", () => {
    const how = SM_AUDIT_ITEMS.filter((l) => l.guideRef === "planning-how");
    expect(how.map((l) => l.id)).toEqual(["plan-how"]);
    for (const l of how) {
      expect(l.text, l.id).toMatch(/\bDevelopers\b/);
      // The day-sized split of the first days was an earlier edition's rule, not 2020's.
      expect(l.text, l.id).not.toMatch(/a day or less|first (?:few )?days/i);
    }
    expect(SM_AUDIT_ITEMS.map((l) => l.id)).not.toContain("plan-first-days");
  });

  it("words the Scrum Master's own section in the first person", () => {
    const own = SM_AUDIT_ITEMS.filter((l) => l.section === "role");
    expect(own.length).toBeGreaterThan(0);
    for (const l of own) expect(l.text, l.id).toMatch(/^I(?:'ve|'m)?\s/);
  });

  it("keeps the example line P3.5 drafted", () => {
    expect(SM_AUDIT_ITEMS.map((l) => l.text)).toContain(
      "Everyone on the team can say this Sprint's goal in one sentence."
    );
  });
});
