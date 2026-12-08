import { exampleId } from "@/lib/utils/example-id";
import type { CandidateScore, HiringCandidate } from "@/lib/hiring/candidates/model";
import { EXAMPLE_PLAN_ID } from "../example-ids";

/**
 * The example plan's two candidates, in the kit's own store, under example
 * ids (so they never expire, never count and go with Clear example):
 *
 * - C-01: Sam's and Priya's panel scorecards both submitted, Facilitation
 *   2 points apart, and the debrief opened, so it shows "Talk about this
 *   first" and is in Compare;
 * - C-02: Sam's panel scorecard submitted and Priya's still a draft, so the
 *   debrief is waiting for Priya.
 *
 * Every note says what was said or done, as a scorecard should.
 */
export const EXAMPLE_CANDIDATE_IDS = [exampleId("hiring-c01"), exampleId("hiring-c02")] as const;

/** The example plan's panel questions (lib's buildExample), first of each competency. */
const PANEL = ["hq-1-1", "hq-2-1", "hq-3-1", "hq-4-1", "hq-5-1"] as const;

const card = (
  id: string,
  interviewer: string,
  scores: readonly (CandidateScore | null | undefined)[],
  notes: readonly (string | undefined)[],
  at: string,
  submitted: boolean
) => {
  const s: Record<string, CandidateScore | null> = {};
  const evidence: Record<string, string> = {};
  PANEL.forEach((q, i) => {
    if (scores[i] !== undefined) s[q] = scores[i]!;
    if (notes[i]) evidence[q] = notes[i]!;
  });
  return {
    id,
    stageId: "hs-panel",
    interviewer,
    scores: s,
    evidence,
    ...(submitted ? { submittedAt: at } : {}),
    updatedAt: at,
  };
};

export function buildExampleCandidates(now: Date = new Date()): HiringCandidate[] {
  const day = 24 * 60 * 60 * 1000;
  const at = (daysAgo: number) => new Date(now.getTime() - daysAgo * day).toISOString();
  return [
    {
      id: EXAMPLE_CANDIDATE_IDS[0],
      planId: EXAMPLE_PLAN_ID,
      label: "C-01",
      status: "interviewing",
      scorecards: [
        card(
          "hsc-c01-sam",
          "Sam",
          [4, 3, 3, 3, null],
          [
            "Planning had stalled on one story; they paused it, had everyone write their concern on a sticky, grouped them and asked the team a week later whether it helped.",
            "When the team asked them to pick a tool, they asked what each option would change for the team and let the team trial two.",
            "Waited a week on another team's API, then sat with that team's lead and agreed a stub so both could carry on.",
            "Said they would keep the Review short rather than skip it, and ask the manager which stakeholders most need to see the work.",
          ],
          at(2),
          true
        ),
        card(
          "hsc-c01-priya",
          "Priya",
          [2, 3, 2, 3, 2],
          [
            "Described changing one agenda, but couldn't say what they noticed that made them change it, or how it went.",
            "Gave the team the question back and agreed when they would decide; said they once stepped in too soon and why.",
            "Raised the blocker in a cross-team meeting; it moved after a fortnight, and they didn't follow it up in between.",
            "Would keep the Review and move it to a shorter slot; named who should be there and what they would look at.",
            "Ran one refinement with the Product Owner; talked about it in general terms with no example of a clearer item.",
          ],
          at(2),
          true
        ),
      ],
      debriefOpenedAt: at(1),
      createdAt: at(4),
      updatedAt: at(1),
    },
    {
      id: EXAMPLE_CANDIDATE_IDS[1],
      planId: EXAMPLE_PLAN_ID,
      label: "C-02",
      status: "interviewing",
      scorecards: [
        card(
          "hsc-c02-sam",
          "Sam",
          [3, 2, 3, 4, 3],
          [
            "Noticed two people had stopped talking in a retro and switched to writing first, then pairs; checked with both afterwards.",
            "Answered the team's question for them at first; said they now ask what the team has tried before helping.",
            "Mapped who owned the blocked environment, booked time with them and wrote down what was agreed.",
            "Explained what the Review is for, offered a shorter one, and asked the manager to join it.",
            "Paired with the Product Owner on acceptance criteria for two stories and showed the before and after.",
          ],
          at(1),
          true
        ),
        card(
          "hsc-c02-priya",
          "Priya",
          [3, 3],
          ["Gave a clear example of a meeting they rescued."],
          at(1),
          false
        ),
      ],
      createdAt: at(3),
      updatedAt: at(1),
    },
  ];
}
