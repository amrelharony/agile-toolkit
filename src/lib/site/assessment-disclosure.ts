/**
 * What the assessment engine's panels say (lib/assessments, the tools plan's
 * phase 3), and Team Assessments' own lines beside them. Shared by every
 * tool that runs the engine's checks: Team Assessments, Feedback Studio,
 * Scrum Master Growth and Team Types. lib/site/disclosures re-exports them
 * for the privacy page; components import them from here, never through
 * disclosures.ts.
 *
 * A module of its own so the text ships only with the panels that show it
 * (they load on first use), never with every chunk disclosures.ts rides in.
 * No imports.
 *
 * Each line is true for a visitor (saved in this browser only, never
 * synced) and for the signed-in owner (rounds sync to the account), and is
 * a draft the owner approves (D2, D14). The AI line names everything the
 * summary task's input holds: scores, how many answered and the change
 * since the round before, never a name, a note or a round name.
 */

/** Beside a check's Ask Amr for a summary, shown only while the button will send. */
export const ASSESSMENT_AI_SENDS =
  "Sends this check's scores, how many people answered and how they changed since the last round to the AI service. No names, notes or round names.";

/**
 * Pass one phone round's note. `{minN}` is the check's minimum, which the
 * panel puts in (`passDeviceNote`); the privacy page quotes it with "enough".
 */
export const PASS_DEVICE_NOTE =
  "Each person answers in turn, then taps Done: their answers join the totals and leave the screen. Nothing per person is kept. Results show once {minN} people have answered, and no more answers join after that. The host may send the totals, without names, to an AI service for a summary.";

/** The pass-the-phone note with the check's minimum in it. */
export function passDeviceNote(minN: number): string {
  return PASS_DEVICE_NOTE.split("{minN}").join(String(minN));
}

/** On a sensitive check (conflict, safety, feedback about one person). */
export const ASSESSMENT_SENSITIVE_HOST_NOTE =
  "A host who opens the browser's developer tools could see each answer, and who sent it, before it joins the totals. For feedback about one person, ask someone other than that person to host.";

/** Under a check you answer alone, for a visitor. */
export const SELF_CHECK_SAVED_VISITOR = "Your answers are saved in this browser only.";

/** The same, for the signed-in owner (the house form, correction 15). */
export const SELF_CHECK_SAVED_OWNER =
  "Your answers are saved in this browser and synced to your own account.";

// ── Team Assessments (P3.1 Wording 1–4) ──────────────────────────────────

/** Under the check picker. */
export const TEAM_ASSESSMENT_HONESTY_LINE =
  "These checks are our own conversation starters, not validated tests. Scores never rank teams or people.";

/** Above the run panel, with the check's minimum. */
export function teamAssessmentRoomNote(minN: number): string {
  return `On phones, nobody sees what anyone answered, only who has. Results wait for ${minN} answers, and if everyone gives the same answer, the totals show it. Only the totals are saved.`;
}

/** Beside the stakeholders' Zombie Scrum check. */
export const TEAM_ASSESSMENT_STAKEHOLDER_NOTE =
  "Stakeholders answer a shorter set about what they see from outside. Run it as its own round, at a Sprint Review for example, and pair it with the team's round to see where the views differ.";

/** On Levels of conflict, which you answer alone. */
export const CONFLICT_CHECK_NOTE =
  "This check is for you alone. It never opens a live room, nothing in it can be sent to another tool, and it never shows while you present. If you ask Amr about your checks, he sees only each one's date and level. Describe the situation, not the people, and leave names out.";

// Chains append their own constants below this line.
