import type { AssessmentRound } from "@/lib/stores/workspace-types";
import { FEEDBACK_LIMITS, type FeedbackAsk, type FeedbackNote } from "@/lib/feedback-studio/state";
import { todayLocalISO } from "@/lib/utils/formatters";
import { exampleId } from "@/lib/utils/example-id";

/**
 * Feedback Studio's example: three notes (one given, two drafts, one of
 * which keeps a deliberate "always" so the checks show), an upward round
 * about "Alex (Scrum Master)" asked ten days ago with its totals (six
 * answers, one statement withheld), Alex's own view, a kept summary and a
 * plan, and a 360 about "Priya" still in setup. Every id is an example id,
 * so nothing here is counted, sent or offered "Add to the team", and the
 * recent-ask warning never fires on it.
 */

export const EXAMPLE_ASK_UPWARD = exampleId("fbask-alex");
export const EXAMPLE_ASK_COLLEAGUE = exampleId("fbask-priya");
export const EXAMPLE_ROUND_TEAM = exampleId("asmt-alex-team");
export const EXAMPLE_ROUND_OWN = exampleId("asmt-alex-own");

/** Counts per answer, "Not at all true" … "Completely true". */
const c = (...n: number[]) => n;
/** One person's answer at a point (1–5), as counts. */
const one = (point: number) => [1, 2, 3, 4, 5].map((p) => (p === point ? 1 : 0));

export interface FeedbackExample {
  notes: FeedbackNote[];
  asks: FeedbackAsk[];
  rounds: AssessmentRound[];
}

export function buildExample(now: Date): FeedbackExample {
  const at = (daysAgo: number) => new Date(now.getTime() - daysAgo * 86_400_000);
  const iso = (daysAgo: number) => at(daysAgo).toISOString();
  const day = (daysAgo: number) => todayLocalISO(at(daysAgo));

  const notes: FeedbackNote[] = [
    {
      id: exampleId("fbn-lee"),
      model: "sbi",
      kind: "keep",
      for: "Lee",
      parts: {
        situation: "In Tuesday's sprint review",
        behaviour: "you walked the stakeholders through the new checkout step by step",
        impact: "they asked us sharper questions, and we left with two clear asks",
        next: "Could you show the team how you prepared?",
      },
      status: "given",
      givenOn: day(4),
      createdAt: iso(6),
      updatedAt: iso(4),
    },
    {
      id: exampleId("fbn-priya"),
      model: "coin",
      kind: "change",
      for: "Priya",
      parts: {
        context: "I'd like to talk about how our releases have gone this month",
        observation: "the release notes always went out after the release, three times in a row",
        impact: "support heard about changes from customers before we told them",
        next: "Could we agree the notes go out the day before each release?",
      },
      status: "draft",
      createdAt: iso(3),
      updatedAt: iso(3),
    },
    {
      id: exampleId("fbn-sam"),
      model: "wrap",
      kind: "change",
      for: "Sam",
      parts: {
        context: "I lead the team and read the last six code reviews",
        seen: "four of the six reviews had a one-word comment, and two were approved within a minute",
        felt: "I felt unsure whether the changes were checked",
        matters: "the reviews, because they're how we catch bugs before our users do",
        next: "Could each review name one thing you checked?",
      },
      status: "draft",
      createdAt: iso(1),
      updatedAt: iso(1),
    },
  ];

  const asks: FeedbackAsk[] = [
    {
      id: EXAMPLE_ASK_COLLEAGUE,
      about: "colleague",
      subject: "Priya",
      role: "teammate",
      instrumentId: "feedback-teammate",
      version: 1,
      asked: true,
      invited: 6,
      createdAt: iso(1),
      updatedAt: iso(1),
    },
    {
      id: EXAMPLE_ASK_UPWARD,
      about: "me",
      subject: "Alex (Scrum Master)",
      role: "scrum-master",
      instrumentId: "feedback-scrum-master",
      version: 1,
      invited: 7,
      askedAt: iso(10),
      plan: "Share the why behind each change of priority in the team channel.\nAsk two people for their view before I give mine in planning.",
      createdAt: iso(12),
      updatedAt: iso(9),
    },
  ];

  const rounds: AssessmentRound[] = [
    {
      id: EXAMPLE_ROUND_TEAM,
      toolId: "feedback-studio",
      instrumentId: "feedback-scrum-master",
      version: 1,
      name: "Upward feedback (Scrum Master)",
      date: day(10),
      audience: "team",
      pairId: EXAMPLE_ASK_UPWARD,
      source: "room",
      responses: 6,
      minN: 5,
      // sm2 had four answers, so it was withheld and isn't here.
      counts: {
        c2: c(2, 2, 1, 1, 0),
        s1: c(0, 0, 1, 2, 3),
        s2: c(0, 0, 1, 3, 2),
        l1: c(0, 1, 2, 2, 1),
        p1: c(0, 0, 1, 2, 3),
        t1: c(0, 1, 3, 2, 0),
        t2: c(0, 2, 2, 2, 0),
        sm1: c(0, 1, 2, 3, 0),
      },
      summary: {
        text: "Help when stuck and Keeping promises read as strengths. Listening and Team and meetings are mixed, and Clear direction has the most room to grow.",
        focus: [
          {
            dimensionId: "clarity",
            text: "Before the next change of priority, write two lines on why it matters and share them with the team.",
            toolId: "decision-log",
          },
        ],
        source: "fallback",
        at: iso(9),
      },
      createdAt: iso(10),
      updatedAt: iso(9),
    },
    {
      id: EXAMPLE_ROUND_OWN,
      toolId: "feedback-studio",
      instrumentId: "feedback-scrum-master",
      version: 1,
      name: "Own view (Scrum Master)",
      date: day(10),
      audience: "self",
      pairId: EXAMPLE_ASK_UPWARD,
      source: "self",
      responses: 1,
      minN: 1,
      counts: {
        c2: one(4),
        s1: one(5),
        s2: one(4),
        sm2: one(4),
        l1: one(4),
        p1: one(4),
        t1: one(3),
        t2: one(3),
        sm1: one(4),
      },
      createdAt: iso(10),
      updatedAt: iso(10),
    },
  ];

  return { notes, asks, rounds };
}

/**
 * Said when the example's notes or rounds were left out because they would
 * pass what the tool keeps (someone's own rows are never pushed out to make
 * room): "added" when loading it, "brought back" for Clear example's Undo.
 */
export function exampleLeftOutLine(
  left: { notes: boolean; asks: boolean },
  verb: "added" | "brought back"
): string | null {
  if (!left.notes && !left.asks) return null;
  const what = !left.asks
    ? "The example notes weren't"
    : !left.notes
      ? "The example rounds weren't"
      : "The example wasn't";
  const keeps = [
    left.notes ? `${FEEDBACK_LIMITS.notes} notes` : "",
    left.asks ? `${FEEDBACK_LIMITS.asks} rounds` : "",
  ]
    .filter(Boolean)
    .join(" and ");
  return `${what} ${verb}: this keeps ${keeps} at most. Remove some of yours to make room.`;
}
