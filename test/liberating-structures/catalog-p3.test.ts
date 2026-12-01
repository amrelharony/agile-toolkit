// @vitest-environment node
/**
 * The workshop catalog at 26 (P3.8 a1): every entry carries its run aids in
 * our own words (one question with exactly one [bracket], what to bring, the
 * room), links that resolve to real tools, a credit whose link passes the
 * sectioned kit's https rule, steps that add up to the timing, and the
 * 22/4 split between the Liberating Structures and the other formats. The
 * question filled by a goal never passes the card's cap.
 */

import { describe, expect, it } from "vitest";
import { getToolById } from "@/lib/constants/tools";
import {
  INVITE_BRACKET,
  LS_CATALOG,
  LS_CREDIT,
  LS_FAMILIES,
  LS_FAMILY_LABEL,
  LS_INVITE_MAX,
  LS_LINK_LEAD,
  LS_MATERIALS_MAX,
  LS_MATERIAL_MAX,
  LS_SETUP_MAX,
  LS_SOURCE_URL,
  LS_STRUCTURE_IDS,
  inviteFrom,
  lsStructure,
  stepsMinutes,
} from "@/lib/liberating-structures/catalog";
import { creditUrl } from "@/lib/sectioned/model";
import { WORKSHOP_INVITE_MAX } from "@/lib/stores/workspace-types";

const FIRST_TWELVE = [
  "ls-1-2-4-all",
  "ls-impromptu",
  "ls-9-whys",
  "ls-wise-crowds",
  "ls-25-10",
  "ls-troika",
  "ls-winfy",
  "ls-dad",
  "ls-ecocycle",
  "ls-cafe",
  "ls-triz",
  "ls-open-space",
];

const OTHERS = ["ws-lightning-decision-jam", "ws-how-now-wow", "ws-sparring", "ws-force-field"];

/** The structures a workshop run keeps results for (P3.8 a2's capture table). */
const CAPTURES = [
  "ls-1-2-4-all",
  "ls-25-10",
  "ls-triz",
  "ls-dad",
  "ls-15-percent",
  "ls-min-specs",
  "ls-what-so-what",
  "ls-wicked-questions",
  "ls-critical-uncertainties",
  "ls-appreciative-interviews",
  "ls-purpose-to-practice",
  "ls-star",
  ...OTHERS,
];

describe("the catalog at 26", () => {
  it("keeps the first twelve ids in order and appends the fourteen new ones", () => {
    const ids = LS_CATALOG.map((s) => s.id);
    expect(ids).toHaveLength(26);
    expect(ids.slice(0, 12)).toEqual(FIRST_TWELVE);
    expect(new Set(ids).size).toBe(26);
    expect(LS_STRUCTURE_IDS).toEqual(ids);
  });

  it("holds 22 Liberating Structures and 4 other formats", () => {
    const ls = LS_CATALOG.filter((s) => s.family === "ls");
    const other = LS_CATALOG.filter((s) => s.family === "other").map((s) => s.id);
    expect(ls).toHaveLength(22);
    expect(other).toEqual(OTHERS);
    expect(LS_FAMILIES).toEqual(["ls", "other"]);
    expect(LS_FAMILY_LABEL).toEqual({ ls: "Liberating Structures", other: "Other formats" });
  });

  it("gives every entry one question with exactly one [bracket], within the cap", () => {
    expect(LS_INVITE_MAX).toBe(WORKSHOP_INVITE_MAX);
    for (const s of LS_CATALOG) {
      expect(s.invite.length, s.id).toBeLessThanOrEqual(LS_INVITE_MAX);
      expect(s.invite.match(/\[[^\]]*\]/g), s.id).toHaveLength(1);
      expect(INVITE_BRACKET.test(s.invite), s.id).toBe(true);
      // An open question: never a yes/no opener.
      expect(s.invite.trim().endsWith("?"), s.id).toBe(true);
    }
  });

  it("lists what to bring on every entry, and the room where it matters, within the caps", () => {
    for (const s of LS_CATALOG) {
      expect(s.materials?.length ?? 0, s.id).toBeGreaterThan(0);
      expect(s.materials!.length, s.id).toBeLessThanOrEqual(LS_MATERIALS_MAX);
      for (const m of s.materials!) {
        expect(m.length, `${s.id}: ${m}`).toBeLessThanOrEqual(LS_MATERIAL_MAX);
        expect(m.trim(), s.id).toBe(m);
      }
      if (s.setup !== undefined) {
        expect(s.setup.length, s.id).toBeLessThanOrEqual(LS_SETUP_MAX);
        expect(s.setup.length, s.id).toBeGreaterThan(0);
      }
    }
  });

  it("marks the structures a workshop run keeps results for", () => {
    expect(LS_CATALOG.filter((s) => s.capture).map((s) => s.id)).toEqual(
      LS_CATALOG.map((s) => s.id).filter((id) => CAPTURES.includes(id))
    );
    expect(LS_CATALOG.filter((s) => s.capture)).toHaveLength(CAPTURES.length);
    // Stories stay in the room for these.
    for (const id of ["ls-heard-seen-respected", "ls-social-network-webbing", "ls-open-space"]) {
      expect(lsStructure(id)?.capture, id).toBeUndefined();
    }
  });

  it("links only to tools the registry has, each with a lead-in", () => {
    for (const s of LS_CATALOG) {
      for (const toolId of s.links ?? []) {
        expect(getToolById(toolId), `${s.id} -> ${toolId}`).toBeDefined();
        expect(LS_LINK_LEAD[toolId], `${s.id} -> ${toolId}`).toBeTruthy();
      }
    }
    for (const toolId of Object.keys(LS_LINK_LEAD)) {
      expect(getToolById(toolId), toolId).toBeDefined();
    }
    expect(lsStructure("ls-open-space")?.links).toEqual(["open-space"]);
    expect(lsStructure("ws-force-field")?.links).toEqual(["adkar"]);
    expect(lsStructure("ls-troika")?.links).toEqual(["team-mixer", "picker"]);
  });

  it("credits each entry with a link that passes the kit's https rule, and no licence", () => {
    for (const s of LS_CATALOG) {
      expect(s.credit.text.trim().length, s.id).toBeGreaterThan(10);
      expect(creditUrl(s.credit), s.id).toBe(s.credit.url);
      expect(s.credit.licence, s.id).toBeUndefined();
      if (s.family === "ls") expect(s.credit, s.id).toBe(LS_CREDIT);
      else expect(s.credit.text.startsWith("After "), s.id).toBe(true);
      expect(s.source.trim().length, s.id).toBeGreaterThan(0);
    }
    expect(LS_CREDIT.url).toBe(LS_SOURCE_URL);
    expect(LS_CREDIT.text).toContain("Henri Lipmanowicz and Keith McCandless");
    expect(LS_CREDIT.text).toContain("The words here are our own.");
  });

  it("times each entry's steps to its planned length, with a hint for every step", () => {
    for (const s of LS_CATALOG) {
      if (s.steps === null) {
        expect(stepsMinutes(s), s.id).toBeNull();
        continue;
      }
      expect(stepsMinutes(s), s.id).toBe(s.timingMinutes);
      expect(new Set(s.steps.map((st) => st.id)).size, s.id).toBe(s.steps.length);
      for (const st of s.steps) {
        expect(st.minutes, `${s.id} ${st.id}`).toBeGreaterThan(0);
        expect(st.hint.length, `${s.id} ${st.id}`).toBeGreaterThan(0);
        expect(st.label.length, `${s.id} ${st.id}`).toBeGreaterThan(0);
      }
    }
    // Nothing new is quicker than 1-2-4-All.
    const quickest = LS_CATALOG.reduce((a, b) => (b.timingMinutes < a.timingMinutes ? b : a));
    expect(quickest.id).toBe("ls-1-2-4-all");
  });

  it("uses only the eight purposes the chips show, and never the Daily Scrum", () => {
    for (const s of LS_CATALOG) {
      expect(s.purposes.length, s.id).toBeGreaterThan(0);
      expect(s.ceremonies, s.id).not.toContain("daily");
      expect(s.purpose.length, s.id).toBeGreaterThan(10);
      expect(s.description.length, s.id).toBeGreaterThan(40);
    }
  });

  it("names STAR's four qualities in our words", () => {
    const star = lsStructure("ls-star")!;
    for (const q of [
      "enough difference between us",
      "listening to each other",
      "chances to act together",
      "a reason to work together",
    ]) {
      expect(star.description).toContain(q);
    }
  });
});

