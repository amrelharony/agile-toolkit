import type { CharterRule, CharterVersion } from "@/lib/stores/workspace-types";
import { nameKey } from "@/lib/team/names";
import { consentOf, versionConsent } from "@/lib/working-agreement/model";

export interface Signatory {
  name: string;
  /** They answered every rule and objected to none. */
  signed: boolean;
}

/**
 * Who stands under the charter: everyone on the team, signed once they have consented to
 * every rule (with a concern counts, as in the consent lines), and an outsider who has.
 * With no team list it is whoever answered. `sealed` when every rule has everyone's consent.
 */
export function signatories(
  rules: readonly Pick<CharterRule, "consent" | "agreedBy">[],
  roster: readonly { name: string }[]
): { people: Signatory[]; sealed: boolean } {
  const answers = rules.map((r) => consentOf(r, roster));
  const agreed = answers.map((c) => new Set([...c.consented, ...c.concerns].map(nameKey)));
  const signs = (name: string) => rules.length > 0 && agreed.every((a) => a.has(nameKey(name)));
  const others: Signatory[] = [];
  const met = new Set(roster.map((m) => nameKey(m.name)));
  for (const c of answers) {
    for (const name of [...c.consented, ...c.concerns, ...c.objections]) {
      const key = nameKey(name);
      if (met.has(key)) continue;
      met.add(key);
      others.push({ name, signed: signs(name) });
    }
  }
  return {
    people: [
      ...roster.map((m) => ({ name: m.name, signed: signs(m.name) })),
      ...(roster.length > 0 ? others.filter((p) => p.signed) : others),
    ],
    sealed: rules.length > 0 && answers.every((c) => c.full),
  };
}

export type SealState = "agreed" | "proposed" | "unknown";

/** Whether a published version had everyone's consent; unknown from before that was kept. */
export function sealOf(v: CharterVersion): SealState {
  const c = versionConsent(v);
  return c ? (c.proposal ? "proposed" : "agreed") : "unknown";
}
