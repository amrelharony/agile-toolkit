/**
 * The coaching agreement: how a coach and the one person they coach (and a
 * sponsor, for a three-way one) agree to work together. Its sections are a
 * sectioned format of our own (no body's template is named or copied); a
 * whole team's ways of working stay in Working Agreement and Kickoff's
 * Team Canvas.
 *
 * Helpers: what's wrong with the parties, whether everyone has agreed, and
 * whether a review is due. Pure and server-safe.
 */

import type { SectionDef, SectionFormat } from "@/lib/sectioned/model";
import {
  AGREEMENT_PARTY_ROLES,
  COACHING_MAX,
  type AgreementPartyRole,
  type CoachingAgreement,
  type CoachingAgreementParty,
} from "@/lib/stores/workspace-types";

const list = (id: string, label: string, max: number, prompt: string): SectionDef => ({
  id,
  label,
  prompt,
  kind: "list",
  max,
  required: false,
});

/** The agreement's sections, in our own words. */
export const AGREEMENT_FORMAT: SectionFormat = {
  id: "coaching-agreement",
  name: "Coaching agreement",
  useWhen: "You're starting to coach someone, or a sponsor asked for it.",
  lead: "purpose",
  sections: [
    {
      id: "purpose",
      label: "Why we're doing this",
      prompt: "What the coaching is for, in a sentence or two.",
      kind: "long",
      max: 1,
      required: false,
    },
    list(
      "goals",
      "What we hope will change",
      5,
      "What will be different when the coaching has worked."
    ),
    list(
      "how",
      "How we'll work",
      8,
      "How often and how long you meet, where, and what happens between sessions."
    ),
    list(
      "roles",
      "What each of us brings",
      6,
      "What the coach does, what the person coached does, and the sponsor's part if there is one."
    ),
    list(
      "privacy",
      "What stays between us",
      5,
      "What stays private, what may be shared, and with whom."
    ),
    list(
      "checks",
      "How we'll know it's working",
      5,
      "How and when you check that the coaching helps."
    ),
    list("ending", "How it ends", 4, "When or how the coaching ends, and what happens then."),
  ],
};

/** What each party is called on the page. */
export const PARTY_LABEL: Readonly<Record<AgreementPartyRole, string>> = {
  coach: "Coach",
  coachee: "Person coached",
  sponsor: "Sponsor",
};

const nameOf = (p: CoachingAgreementParty | undefined) => (p?.name ?? "").trim();

/**
 * What's wrong with an agreement's people, as sentences for the form; empty
 * when they're sound: the coach and the person coached each need a name,
 * every name fits its cap, and nobody is named twice.
 */
export function partyProblems(parties: readonly CoachingAgreementParty[]): string[] {
  const out: string[] = [];
  const byRole = new Map(parties.map((p) => [p.role, p]));
  if (!nameOf(byRole.get("coach"))) out.push("Name the coach.");
  if (!nameOf(byRole.get("coachee"))) out.push("Name the person you coach.");
  for (const p of parties) {
    if (nameOf(p).length > COACHING_MAX.who) {
      out.push(`${PARTY_LABEL[p.role]}'s name is over ${COACHING_MAX.who} characters.`);
    }
  }
  const seen = new Set<string>();
  for (const role of AGREEMENT_PARTY_ROLES) {
    const key = nameOf(byRole.get(role)).toLowerCase();
    if (!key) continue;
    if (seen.has(key)) out.push("Each person can take one part only.");
    seen.add(key);
  }
  return Array.from(new Set(out));
}

/** Whether a draft can be marked agreed: every party has ticked Agreed. */
export function canAgree(a: Pick<CoachingAgreement, "status" | "parties">): boolean {
  return (
    a.status === "draft" && a.parties.length >= 2 && a.parties.every((p) => Boolean(p.agreedAt))
  );
}

/** 14 hours: the review day starts this much before UTC midnight in the earliest time zone. */
const EARLIEST_ZONE_MS = 14 * 60 * 60 * 1000;

/**
 * Whether an agreed agreement's review is due on `today` (YYYY-MM-DD): its
 * review day has come, and no review was logged since that day began
 * (anywhere: a review's time is stored in UTC, the day is the coach's own).
 * "" (today not known yet, while the page hydrates) is never due.
 */
export function reviewDue(
  a: Pick<CoachingAgreement, "status" | "reviewOn" | "reviews">,
  today: string
): boolean {
  if (!today || a.status !== "agreed" || !a.reviewOn || a.reviewOn > today) return false;
  const dayStart = Date.parse(`${a.reviewOn}T00:00:00Z`) - EARLIEST_ZONE_MS;
  return !a.reviews.some((r) => Date.parse(r.at) >= dayStart);
}
