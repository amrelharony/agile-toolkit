/**
 * The ways home can open: one of the book's scenes with Amr and his friends, or a film
 * drawn for this panel (scenes.ts knows both), the place it's set in, and the tool of the
 * toolkit it's about, which the panel's caption leads to. A visit plays one
 * (pick.ts says which); play.ts stages it.
 */

import { friendOf, type FriendId } from "@/components/agent/mascot/engine/company/scripts";
import { sceneOf, type SheetId } from "./scenes";

/** Where it's set: the team room comes with the page, the others are fetched (places.ts). */
export type PlaceId = "room" | "ahwa" | "roof" | "theatre" | "workshop";

export interface Opening {
  code: SheetId;
  place: PlaceId;
  /** A tool's id (lib/constants/tools.ts). */
  tool: string;
}

/** Line by line: the sheet, its place, its tool. New ones go at the end (pick.ts counts them). */
const LIST = `
a007 ahwa one-on-one
a008 room daci
a009 workshop standup
a037 room backlog-health
a038 room sprint-goal
a039 theatre backlog-health
a040 workshop refinement
a048 roof coaching-studio
a049 workshop root-cause
a050 theatre kanban
a051 ahwa flow-insights
a069 room maturity
a070 roof prioritizer
a071 workshop tech-debt
a072 workshop tech-debt
a080 ahwa oncall-roster
a081 workshop incident-commander
a082 roof cycle-time
a083 roof retro
a101 room ceremony-timer
a102 theatre release-planner
a103 theatre quality-cost
a104 room dod-builder
a112 roof hypothesis-tracker
a113 workshop riskiest-assumption
a114 ahwa stakeholder-map
a115 room planning-poker
a133 roof psych-safety
a134 room post-mortem
a135 theatre sprint-metrics
a136 workshop health-dashboard
a144 roof capacity-planner
a145 room capacity-planner
a146 ahwa standup
a147 room meeting-audit
a165 theatre user-interviews
a166 ahwa feedback-studio
a167 theatre refinement
a168 room story-mapper
a176 roof okrs
a177 room okrs
a178 theatre product-metrics
a179 ahwa ebm-dashboard
a197 ahwa impediments
a198 roof risk-register
a199 room kanban
a200 workshop notes-to-actions
a208 workshop working-agreement
a209 workshop dod-builder
a210 roof epic-roadmap
a211 workshop feature-flag-tracker
a229 roof release-readiness
a230 workshop control-map
a231 ahwa agentic-workflow
a232 workshop agentic-workflow
a240 workshop dependency-map
a241 room dependency-map
a242 theatre team-assessments
a243 ahwa know-each-other
a041 workshop kanban
a052 ahwa kanban
a073 workshop tech-debt
a084 roof cycle-time
a105 room dod-builder
a116 theatre riskiest-assumption
a137 room post-mortem
a148 ahwa meeting-audit
a169 theatre refinement
a180 theatre product-metrics
a201 room impediments
a212 workshop feature-flag-tracker
a233 workshop release-readiness
a244 roof team-topologies
a245 roof team-time
a246 room sprint
a247 room team-mixer
a248 theatre kickoff
a249 ahwa sprint-goal
a250 theatre sprint-review
i01 ahwa one-on-one
i02 room sprint-goal
i03 workshop incident-commander
i04 roof release-planner
i05 workshop value-stream
i06 theatre skills-matrix
i07 roof cycle-time
i08 workshop tech-debt
i09 room dod-builder
i10 roof retro
i11 roof backlog-health
i12 workshop hypothesis-tracker
i13 theatre stakeholder-map
i14 workshop post-mortem
i15 theatre health-dashboard
i16 roof capacity-planner
i17 theatre meeting-audit
i18 theatre user-interviews
i19 workshop refinement
i20 roof okrs
i21 roof ebm-dashboard
i22 workshop impediments
i23 ahwa feedback-studio
i24 workshop release-readiness
i25 workshop product-metrics
i26 roof risk-register
i27 ahwa agentic-workflow
i28 room dependency-map
i29 room know-each-other
i30 theatre kickoff
`;

export const OPENINGS: readonly Opening[] = LIST.trim()
  .split("\n")
  .map((line) => {
    const [code, place, tool] = line.split(" ");
    return { code: code as SheetId, place: place as PlaceId, tool };
  });

const BY_CODE = new Map<string, Opening>(OPENINGS.map((o) => [o.code, o]));
export const openingOf = (code: string | null | undefined): Opening | undefined =>
  code ? BY_CODE.get(code) : undefined;

/** Somebody's first visit: the team, lined up for a photo, one of them late. */
export const FIRST: SheetId = "a247";

/** These belong to the evening. */
export const isEvening = (o: Opening): boolean => sceneOf(o).evening || o.code === "a245";

/** Two of them go by what they are, as people do; these aren't called what their id says. */
const SHORT: Partial<Record<FriendId, string>> = { ahwa: "Ahwa Cup", hippo: "HiPPO" };

/** "Capacity Camel", "Duck and Octopus", "four friends". */
export function castNames(cast: readonly FriendId[]): string {
  if (cast.length > 2) return `${cast.length === 3 ? "three" : "four"} friends`;
  if (cast.length === 1) return friendOf(cast[0]).name;
  return cast.map((id) => SHORT[id] ?? id[0].toUpperCase() + id.slice(1)).join(" and ");
}
