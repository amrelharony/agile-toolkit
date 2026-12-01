/**
 * lib/hiring/bank and lib/hiring/templates: our own templates and bank,
 * within the plan's caps; every bank question asks one open thing about
 * real work (no question check raises a flag); at least two questions for
 * every template competency and one work sample per role; and a plan's
 * competency finds its bank questions by bank id, name or shared words.
 */

import { describe, expect, it } from "vitest";
import {
  HIRING_BANK,
  bankChoices,
  bankCompetencyFor,
  bankFor,
  bankForTemplate,
  bankQuestion,
  bankSuggestions,
} from "@/lib/hiring/bank";
import { asksBeyondWork, questionFlags } from "@/lib/hiring/flags";
import { HIRING_MAX } from "@/lib/hiring/model";
import {
  HIRING_FILLED_TEMPLATES,
  HIRING_TEMPLATES,
  templateCompetencies,
  templateCompetency,
  templateOfCompetency,
} from "@/lib/hiring/templates";
import { HIRING_QUESTION_KINDS, HIRING_ROLE_TEMPLATES } from "@/lib/stores/workspace-types";

const allCompetencies = HIRING_FILLED_TEMPLATES.flatMap((t) => HIRING_TEMPLATES[t]);

describe("the templates", () => {
  it("cover every template but the blank one, with the draft's competencies in order", () => {
    expect([...HIRING_FILLED_TEMPLATES, "other"].sort()).toEqual([...HIRING_ROLE_TEMPLATES].sort());
    expect(HIRING_TEMPLATES["scrum-master"].map((c) => c.name)).toEqual([
      "Facilitation",
      "Coaching the team",
      "Removing blockers",
      "Scrum in practice",
      "Working with the Product Owner",
      "Change beyond the team",
      "Handling conflict",
      "Learning from evidence",
    ]);
    expect(HIRING_TEMPLATES["product-owner"]).toHaveLength(8);
    expect(HIRING_TEMPLATES["agile-coach"]).toHaveLength(6);
    expect(HIRING_TEMPLATES["team-member"]).toHaveLength(5);
    expect(templateCompetencies("other")).toEqual([]);
    expect(templateCompetencies("constructor")).toEqual([]);
  });

  it("give every competency a unique bank id, a why line and both anchors within the caps", () => {
    const ids = allCompetencies.map((c) => c.bankId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of HIRING_FILLED_TEMPLATES) {
      expect(HIRING_TEMPLATES[t].length).toBeLessThanOrEqual(HIRING_MAX.competencies);
      for (const c of HIRING_TEMPLATES[t]) {
        expect(c.name.length, c.bankId).toBeLessThanOrEqual(HIRING_MAX.competencyName);
        expect(c.why.length, c.bankId).toBeLessThanOrEqual(HIRING_MAX.why);
        expect(c.low.length, c.bankId).toBeLessThanOrEqual(HIRING_MAX.line);
        expect(c.high.length, c.bankId).toBeLessThanOrEqual(HIRING_MAX.line);
        for (const line of [c.why, c.low, c.high]) expect(line, c.bankId).toMatch(/^[A-Z].*\.$/);
        expect(templateCompetency(c.bankId)).toBe(c);
        expect(templateOfCompetency(c.bankId)).toBe(t);
      }
    }
    expect(templateOfCompetency("nope")).toBeNull();
  });
});

