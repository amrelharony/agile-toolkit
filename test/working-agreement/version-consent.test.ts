import { describe, expect, it } from "vitest";
import type { CharterRule, WorkingAgreement } from "@/lib/stores/workspace-types";
import {
  canPublish,
  emptyAgreement,
  hasUnpublishedChanges,
  latestVersion,
  normalizeAgreement,
  published,
  versionConsent,
  versionConsentWords,
  withConsent,
} from "@/lib/working-agreement/model";

/**
 * T071: Publish made a numbered version whatever the consent state and kept
 * no consent with it, so a version agreed by nobody read the same as one
 * everyone agreed to. A version now keeps each rule's consent counts and
 * the roster's size; one without everyone's consent to every rule reads as
 * a proposal. Publishing still doesn't wait for consent, and versions from
 * before keep loading, saying nothing about consent.
 */

const AT = "2026-12-15T10:00:00.000Z";
const ROSTER = [{ name: "Ana" }, { name: "Ben" }, { name: "Cy" }];

const rule = (id: string, text: string): CharterRule => ({
  id,
  category: "work",
  text,
  agreedBy: [],
  consent: [],
});

/** Everyone on ROSTER answers `vote` (Cy objects instead when `cyObjects`). */
const answered = (r: CharterRule, cyObjects = false): CharterRule =>
  withConsent(
    withConsent(withConsent(r, "Ana", "consent", AT), "Ben", "concern", AT, "Fridays"),
    "Cy",
    cyObjects ? "object" : "consent",
    AT
  );

const doc = (...rules: CharterRule[]): WorkingAgreement => ({ ...emptyAgreement(), rules });

describe("a published version keeps its consent", () => {
  it("keeps each rule's counts and the roster's size, never the names", () => {
    const v1 = latestVersion(
      published(doc(answered(rule("r1", "One"), true), rule("r2", "Two")), AT, ROSTER)
    )!;
    expect(v1.rosterSize).toBe(3);
    expect(v1.rules.map((r) => r.consent)).toEqual([
      { consented: 1, concerns: 1, objections: 1, of: 3 },
      { consented: 0, concerns: 0, objections: 0, of: 3 },
    ]);
    expect(JSON.stringify(v1)).not.toContain("Ana");
  });

  it("reads as a proposal unless every rule had everyone's consent", () => {
    const proposal = latestVersion(
      published(doc(answered(rule("r1", "One")), answered(rule("r2", "Two"), true)), AT, ROSTER)
    )!;
    expect(versionConsent(proposal)).toEqual({
      rules: 2,
      fullyConsented: 1,
      rosterSize: 3,
      proposal: true,
    });
    expect(versionConsentWords(proposal)).toBe("Proposal: 1 of 2 rules had everyone's consent");

    // A concern still consents; a missing answer doesn't.
    const agreed = latestVersion(published(doc(answered(rule("r1", "One"))), AT, ROSTER))!;
    expect(versionConsent(agreed)?.proposal).toBe(false);
    expect(versionConsentWords(agreed)).toBe("Agreed: the rule had everyone's consent");
    const halfAsked = withConsent(rule("r1", "One"), "Ana", "consent", AT);
    expect(versionConsent(latestVersion(published(doc(halfAsked), AT, ROSTER))!)?.proposal).toBe(
      true
    );
  });

  it("counts someone off the roster, and reads a team with no roster as consentOf does", () => {
    const withGuest = withConsent(answered(rule("r1", "One")), "Guest", "consent", AT);
    const v = latestVersion(published(doc(withGuest), AT, ROSTER))!;
    expect(v.rules[0].consent).toEqual({ consented: 3, concerns: 1, objections: 0, of: 4 });
    expect(versionConsent(v)?.proposal).toBe(false);

    const noRoster = latestVersion(
      published(doc(withConsent(rule("r1", "One"), "Ana", "consent", AT)), AT, [])
    )!;
    expect(noRoster.rosterSize).toBe(0);
    expect(versionConsentWords(noRoster)).toBe("Agreed: the rule had everyone's consent");
    expect(versionConsentWords(latestVersion(published(doc(rule("r1", "One")), AT, []))!)).toBe(
      "Proposal: 0 of 1 rule had everyone's consent"
    );
  });

  it("still publishes without consent, and an answer given later isn't a change to publish", () => {
    const draft = doc(rule("r1", "One"));
    expect(canPublish(draft)).toBe(true);
    const v1 = published(draft, AT, ROSTER);
    expect(v1.meta.version).toBe(1);
    const voted = { ...v1, rules: v1.rules.map((r) => answered(r)) };
    expect(hasUnpublishedChanges(voted)).toBe(false);
  });
});

describe("stored versions", () => {
  it("keep their consent through a reload", () => {
    const v1 = published(doc(answered(rule("r1", "One"), true)), AT, ROSTER);
    expect(normalizeAgreement(JSON.parse(JSON.stringify(v1))).versions).toEqual(v1.versions);
  });

  it("load from before consent was kept, saying nothing about it", () => {
    const old = normalizeAgreement({
      ...emptyAgreement(),
      rules: [rule("r1", "One")],
      meta: { version: 1, publishedAt: AT },
      versions: [
        { version: 1, publishedAt: AT, rules: [{ id: "r1", category: "work", text: "One" }] },
      ],
    });
    const v1 = old.versions![0];
    expect(v1).toEqual({
      version: 1,
      publishedAt: AT,
      rules: [{ id: "r1", category: "work", text: "One" }],
    });
    expect(versionConsent(v1)).toBeNull();
    expect(versionConsentWords(v1)).toBeNull();
  });

  it("drop counts that aren't counts, and read a version missing any as not kept", () => {
    const read = normalizeAgreement({
      ...emptyAgreement(),
      versions: [
        {
          version: 1,
          publishedAt: AT,
          rosterSize: -2,
          rules: [
            {
              id: "a",
              category: "work",
              text: "A",
              consent: { consented: 1, concerns: 0, objections: 0, of: 1 },
            },
            {
              id: "b",
              category: "work",
              text: "B",
              consent: { consented: "2", concerns: 0, objections: 0, of: 2 },
            },
          ],
        },
      ],
    }).versions![0];
    expect(read.rosterSize).toBeUndefined();
    expect(read.rules[0].consent).toEqual({ consented: 1, concerns: 0, objections: 0, of: 1 });
    expect(read.rules[1].consent).toBeUndefined();
    expect(versionConsent(read)).toBeNull();
    expect(versionConsent({ ...read, rosterSize: 2 })).toBeNull();
  });
});
