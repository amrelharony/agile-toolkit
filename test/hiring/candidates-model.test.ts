// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  CANDIDATES_FULL,
  CANDIDATES_TOO_BIG,
  CANDIDATE_GONE,
  CANDIDATE_MAX,
  CLOCK_SLACK_MS,
  SCORECARDS_FULL,
  SUBMITTED_SCORECARD_KEPT,
  candidateStoreProblem,
  candidatesOf,
  candidatesOfRemovedRoles,
  draftChanged,
  draftFromScorecard,
  hasScorecardErrors,
  hasSubmittedScores,
  newCandidate,
  readCandidate,
  readCandidates,
  restoreCandidates,
  scorecardFromDraft,
  scorecardProblems,
  scorecardRemoveProblem,
  stageQuestions,
  validateCandidate,
  validateDecision,
  withCandidate,
  withCandidateChanged,
  withScorecard,
  withScorecardRestored,
  withoutCandidates,
  type HiringCandidate,
  type HiringScorecard,
  type ScorecardDraft,
} from "@/lib/hiring/candidates/model";
import { USER_STATE_BLOB_MAX_BYTES, type HiringPlan } from "@/lib/stores/workspace-types";
import { jsonBytes } from "@/lib/utils/json-bytes";

/**
 * The Hiring Kit's candidate model (lib/hiring/candidates/model): the one
 * reader (shape only: a candidate of a missing plan and a draft's scores
 * for removed questions are kept), the form checks (a code, a scorecard's
 * evidence for every score, a decision's reason), the pure changes with
 * their caps, and the byte guard on the store.
 */

const AT = "2026-11-30T09:00:00.000Z";
const NOW = new Date("2026-12-01T09:00:00.000Z");

const plan: HiringPlan = {
  id: "hire_a",
  role: "Product Owner",
  template: "product-owner",
  status: "open",
  competencies: [
    { id: "c1", name: "Ordering the backlog", weight: 2 },
    { id: "c2", name: "Working with stakeholders", weight: 3 },
  ],
  questions: [
    {
      id: "q1",
      competencyId: "c1",
      text: "Tell me about a backlog you ordered.",
      kind: "past",
      lookFor: ["Value"],
    },
    {
      id: "q2",
      competencyId: "c2",
      text: "Tell me about a stakeholder you disagreed with.",
      kind: "past",
      lookFor: ["Listens"],
    },
    {
      id: "q3",
      competencyId: "c2",
      text: "Walk me through a hard trade-off you made.",
      kind: "situation",
      lookFor: ["Explains"],
    },
  ],
  stages: [
    {
      id: "s1",
      name: "Panel",
      minutes: 60,
      questionIds: ["q2", "q1"],
      interviewers: ["Ana", "Ben"],
    },
    { id: "s2", name: "Team chat", minutes: 30, questionIds: ["q3"], interviewers: [] },
  ],
  createdAt: AT,
  updatedAt: AT,
};