describe("the bank", () => {
  it("has unique ids, each '<competency>-<n>' or '<role>-exercise', for a template competency", () => {
    const ids = HIRING_BANK.map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);
    const known = new Set(allCompetencies.map((c) => c.bankId));
    for (const q of HIRING_BANK) {
      expect(known.has(q.competency), q.id).toBe(true);
      expect(q.id, q.id).toMatch(
        q.kind === "exercise" ? /^[a-z]+-exercise$/ : new RegExp(`^${q.competency}-\\d+$`)
      );
      expect(q.id.length).toBeLessThanOrEqual(HIRING_MAX.id);
      expect(bankQuestion(q.id)).toBe(q);
    }
    expect(HIRING_BANK.length).toBeGreaterThanOrEqual(57);
  });

  it("keeps every question within the plan's caps: 2 to 4 look-fors, up to 2 follow-ups", () => {
    for (const q of HIRING_BANK) {
      expect(HIRING_QUESTION_KINDS).toContain(q.kind);
      expect(q.text.length, q.id).toBeLessThanOrEqual(HIRING_MAX.question);
      expect(q.lookFor.length, q.id).toBeGreaterThanOrEqual(2);
      expect(q.lookFor.length, q.id).toBeLessThanOrEqual(HIRING_MAX.lookFors);
      expect((q.followUps ?? []).length, q.id).toBeLessThanOrEqual(2);
      for (const line of [...q.lookFor, ...(q.followUps ?? [])]) {
        expect(line.length, q.id).toBeLessThanOrEqual(HIRING_MAX.line);
        expect(line.trim(), q.id).toBe(line);
      }
    }
  });

  it("asks one open thing about real work in every question: no check raises a flag", () => {
    for (const q of HIRING_BANK) expect(questionFlags(q.text), `${q.id}: ${q.text}`).toEqual([]);
  });

  it("never asks about something that isn't the work in a look-for or a follow-up either", () => {
    for (const q of HIRING_BANK) expect(asksBeyondWork(q), q.id).toBe(false);
  });

  it("has at least two questions for every template competency, and one work sample per role", () => {
    for (const c of allCompetencies) {
      expect(
        bankFor(c.bankId).filter((q) => q.kind !== "exercise").length,
        c.bankId
      ).toBeGreaterThanOrEqual(2);
    }
    for (const t of HIRING_FILLED_TEMPLATES) {
      expect(
        bankForTemplate(t).filter((q) => q.kind === "exercise"),
        t
      ).toHaveLength(1);
    }
    expect(bankForTemplate("other")).toEqual([]);
  });

  it("lists a template's questions in its competencies' order", () => {
    const sm = bankForTemplate("scrum-master");
    expect(sm[0].competency).toBe("sm-facilitation");
    expect(sm.at(-1)?.competency).toBe("sm-evidence");
    expect(sm.every((q) => q.id.startsWith("sm-"))).toBe(true);
  });
});

describe("bankCompetencyFor", () => {
  it("finds the competency by its bank id, then by the same name, the plan's template first", () => {
    expect(bankCompetencyFor({ name: "Anything", bankId: "po-ordering" })?.bankId).toBe(
      "po-ordering"
    );
    expect(bankCompetencyFor({ name: "  ownership " })?.bankId).toBe("member-ownership");
    expect(bankCompetencyFor({ name: "Facilitation" }, "scrum-master")?.bankId).toBe(
      "sm-facilitation"
    );
  });

  it("falls back to the most shared words, and to nothing", () => {
    expect(bankCompetencyFor({ name: "Running the backlog order" })?.bankId).toBe("po-ordering");
    expect(bankCompetencyFor({ name: "Conflict at work" }, "scrum-master")?.bankId).toBe(
      "sm-conflict"
    );
    expect(bankCompetencyFor({ name: "Kubernetes upgrades" })).toBeNull();
    expect(bankCompetencyFor({ name: "   " })).toBeNull();
    expect(bankCompetencyFor({ name: "The and of" })).toBeNull();
  });
});

describe("bankChoices", () => {
  it("offers only the competency's own bank questions the plan doesn't have", () => {
    const own = bankFor("po-ordering");
    const competency = { name: "Ordering the backlog", bankId: "po-ordering" };
    const byBankId = {
      template: "product-owner",
      questions: [{ text: "Other words", bankId: own[0].id }],
    };
    expect(bankChoices(byBankId, competency)).toEqual(own.slice(1));
    const byWords = {
      template: "product-owner",
      questions: [{ text: ` ${own[1].text.toUpperCase()} ` }],
    };
    expect(bankChoices(byWords, competency)).toEqual([own[0]]);
  });

  it("never offers another competency's questions: empty once used up, or with no match", () => {
    const own = bankFor("po-ordering");
    const used = { template: "product-owner", questions: own.map((q) => ({ text: q.text })) };
    expect(bankChoices(used, { name: "Ordering the backlog" })).toEqual([]);
    expect(bankChoices({ template: "team-member", questions: [] }, { name: "Kubernetes" })).toEqual(
      []
    );
    expect(bankChoices({ template: "other", questions: [] }, { name: "Kubernetes" })).toEqual([]);
  });
});

describe("bankSuggestions", () => {
  it("suggests the competency's own bank questions, else the template's", () => {
    const own = bankFor("po-ordering");
    const competency = { name: "Ordering the backlog", bankId: "po-ordering" };
    const byBankId = {
      template: "product-owner",
      questions: [{ text: "Other words", bankId: own[0].id }],
    };
    expect(bankSuggestions(byBankId, competency)).toEqual(own.slice(1));
    const used = { template: "product-owner", questions: own.map((q) => ({ text: q.text })) };
    const fallback = bankSuggestions(used, { name: "Ordering the backlog" });
    expect(fallback.length).toBeGreaterThan(0);
    expect(fallback.every((q) => q.competency !== "po-ordering")).toBe(true);
    expect(bankSuggestions({ template: "other", questions: [] }, { name: "Kubernetes" })).toEqual(
      []
    );
  });
});
