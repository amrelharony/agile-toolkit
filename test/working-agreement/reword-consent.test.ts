import { describe, expect, it } from "vitest";
import type { CharterRule } from "@/lib/stores/workspace-types";
import {
  consentOf,
  emptyAgreement,
  normalizeAgreement,
  withConsent,
  withRuleText,
} from "@/lib/working-agreement/model";

/**
 * T071: a hand edit that rewords a rule used to keep everyone's consent,
 * so answers given to the old words counted for words nobody had seen.
 * A new wording is asked again now: the answers move to `earlierConsent`,
 * with the wording they were given to, and come back if the rule is
 * reworded back. Case, spacing and a closing full stop aren't a new
 * wording, and a new category or description keeps the answers.
 */

const AT = "2026-12-15T10:00:00.000Z";
const ROSTER = [{ name: "Ana" }, { name: "Ben" }];

const base: CharterRule = {
  id: "r1",
  category: "communication",
  text: "Reply in Slack within 4 hours",
  agreedBy: [],
  consent: [],
};

const agreed = withConsent(withConsent(base, "Ana", "consent", AT), "Ben", "concern", AT, "Busy");

describe("rewording a rule by hand", () => {
  it("stops counting the answers given to the old wording, and keeps them with it", () => {
    expect(consentOf(agreed, ROSTER).full).toBe(true);
    const reworded = withRuleText(agreed, "Reply in Slack within 1 hour", undefined);
    expect(reworded.text).toBe("Reply in Slack within 1 hour");
    expect(reworded.consent).toEqual([]);
    expect(reworded.agreedBy).toEqual([]);
    expect(consentOf(reworded, ROSTER)).toMatchObject({ answered: 0, full: false });
    expect(reworded.earlierConsent).toEqual({
      text: "Reply in Slack within 4 hours",
      consent: agreed.consent,
    });
  });

  it("asks again for an older rule whose consent is only its agreedBy names", () => {
    const old: CharterRule = { ...base, agreedBy: ["Ana"], consent: undefined };
    const reworded = withRuleText(old, "Reply within a day", undefined);
    expect(reworded.agreedBy).toEqual([]);
    expect(reworded.consent).toEqual([]);
    expect(reworded.earlierConsent?.consent.map((c) => [c.name, c.vote])).toEqual([
      ["Ana", "consent"],
    ]);
  });

  it("keeps the answers for case, spacing or a closing full stop, a category or a description", () => {
    const tidied = withRuleText(agreed, "reply in Slack  within 4 hours.", undefined);
    expect(tidied.text).toBe("reply in Slack  within 4 hours.");
    expect(tidied.consent).toEqual(agreed.consent);
    expect(tidied.earlierConsent).toBeUndefined();
    const moved = withRuleText(agreed, agreed.text, "Weekdays only", "work");
    expect(moved).toMatchObject({ category: "work", description: "Weekdays only" });
    expect(moved.consent).toEqual(agreed.consent);
    expect(moved.agreedBy).toEqual(["Ana"]);
  });

  it("brings the answers back when it is reworded back, and keeps the newer ones then", () => {
    const reworded = withRuleText(agreed, "Reply within 1 hour", undefined);
    const back = withRuleText(reworded, "Reply in Slack within 4 hours", undefined);
    expect(back.consent).toEqual(agreed.consent);
    expect(back.agreedBy).toEqual(["Ana"]);
    expect(back.earlierConsent).toBeUndefined();

    // Answered again in between: going back swaps the two sets.
    const reanswered = withConsent(reworded, "Ana", "object", AT, "Too fast");
    const swapped = withRuleText(reanswered, "Reply in Slack within 4 hours", undefined);
    expect(swapped.consent).toEqual(agreed.consent);
    expect(swapped.earlierConsent).toEqual({
      text: "Reply within 1 hour",
      consent: reanswered.consent,
    });
  });

  it("keeps the last answers given across rewordings nobody answered", () => {
    const once = withRuleText(agreed, "Reply within 1 hour", undefined);
    const twice = withRuleText(once, "Reply within 2 hours", undefined);
    expect(twice.consent).toEqual([]);
    expect(twice.earlierConsent?.text).toBe("Reply in Slack within 4 hours");
    // A rule nobody had answered has nothing to keep.
    expect(withRuleText(base, "New words", undefined).earlierConsent).toBeUndefined();
  });
});

describe("reading earlier answers back", () => {
  it("keeps them through a stored document and drops a broken record", () => {
    const reworded = withRuleText(agreed, "Reply within 1 hour", undefined);
    const doc = normalizeAgreement({ ...emptyAgreement(), rules: [reworded] });
    expect(doc.rules[0].earlierConsent).toEqual(reworded.earlierConsent);
    expect(doc.rules[0].agreedBy).toEqual([]);

    const broken = normalizeAgreement({
      ...emptyAgreement(),
      rules: [
        { ...base, id: "a", earlierConsent: { text: "", consent: agreed.consent } },
        { ...base, id: "b", earlierConsent: { text: "Old", consent: [] } },
        { ...base, id: "c", earlierConsent: "Old" },
      ],
    });
    expect(broken.rules.map((r) => r.earlierConsent)).toEqual([undefined, undefined, undefined]);
    expect(broken.rules.every((r) => !("earlierConsent" in r))).toBe(true);
  });
});