const candidate = (over: Partial<HiringCandidate> = {}): HiringCandidate => ({
  id: "hcand_1",
  planId: "hire_a",
  label: "C-01",
  status: "interviewing",
  scorecards: [],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

const card = (over: Partial<HiringScorecard> = {}): HiringScorecard => ({
  id: "hsc_1",
  stageId: "s1",
  interviewer: "Ana",
  scores: { q1: 3, q2: null },
  evidence: { q1: "Ordered by value and said why." },
  updatedAt: AT,
  ...over,
});

describe("readCandidates", () => {
  it("repairs a malformed row and drops one with no id or plan", () => {
    const read = readCandidates(
      [
        { id: "hcand_1", planId: "hire_a", label: 5, status: "mystery", scorecards: "x" },
        { id: "hcand_2", label: "No plan" },
        null,
        "text",
      ],
      NOW
    );
    expect(read).toHaveLength(1);
    expect(read[0]).toMatchObject({
      id: "hcand_1",
      label: "Unlabelled candidate",
      status: "interviewing",
      scorecards: [],
    });
  });

  it("keeps a candidate whose plan is missing, and a draft's score for a removed question", () => {
    const [c] = readCandidates(
      [candidate({ planId: "hire_gone", scorecards: [card({ scores: { gone: 2, q1: 4 } })] })],
      NOW
    );
    expect(c.planId).toBe("hire_gone");
    expect(c.scorecards[0].scores).toEqual({ gone: 2, q1: 4 });
  });

  it("keeps a repeated id once, cuts text to its caps, and drops bad scores and blank notes", () => {
    const long = "x".repeat(400);
    const read = readCandidates(
      [
        candidate({
          label: long,
          scorecards: [
            card({
              interviewer: long,
              scores: { q1: 7 as never, q2: 2, q3: "3" as never },
              evidence: { q1: long, q2: "   " },
            }),
          ],
          decision: { outcome: "hire", reason: long + long, at: AT },
        }),
        candidate({ label: "Second" }),
      ],
      NOW
    );
    expect(read).toHaveLength(1);
    const [c] = read;
    expect(c.label).toHaveLength(CANDIDATE_MAX.label);
    expect(c.scorecards[0].interviewer).toHaveLength(CANDIDATE_MAX.interviewer);
    expect(c.scorecards[0].scores).toEqual({ q2: 2 });
    expect(c.scorecards[0].evidence.q1).toHaveLength(CANDIDATE_MAX.evidence);
    expect(c.scorecards[0].evidence.q2).toBeUndefined();
    expect(c.decision?.reason).toHaveLength(CANDIDATE_MAX.reason);
  });

  it("keeps at most 6 scorecards, drops a decision without a reason, and an edit mark without a submit", () => {
    const cards = Array.from({ length: 8 }, (_, i) => card({ id: `hsc_${i}` }));
    const c = readCandidate(
      {
        ...candidate({ scorecards: cards }),
        decision: { outcome: "hire", reason: "  " },
        scorecards: [...cards, { ...card({ id: "hsc_e" }), editedAfterSubmit: true }],
      },
      NOW
    )!;
    expect(c.scorecards).toHaveLength(CANDIDATE_MAX.scorecards);
    expect(c.decision).toBeUndefined();
    const edited = readCandidate(
      candidate({ scorecards: [{ ...card(), editedAfterSubmit: true }] }),
      NOW
    )!;
    expect(edited.scorecards[0].editedAfterSubmit).toBeUndefined();
  });

  it("dates a candidate with no time by its scorecards, else now", () => {
    const fromCard = readCandidate(
      { id: "a", planId: "p", label: "A", scorecards: [card({ updatedAt: AT })] },
      NOW
    )!;
    expect(fromCard.updatedAt).toBe(AT);
    const timeless = readCandidate({ id: "b", planId: "p", label: "B" }, NOW)!;
    expect(timeless.updatedAt).toBe(NOW.toISOString());
  });

  it("dates a time past this device's clock now, beyond a day's slack", () => {
    const at = (ms: number) => new Date(NOW.getTime() + ms).toISOString();
    const ahead = readCandidate(
      {
        id: "a",
        planId: "p",
        label: "A",
        createdAt: at(400 * 86_400_000),
        updatedAt: at(400 * 86_400_000),
      },
      NOW
    )!;
    expect(ahead.updatedAt).toBe(NOW.toISOString());
    expect(ahead.createdAt).toBe(NOW.toISOString());
    const within = readCandidate(
      { id: "b", planId: "p", label: "B", createdAt: AT, updatedAt: at(CLOCK_SLACK_MS) },
      NOW
    )!;
    expect(within.updatedAt).toBe(at(CLOCK_SLACK_MS));
    expect(within.createdAt).toBe(AT);
  });
});

describe("candidates against plans", () => {
  it("lists a plan's candidates and the candidates of removed roles", () => {
    const list = [candidate(), candidate({ id: "b", planId: "hire_gone" })];
    expect(candidatesOf(list, "hire_a").map((c) => c.id)).toEqual(["hcand_1"]);
    expect(candidatesOfRemovedRoles(list, [plan]).map((c) => c.id)).toEqual(["b"]);
  });

  it("counts submitted scores of real candidates only, except on the example plan", () => {
    const submitted = card({ submittedAt: AT });
    expect(hasSubmittedScores([candidate({ scorecards: [card()] })], plan)).toBe(false);
    expect(hasSubmittedScores([candidate({ scorecards: [submitted] })], plan)).toBe(true);
    expect(
      hasSubmittedScores([candidate({ id: "example-x", scorecards: [submitted] })], plan)
    ).toBe(false);
    expect(
      hasSubmittedScores(
        [candidate({ id: "example-x", planId: "example-p", scorecards: [submitted] })],
        { id: "example-p" }
      )
    ).toBe(true);
  });

  it("gives a stage's questions in the stage's order, skipping removed ones", () => {
    expect(stageQuestions(plan, "s1").map((q) => q.id)).toEqual(["q2", "q1"]);
    const trimmed = { ...plan, questions: plan.questions.filter((q) => q.id !== "q2") };
    expect(stageQuestions(trimmed, "s1").map((q) => q.id)).toEqual(["q1"]);
    expect(stageQuestions(plan, "gone")).toEqual([]);
  });
});

describe("adding and removing candidates", () => {
  it("needs a code, not used for this role yet", () => {
    expect(validateCandidate({ label: "  " }, [])).toEqual({
      ok: false,
      errors: { label: "Give the candidate a code." },
    });
    expect(validateCandidate({ label: "c-01" }, [candidate()])).toEqual({
      ok: false,
      errors: { label: "c-01 is already a candidate for this role. Use another code." },
    });
    expect(validateCandidate({ label: "  C-02 " }, [candidate()])).toEqual({
      ok: true,
      values: { label: "C-02" },
    });
  });

  it("holds 20 real candidates at most, the example's never counted", () => {
    const full = Array.from({ length: CANDIDATE_MAX.candidates }, (_, i) =>
      candidate({ id: `c${i}` })
    );
    expect(withCandidate(full, newCandidate("C-99", "hire_a", "x", AT))).toBe(CANDIDATES_FULL);
    expect(withCandidate([], newCandidate("C-99", "hire_a", "x", AT))).toHaveLength(1);
    const examples = [candidate({ id: "example-a" }), candidate({ id: "example-b" })];
    expect(
      withCandidate([...full.slice(1), ...examples], newCandidate("C-99", "hire_a", "x", AT))
    ).toHaveLength(CANDIDATE_MAX.candidates + 2);
  });

  it("removes candidates and puts them back in their places", () => {
    const list = [candidate({ id: "a" }), candidate({ id: "b" }), candidate({ id: "c" })];
    const { list: kept, removed } = withoutCandidates(list, (c) => c.id !== "b");
    expect(kept.map((c) => c.id)).toEqual(["b"]);
    expect((restoreCandidates(kept, removed) as HiringCandidate[]).map((c) => c.id)).toEqual([
      "a",
      "b",
      "c",
    ]);
    expect(restoreCandidates(list, removed)).toHaveLength(3);
  });

  it("refuses an Undo that would pass 20 real candidates, all or nothing, the example's never counted", () => {
    const twenty = Array.from({ length: CANDIDATE_MAX.candidates }, (_, i) =>
      candidate({ id: `c${i}` })
    );
    // One removed, another added meanwhile: putting the first back makes 21.
    const { list: nineteen, removed } = withoutCandidates(twenty, (c) => c.id === "c3");
    const refilled = [...nineteen, candidate({ id: "c-new" })];
    expect(restoreCandidates(refilled, removed)).toBe(CANDIDATES_FULL);
    expect(restoreCandidates(nineteen, removed)).toHaveLength(CANDIDATE_MAX.candidates);
    const examples = withoutCandidates(
      [...twenty, candidate({ id: "example-a" })],
      (c) => c.id === "example-a"
    );
    expect(restoreCandidates(examples.list, examples.removed)).toHaveLength(
      CANDIDATE_MAX.candidates + 1
    );
  });

  it("changes one candidate and stamps it, or says it's gone", () => {
    const out = withCandidateChanged(
      [candidate()],
      "hcand_1",
      (c) => ({ ...c, status: "offer" }),
      "2026-12-01T10:00:00.000Z"
    );
    expect(out).toEqual([
      expect.objectContaining({ status: "offer", updatedAt: "2026-12-01T10:00:00.000Z" }),
    ]);
    expect(withCandidateChanged([candidate()], "gone", (c) => c, AT)).toBe(CANDIDATE_GONE);
    expect(withCandidateChanged([candidate()], "hcand_1", () => "No.", AT)).toBe("No.");
  });
});

describe("scorecards", () => {
  const questions = stageQuestions(plan, "s1");
  const draft = (over: Partial<ScorecardDraft> = {}): ScorecardDraft => ({
    stageId: "s1",
    interviewer: "Ana",
    choices: {},
    evidence: {},
    ...over,
  });

  it("tells unsaved work in the form from spacing and the stage alone", () => {
    const start = draft({ interviewer: "", choices: { q1: "3" }, evidence: { q1: "Said why." } });
    expect(draftChanged(start, { ...start, stageId: "s2" })).toBe(false);
    expect(draftChanged(start, { ...start, interviewer: "  " })).toBe(false);
    expect(draftChanged(start, { ...start, evidence: { q1: " Said why. ", q2: " " } })).toBe(false);
    expect(draftChanged(start, { ...start, interviewer: "Ana" })).toBe(true);
    expect(draftChanged(start, { ...start, choices: { q1: "3", q2: "na" } })).toBe(true);
    expect(draftChanged(start, { ...start, choices: { q1: "2" } })).toBe(true);
    expect(draftChanged(start, { ...start, evidence: { q1: "Said something else." } })).toBe(true);
  });

  it("saves a draft with a stage and an interviewer not already scoring it", () => {
    expect(hasScorecardErrors(scorecardProblems(draft(), questions, [], "Panel", "draft"))).toBe(
      false
    );
    const missing = scorecardProblems(
      draft({ stageId: "", interviewer: " " }),
      questions,
      [],
      "Panel",
      "draft"
    );
    expect(missing.stageId).toBe("Pick the stage.");
    expect(missing.interviewer).toBe("Say who interviewed.");
    const taken = scorecardProblems(
      draft({ interviewer: " ana " }),
      questions,
      [card()],
      "Panel",
      "draft"
    );
    expect(taken.interviewer).toBe("ana already has a scorecard for Panel.");
  });

  it("needs a score or Not asked for every question, and evidence for every score, to submit", () => {
    const blank = scorecardProblems(draft(), questions, [], "Panel", "submit");
    expect(blank.scores).toEqual({
      q2: "Pick a score, or Not asked.",
      q1: "Pick a score, or Not asked.",
    });
    const noEvidence = scorecardProblems(
      draft({ choices: { q1: "3", q2: "na" } }),
      questions,
      [],
      "Panel",
      "submit"
    );
    expect(noEvidence.scores).toEqual({});
    expect(noEvidence.evidence).toEqual({
      q1: "Write down the evidence for this score: what they said or did.",
    });
    const ok = scorecardProblems(
      draft({ choices: { q1: "3", q2: "na" }, evidence: { q1: "Ordered by value." } }),
      questions,
      [],
      "Panel",
      "submit"
    );
    expect(hasScorecardErrors(ok)).toBe(false);
  });

  it("refuses to submit with nothing scored, or on a stage with no question", () => {
    const allNotAsked = scorecardProblems(
      draft({ choices: { q1: "na", q2: "na" } }),
      questions,
      [],
      "Panel",
      "submit"
    );
    expect(allNotAsked.form).toBe("Score at least one question before you submit.");
    expect(scorecardProblems(draft(), [], [], "Panel", "submit").form).toBe(
      "This stage asks no question yet. Add its questions on the Plan tab."
    );
  });

  it("marks a save after Submit as changed only when a score or a note changed, and keeps the mark", () => {
    const submitted = card({ submittedAt: AT });
    const same = scorecardFromDraft(
      draftFromScorecard(submitted, questions),
      questions,
      submitted,
      submitted.id,
      "2026-12-02T09:00:00.000Z",
      true
    );
    expect(same.card.submittedAt).toBe(AT);
    expect(same.card.editedAfterSubmit).toBeUndefined();
    const rescored = scorecardFromDraft(
      draftFromScorecard(submitted, questions),
      questions,
      { ...submitted, scores: { q1: 3 } },
      submitted.id,
      AT,
      true
    );
    // q2 went from no score to Not asked: a change.
    expect(rescored.card.editedAfterSubmit).toBe(true);
    const renoted = scorecardFromDraft(
      { ...draftFromScorecard(submitted, questions), evidence: { q1: "Said something else." } },
      questions,
      submitted,
      submitted.id,
      AT,
      true
    );
    expect(renoted.card.editedAfterSubmit).toBe(true);
    const marked = { ...submitted, editedAfterSubmit: true as const };
    const again = scorecardFromDraft(
      draftFromScorecard(marked, questions),
      questions,
      marked,
      marked.id,
      AT,
      true
    );
    expect(again.card.editedAfterSubmit).toBe(true);
    // A score kept for a question the stage no longer asks doesn't count.
    const stale = { ...submitted, scores: { ...submitted.scores, gone: 2 as const } };
    const dropped = scorecardFromDraft(
      draftFromScorecard(stale, questions),
      questions,
      stale,
      stale.id,
      AT,
      true
    );
    expect(dropped.dropped).toBe(1);
    expect(dropped.card.editedAfterSubmit).toBeUndefined();
  });

  it("stamps the first submit, marks a later changed save as changed after, and drops removed questions' scores", () => {
    const first = scorecardFromDraft(
      draft({ choices: { q1: "4", q2: "na" }, evidence: { q1: " Clear example. ", q2: "" } }),
      questions,
      null,
      "hsc_new",
      AT,
      true
    );
    expect(first.card).toEqual({
      id: "hsc_new",
      stageId: "s1",
      interviewer: "Ana",
      scores: { q1: 4, q2: null },
      evidence: { q1: "Clear example." },
      submittedAt: AT,
      updatedAt: AT,
    });
    const later = scorecardFromDraft(
      { ...draftFromScorecard(first.card, questions), choices: { q1: "3", q2: "na" } },
      questions,
      first.card,
      "hsc_new",
      "2026-12-02T09:00:00.000Z",
      true
    );
    expect(later.card).toMatchObject({ submittedAt: AT, editedAfterSubmit: true });
    const stale = card({ scores: { q1: 2, gone: 3, alsoGone: null } });
    const saved = scorecardFromDraft(
      draftFromScorecard(stale, questions),
      questions,
      stale,
      stale.id,
      AT,
      false
    );
    expect(saved.dropped).toBe(2);
    expect(saved.card.scores).toEqual({ q1: 2 });
    expect(saved.card.submittedAt).toBeUndefined();
  });

  it("puts a removed scorecard back in its place, unless the candidate is full or the interviewer has another for that stage", () => {
    const three = candidate({
      scorecards: [card({ id: "s0" }), card({ id: "s2", interviewer: "Ben" })],
    });
    const back = withScorecardRestored(three, card({ id: "s1", interviewer: "Cy" }), 1, "Panel");
    expect((back as HiringCandidate).scorecards.map((s) => s.id)).toEqual(["s0", "s1", "s2"]);
    expect(withScorecardRestored(back as HiringCandidate, card({ id: "s1" }), 1, "Panel")).toBe(
      back
    );
    const six = candidate({
      scorecards: Array.from({ length: 6 }, (_, i) => card({ id: `s${i}`, interviewer: `I${i}` })),
    });
    expect(withScorecardRestored(six, card({ id: "old", interviewer: "Zed" }), 2, "Panel")).toBe(
      SCORECARDS_FULL
    );
    expect(withScorecardRestored(three, card({ id: "old", interviewer: "ana" }), 0, "Panel")).toBe(
      "ana already has a scorecard for Panel."
    );
  });

  it("keeps a submitted scorecard once the debrief has opened or a decision is in, never a draft", () => {
    const submitted = card({ submittedAt: AT });
    expect(scorecardRemoveProblem(candidate(), submitted)).toBeNull();
    expect(scorecardRemoveProblem(candidate({ debriefOpenedAt: AT }), submitted)).toBe(
      SUBMITTED_SCORECARD_KEPT
    );
    expect(
      scorecardRemoveProblem(
        candidate({ decision: { outcome: "hire", reason: "Strong.", at: AT } }),
        submitted
      )
    ).toBe(SUBMITTED_SCORECARD_KEPT);
    expect(scorecardRemoveProblem(candidate({ debriefOpenedAt: AT }), card())).toBeNull();
  });

  it("adds a scorecard up to 6 and replaces one by id", () => {
    const six = candidate({
      scorecards: Array.from({ length: 6 }, (_, i) => card({ id: `s${i}` })),
    });
    expect(withScorecard(six, card({ id: "new" }))).toBe(SCORECARDS_FULL);
    const replaced = withScorecard(six, card({ id: "s2", interviewer: "Zed" }));
    expect(typeof replaced).toBe("object");
    expect((replaced as HiringCandidate).scorecards[2].interviewer).toBe("Zed");
  });
});

describe("the decision", () => {
  it("needs hire or no hire and a reason", () => {
    expect(validateDecision({ outcome: null, reason: "" })).toEqual({
      ok: false,
      errors: {
        outcome: "Pick hire or no hire.",
        reason: "Say why, in terms of the competencies.",
      },
    });
    expect(validateDecision({ outcome: "no-hire", reason: " Gaps in facilitation. " })).toEqual({
      ok: true,
      values: { outcome: "no-hire", reason: "Gaps in facilitation." },
    });
  });
});

describe("the byte guard", () => {
  it("refuses a write that passes 512 KB and grows the store, and lets one that shrinks it through", () => {
    const big = (n: number) =>
      candidate({
        id: `big${n}`,
        scorecards: [
          card({
            evidence: Object.fromEntries(
              Array.from({ length: 40 }, (_, i) => [`q${i}`, "語".repeat(250)])
            ),
          }),
        ],
      });
    const many = Array.from({ length: 20 }, (_, i) => big(i));
    expect(jsonBytes({ candidates: many })).toBeGreaterThan(USER_STATE_BLOB_MAX_BYTES);
    expect(candidateStoreProblem(many, [])).toBe(CANDIDATES_TOO_BIG);
    expect(candidateStoreProblem(many.slice(1), many)).toBeNull();
    expect(candidateStoreProblem([candidate()], [])).toBeNull();
  });

  it("keeps 20 candidates at every cap in plain text under the limit", () => {
    const evidence = Object.fromEntries(
      Array.from({ length: 12 }, (_, i) => [`hq_${String(i).padStart(8, "0")}`, "x".repeat(250)])
    );
    const scores = Object.fromEntries(Object.keys(evidence).map((k) => [k, 4 as const]));
    const full = Array.from({ length: CANDIDATE_MAX.candidates }, (_, i) =>
      candidate({
        id: `hcand_${String(i).padStart(8, "0")}`,
        planId: "hire_00000000",
        label: "x".repeat(CANDIDATE_MAX.label),
        scorecards: Array.from({ length: CANDIDATE_MAX.scorecards }, (_, j) =>
          card({
            id: `hsc_${String(j).padStart(8, "0")}`,
            stageId: "hs_00000000",
            interviewer: "x".repeat(CANDIDATE_MAX.interviewer),
            scores,
            evidence,
            submittedAt: AT,
            editedAfterSubmit: true,
          })
        ),
        debriefOpenedAt: AT,
        decision: { outcome: "no-hire", reason: "x".repeat(CANDIDATE_MAX.reason), at: AT },
      })
    );
    expect(jsonBytes({ candidates: full })).toBeLessThan(USER_STATE_BLOB_MAX_BYTES);
  });
});