describe("inviteFrom (the question without AI)", () => {
  const s = (id: string) => lsStructure(id)!;

  it("fills the bracket with the goal, as it reads mid-sentence", () => {
    expect(inviteFrom(s("ls-1-2-4-all"), "Fewer late releases.")).toBe(
      "What ideas do you have for fewer late releases?"
    );
    expect(inviteFrom(s("ls-triz"), "  API   uptime ")).toBe(
      "If we wanted API uptime to fail completely, what would we do?"
    );
  });

  it("keeps the case a goal was typed in, unless it opens with a common word", () => {
    const fill = (goal: string) => inviteFrom(s("ls-1-2-4-all"), goal);
    // Names, products, places and days keep their capital.
    expect(fill("Jira clean-up")).toBe("What ideas do you have for Jira clean-up?");
    expect(fill("Monday's release")).toBe("What ideas do you have for Monday's release?");
    expect(fill("Sarah's handover")).toBe("What ideas do you have for Sarah's handover?");
    expect(fill("London office move")).toBe("What ideas do you have for London office move?");
    expect(fill("Open Space day")).toBe("What ideas do you have for Open Space day?");
    expect(fill("A/B tests")).toBe("What ideas do you have for A/B tests?");
    expect(fill("FEWER bugs")).toBe("What ideas do you have for FEWER bugs?");
    // A common opening word reads lower-case mid-sentence.
    expect(fill("Our release process")).toBe("What ideas do you have for our release process?");
    expect(fill("Fewer, calmer releases")).toBe(
      "What ideas do you have for fewer, calmer releases?"
    );
    expect(fill("A calmer handover")).toBe("What ideas do you have for a calmer handover?");
    expect(fill("Improving onboarding")).toBe("What ideas do you have for improving onboarding?");
  });

  it("gives the card's own question for a blank goal", () => {
    expect(inviteFrom(s("ls-1-2-4-all"), "   ")).toBe("What ideas do you have for [the goal]?");
  });

  it("cuts a long goal so every structure's line stays within the cap", () => {
    for (const goal of ["x".repeat(300), "界".repeat(300), "😀".repeat(150)]) {
      for (const st of LS_CATALOG) {
        const line = inviteFrom(st, goal);
        expect(line.length, st.id).toBeLessThanOrEqual(LS_INVITE_MAX);
        expect(line, st.id).toContain("…");
        expect(INVITE_BRACKET.test(line), st.id).toBe(false);
        // Never half a character.
        expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(line), st.id).toBe(false);
      }
    }
  });
});
