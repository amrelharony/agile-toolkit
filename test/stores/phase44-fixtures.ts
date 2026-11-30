/**
 * One full record of each Phase 44 workspace collection (the tools plan's
 * phase 3), every optional field set, for the store and CRUD tests. Chains
 * import them read-only; extra cases go in their own phase44-<chain> files.
 * The ADKAR document with its lenses is `ADKAR` in test/team/phase6-fixtures.
 */
import type { InstrumentMeta } from "@/lib/assessments/types";
import {
  ALL_TEAMS,
  SCRUM_PATTERN_LOG_ID,
  type AssessmentRound,
  type CoachingAgreement,
  type CoachingSession,
  type CommunitySession,
  type DelegationBoard,
  type HiringPlan,
  type KnowProfile,
  type MeddlersGame,
  type MotivatorSort,
  type MultiTeamRefinement,
  type OpenSpaceEvent,
  type OrgTeam,
  type PracticeCommunity,
  type PracticePlan,
  type ProductGame,
  type QuizBank,
  type QuizRun,
  type Reteaming,
  type RetroBoard,
  type ScrumPatternLog,
  type SmAudit,
  type SmGrowthStep,
  type StanceReading,
  type TeamInteraction,
  type TeamValueSet,
  type TrainingPlan,
  type ValuesSort,
  type WorkshopRun,
} from "@/lib/stores/workspace-types";

export const AT = "2026-11-30T09:00:00.000Z";
export const LATER = "2026-11-30T10:30:00.000Z";

/* The engines */

/**
 * A Team Types round, the one tool whose rounds carry a subject, on the
 * engine's sample check (the one instrument in the catalog at the pin). A
 * current statement and a retired one hold counts. The store's reader takes
 * it as it is. The CRUD doesn't: the sample is Team Assessments' check, and
 * a round may use only its own tool's checks. A test that writes a round
 * through `workspace.assessment_round` sends `TEAM_TYPES_ROUND` instead,
 * with `teamTypesCheck` in its catalog mock (below).
 */
export const ASSESSMENT_ROUND: AssessmentRound = {
  id: "asmt_1",
  toolId: "team-topologies",
  instrumentId: "_sample",
  version: 2,
  name: "Payments team check",
  date: "2026-11-27",
  audience: "team",
  subject: "orgteam_1",
  pairId: "pair_1",
  sprintId: "sprint_12",
  source: "count",
  responses: 6,
  minN: 3,
  counts: { "help-ask": [0, 1, 2, 2, 1], "pace-late": [1, 1, 2, 1, 1] },
  summary: {
    text: "Work waits on the one person who knows the ledger.",
    focus: [
      {
        dimensionId: "help",
        text: "Pair on the ledger so two people know it.",
        toolId: "retro-actions",
        sentTo: [{ route: "retro-action", targetId: "card_9", at: LATER }],
      },
    ],
    questions: ["Who else could pick up ledger work?"],
    source: "fallback",
    at: LATER,
  },
  note: "Counted from paper slips.",
  sentTo: [{ route: "retro-topic", targetId: "card_8", at: LATER }],
  createdAt: AT,
  updatedAt: LATER,
};

/** The id of the sample check's Team Types twin (`teamTypesCheck`). */
export const TEAM_TYPES_CHECK_ID = "_team-types";

/**
 * The sample check's twin under Team Types, for a test's catalog mock: the
 * catalog holds no Team Types check at the pin, and the CRUD refuses a round
 * on another tool's check. A vi.mock factory can't read this module's
 * imports, so it loads it and passes in the real sample's meta:
 *
 *   vi.mock("@/lib/assessments/catalog", async (importOriginal) => {
 *     const actual = await importOriginal<typeof import("@/lib/assessments/catalog")>();
 *     const { teamTypesCheck } = await import("../stores/phase44-fixtures");
 *     const twin = teamTypesCheck(actual.instrumentMeta("_sample")!);
 *     return {
 *       ...actual,
 *       instrumentMeta: (id: string | null | undefined) =>
 *         id === twin.id ? twin : actual.instrumentMeta(id),
 *     };
 *   });
 */
export function teamTypesCheck(sample: InstrumentMeta): InstrumentMeta {
  return {
    ...sample,
    id: TEAM_TYPES_CHECK_ID,
    toolId: "team-topologies",
    name: "Team types check",
  };
}

/** `ASSESSMENT_ROUND` on the Team Types twin, so the CRUD takes it (with the mock above). */
export const TEAM_TYPES_ROUND: AssessmentRound = {
  ...ASSESSMENT_ROUND,
  instrumentId: TEAM_TYPES_CHECK_ID,
};

export const QUIZ_BANK: QuizBank = {
  id: "quiz_1",
  toolId: "quiz",
  title: "Scrum events",
  about: "Five questions on the events.",
  questions: [
    {
      id: "qq_1",
      kind: "single",
      prompt: "Who attends the Sprint Retrospective?",
      options: ["The Scrum Team", "Only the Developers", "Stakeholders"],
      answer: [0],
      explain: "The whole Scrum Team inspects how the last Sprint went.",
      tags: ["events"],
      seconds: 30,
      checked: true,
      source: "bank",
      ref: "events-retro-1",
      sourceRef: { tool: "scrum-guide", id: "sprint-retrospective" },
    },
    {
      id: "qq_2",
      kind: "truefalse",
      prompt: "The Daily Scrum is 15 minutes.",
      options: ["True", "False"],
      answer: [0],
      checked: false,
      source: "ai",
    },
  ],
  defaultSeconds: 20,
  speed: true,
  board: "end",
  createdAt: AT,
  updatedAt: LATER,
};

/* P3.2, Coaching Studio */

export const COACHING_SESSION: CoachingSession = {
  id: "csession_1",
  model: "grow",
  title: "Leading the next review",
  self: false,
  who: "Ana",
  whoMemberId: "member_ana",
  agreementId: "cagree_1",
  about: "Wants to run the review without slides.",
  kind: "next-step",
  date: "2026-11-26",
  sections: {
    goal: [{ id: "g1", text: "Run the review from the product" }],
    will: [
      {
        id: "w1",
        text: "Ask two stakeholders for a question each",
        owner: "Ana",
        due: "2026-12-05",
        sentTo: [{ route: "retro-action", targetId: "card_7", at: LATER }],
      },
    ],
  },
  scale: { now: 4, wanted: 8 },
  words: ["stuck", "fog"],
  status: "done",
  doneAt: LATER,
  createdAt: AT,
  updatedAt: LATER,
};

export const COACHING_AGREEMENT: CoachingAgreement = {
  id: "cagree_1",
  title: "Coaching Ana this quarter",
  parties: [
    { role: "coach", name: "Sam", memberId: "member_sam", agreedAt: AT },
    { role: "coachee", name: "Ana", memberId: "member_ana", agreedAt: AT },
    { role: "sponsor", name: "Lee" },
  ],
  sections: { goals: [{ id: "a1", text: "Facilitate without taking over" }] },
  reviewOn: "2027-01-15",
  reviews: [{ at: LATER, note: "Going well." }],
  status: "agreed",
  agreedAt: AT,
  endedAt: LATER,
  createdAt: AT,
  updatedAt: LATER,
};

export const STANCE_READING: StanceReading = {
  id: "stance_1",
  date: "2026-11-27",
  source: "team",
  points: { facilitator: 5, coach: 3, "note-taker": 2 },
  answers: 6,
  note: "More facilitating than we thought.",
  createdAt: AT,
};

export const PRACTICE_PLAN: PracticePlan = {
  id: "practice_1",
  scene: "own",
  who: "Product Owner",
  about: "The backlog has 300 items and nobody orders it.",
  want: "Agree to prune it together.",
  worry: "They feel blamed.",
  stance: "defensive",
  push: "realistic",
  takeaways: [{ id: "t1", kind: "opener", text: "Start from what they want the product to do." }],
  practices: 2,
  lastPractisedAt: LATER,
  createdAt: AT,
  updatedAt: LATER,
};

/* P3.4, Know Each Other */

export const KNOW_PROFILE: KnowProfile = {
  id: "know_1",
  name: "Ana",
  memberId: "member_ana",
  manual: {
    heads: [{ id: "best-time", label: "Best time to reach me" }],
    answers: { "best-time": [{ id: "a1", text: "Mornings, before stand-up" }] },
  },
  map: {
    heads: [{ id: "hobbies", label: "Hobbies" }],
    items: { hobbies: [{ id: "m1", text: "Climbing" }] },
  },
  facts: [{ id: "f1", text: "Grew up on a boat", playedAt: LATER }],
  windows: [
    {
      setId: "how-i-work",
      self: ["calm", "curious"],
      peers: { counts: { calm: 3, curious: 2 }, people: 4, how: "pass", at: LATER },
    },
  ],
  repliedAt: AT,
  createdAt: AT,
  updatedAt: LATER,
};

/* P3.5, Scrum Guide & Patterns, Quiz and Scrum Master Growth */

export const SCRUM_PATTERN_LOG: ScrumPatternLog = {
  id: SCRUM_PATTERN_LOG_ID,
  marks: [
    {
      id: "mark_1",
      patternId: "yesterdays-weather",
      status: "trying",
      since: "2026-11-02",
      note: "Forecast from the last three sprints.",
      reviewedAt: "2026-11-25",
      sentTo: [{ route: "retro-action", targetId: "card_6", at: LATER }],
      updatedAt: LATER,
    },
    {
      id: "mark_2",
      patternId: "kaizen-pulse",
      status: "using",
      since: "2026-10-01",
      updatedAt: AT,
    },
  ],
  createdAt: AT,
  updatedAt: LATER,
};

export const QUIZ_RUN: QuizRun = {
  id: "qrun_1",
  source: { quizId: "quiz_1" },
  title: "Scrum events",
  mode: "live",
  day: "2026-11-28",
  finishedAt: LATER,
  players: 8,
  questions: [
    {
      prompt: "Who attends the Sprint Retrospective?",
      topic: "events",
      guideRef: "sprint-retrospective",
      answered: 8,
      right: 6,
    },
    { prompt: "The Daily Scrum is 15 minutes.", answered: 0, right: 0, skipped: true },
  ],
  createdAt: AT,
  updatedAt: LATER,
};

export const SM_AUDIT: SmAudit = {
  id: "saud_1",
  version: 1,
  day: "2026-11-28",
  lines: [
    {
      itemId: "goal-visible",
      answer: "partly",
      sentTo: [{ route: "retro-action", targetId: "card_5", at: LATER }],
    },
    {
      itemId: "review-real",
      answer: "no",
      sentTo: [{ route: "retro-topic", targetId: "card_4", at: LATER }],
    },
    { itemId: "dod-used", answer: "yes" },
  ],
  note: "Reviews are still demos.",
  createdAt: AT,
  updatedAt: LATER,
};

export const SM_GROWTH_STEP: SmGrowthStep = {
  id: "gstep_1",
  area: "facilitation",
  text: "Run one retro with a format the team hasn't tried",
  why: "We always do the same three columns.",
  source: "ai",
  status: "done",
  due: "2026-12-01",
  doneAt: "2026-11-29",
  roundId: "asmt_2",
  evidence: [{ id: "ev1", day: "2026-11-29", text: "Ran a sailboat retro." }],
  createdAt: AT,
  updatedAt: LATER,
};

/* P3.6, Training Planner, the Community of Practice Kit and the Hiring Kit */

export const TRAINING_PLAN: TrainingPlan = {
  id: "tplan_1",
  title: "Writing good acceptance criteria",
  audience: "Developers and testers",
  minutes: 90,
  date: "2026-12-10",
  startTime: "14:00",
  objectives: [
    { id: "o1", text: "Write criteria a tester can check" },
    { id: "o2", text: "Spot a criterion that hides a second story" },
  ],
  modules: [
    {
      id: "m1",
      title: "From vague to checkable",
      parts: [
        {
          c: "connections",
          minutes: 10,
          activity: "Share a story that came back from testing.",
          tool: "icebreaker",
          structure: "ls-impromptu-networking",
          materials: ["Sticky notes"],
        },
        { c: "concepts", minutes: 15, activity: "Three signs of a checkable criterion." },
        { c: "practice", minutes: 30, activity: "Rewrite five real criteria in pairs." },
        { c: "conclusions", minutes: 10, activity: "One change for the next refinement." },
      ],
      serves: ["o1", "o2"],
      breakAfter: 10,
    },
  ],
  deliveries: [
    {
      id: "d1",
      date: "2026-11-20",
      people: 12,
      roti: [0, 1, 3, 5, 3],
      source: "count",
      change: "Bring real stories from the backlog.",
      moduleIds: ["m1"],
      createdAt: LATER,
    },
  ],
  questions: [
    {
      id: "tq1",
      text: "How do we write criteria for a spike?",
      sentTo: [{ route: "retro-topic", targetId: "card_3", at: LATER }],
    },
  ],
  communityId: "cop_1",
  skillId: "skill_1",
  sourceRef: { tool: "community-of-practice", id: "topic_2" },
  createdAt: AT,
  updatedAt: LATER,
};

export const PRACTICE_COMMUNITY: PracticeCommunity = {
  id: "cop_1",
  name: "Testing guild",
  kind: "guild",
  status: "active",
  brief: "Testers and developers who care about quality, across the four teams.",
  sections: { purpose: [{ id: "p1", text: "Share what we learn about testing", owner: "Ana" }] },
  coordinators: ["Ana"],
  members: [
    { id: "mem1", name: "Ana", team: "Payments", role: "core", joinedAt: "2026-09-01" },
    { id: "mem2", name: "Bo", role: "drop-in" },
  ],
  cadence: { every: "fortnightly", from: "2026-09-03", time: "12:30", minutes: 60 },
  topics: [
    {
      id: "topic_1",
      title: "Contract tests for the ledger",
      detail: "Which tool, and who owns them?",
      proposedBy: "Sam",
      votes: 4,
      status: "done",
      createdAt: AT,
      doneIn: "cops_1",
      sourceRef: { tool: "training-planner", id: "tq1", doc: "tplan_1" },
    },
    { id: "topic_2", title: "Testing in production", votes: 2, status: "open", createdAt: LATER },
  ],
  pulses: [
    {
      id: "pulse_1",
      at: "2026-11-26",
      source: "count",
      responses: 7,
      counts: {
        value: [0, 0, 1, 4, 2],
        voice: [0, 1, 2, 3, 1],
        use: [0, 0, 3, 3, 1],
        people: [0, 1, 1, 3, 2],
        invite: [0, 0, 2, 2, 3],
      },
    },
  ],
  createdAt: AT,
  updatedAt: LATER,
};

export const COMMUNITY_SESSION: CommunitySession = {
  id: "cops_1",
  communityId: "cop_1",
  date: "2026-11-26",
  title: "Contract tests, round one",
  format: "lean-coffee",
  host: "Ana",
  topicIds: ["topic_1"],
  attendees: 9,
  notes: "Two teams will try Pact.",
  takeaways: [
    {
      id: "tk1",
      text: "Try Pact on the ledger for one sprint",
      sentTo: [{ route: "decision", targetId: "dec_1", at: LATER }],
    },
  ],
  createdAt: AT,
  updatedAt: LATER,
};

export const HIRING_PLAN: HiringPlan = {
  id: "hire_1",
  role: "Scrum Master",
  template: "scrum-master",
  summary: "A Scrum Master for the Payments team.",
  status: "closed",
  competencies: [
    {
      id: "c1",
      name: "Facilitation",
      why: "The team's events need a steady hand.",
      weight: 3,
      low: "Runs the agenda as written.",
      high: "Changes the format when the room needs it.",
      bankId: "sm-facilitation",
    },
  ],
  questions: [
    {
      id: "hq1",
      competencyId: "c1",
      text: "Tell me about a meeting you ran that wasn't going well. What did you change?",
      kind: "past",
      lookFor: ["Noticed a real signal in the room", "Changed the format, not just the pace"],
      followUps: ["How did you know it helped?"],
      bankId: "sm-facilitation-1",
    },
  ],
  stages: [
    {
      id: "st1",
      name: "Panel",
      minutes: 60,
      questionIds: ["hq1"],
      interviewers: ["Ana", "Sam"],
    },
  ],
  lockedAt: AT,
  closedAt: LATER,
  copiedFrom: "hire_0",
  createdAt: AT,
  updatedAt: LATER,
};

/* P3.7, the Management Kit */

export const DELEGATION_BOARD: DelegationBoard = {
  id: "dlg_1",
  title: "Who decides what in Payments",
  note: "Agreed at the quarterly planning.",
  leader: "Engineering manager",
  team: "Payments team",
  areas: [
    {
      id: "area_1",
      text: "Which tools we use",
      situation: "A new test framework is on the table.",
      level: 5,
      agreedAt: LATER,
      reviewBy: "2027-02-01",
      note: "The team decides; the manager hears first.",
      lastRound: { at: LATER, source: "room", responses: 6, counts: [0, 0, 1, 1, 3, 1, 0] },
      history: [{ at: AT, level: 4 }],
      sentTo: [{ route: "agreement-rule", targetId: "rule_1", at: LATER }],
    },
  ],
  createdAt: AT,
  updatedAt: LATER,
};

export const MOTIVATOR_SORT: MotivatorSort = {
  id: "mot_1",
  kind: "personal",
  person: "Ana",
  teamMemberId: "member_ana",
  date: "2026-11-24",
  order: [
    "curiosity",
    "mastery",
    "freedom",
    "relatedness",
    "goal",
    "acceptance",
    "honour",
    "order",
    "power",
    "status",
  ],
  points: [9, 3, 4, 8, 1, 7, 6, 2, 5, 0],
  ballots: 1,
  source: "sorts",
  change: "Moving to a new team",
  moves: { curiosity: 1, order: -1, status: 0 },
  changeCounts: { curiosity: [0, 1, 4] },
  changeBallots: 5,
  createdAt: AT,
  updatedAt: LATER,
};

export const VALUES_SORT: ValuesSort = {
  id: "vals_1",
  person: "Ana",
  teamMemberId: "member_ana",
  date: "2026-11-24",
  piles: { openness: "most", trust: "most", speed: "less", "own-1": "some" },
  top: ["openness", "trust"],
  custom: [{ id: "own-1", name: "Curiosity at work", meaning: "We ask before we assume." }],
  createdAt: AT,
  updatedAt: LATER,
};

export const TEAM_VALUE_SET: TeamValueSet = {
  id: "tvs_1",
  title: "Payments team values",
  note: "From the offsite.",
  date: "2026-11-25",
  shortlist: ["openness", "trust", "learning", "own-1"],
  points: { openness: 12, trust: 9, learning: 4, "own-1": 2 },
  counts: { openness: 4, trust: 3 },
  ballots: 6,
  source: "room",
  agreed: ["openness", "trust"],
  agreedAt: LATER,
  custom: [{ id: "own-1", name: "Curiosity at work", meaning: "We ask before we assume." }],
  lines: [
    {
      id: "line_1",
      valueId: "openness",
      text: "We say when we're stuck the same day",
      sentTo: [{ route: "agreement-rule", targetId: "rule_2", at: LATER }],
    },
  ],
  createdAt: AT,
  updatedAt: LATER,
};

/* P3.8, workshop runs, Open Space and the product games */

export const WORKSHOP_RUN: WorkshopRun = {
  id: "wsrun_1",
  structureId: "ls-1-2-4-all",
  title: "Ideas for faster reviews",
  invite: "How might we get feedback from users every sprint?",
  date: "2026-11-27",
  people: 12,
  sections: {
    ideas: [
      {
        id: "i1",
        text: "Invite two users to every review",
        owner: "Ana",
        sentTo: [{ route: "backlog-story", targetId: "story_9", at: LATER }],
        votes: 5,
        strength: 4,
        colour: "how",
        colourVotes: [1, 4, 2],
        effort: 2,
        impact: 4,
        covers: "q1",
      },
    ],
    questions: [{ id: "q1", text: "Who are our users this quarter?" }],
  },
  status: "done",
  doneAt: LATER,
  createdAt: AT,
  updatedAt: LATER,
};

export const OPEN_SPACE_EVENT: OpenSpaceEvent = {
  id: "ospace_1",
  title: "Engineering open space",
  theme: "What would make our releases boring?",
  date: "2026-11-27",
  spaces: [
    { id: "main-hall", name: "Main hall", seats: 40 },
    { id: "room-b", name: "Room B" },
  ],
  slots: [
    { id: "slot-1", label: "Morning", start: "10:00", minutes: 45 },
    { id: "slot-2", label: "After lunch" },
  ],
  sessions: [
    {
      id: "oss_1",
      text: "Testing in production",
      note: "What we'd need first.",
      col: "main-hall",
      row: "slot-1",
      order: 0,
      shift: 0,
      ref: "starter-1",
      owner: "Ana",
      sentTo: [{ route: "backlog-story", targetId: "story_8", at: LATER }],
      interest: 14,
      notes: ["Feature flags first"],
      actions: [
        {
          id: "act1",
          text: "List the flags we already have",
          owner: "Sam",
          sentTo: [{ route: "retro-action", targetId: "card_2", at: LATER }],
        },
      ],
    },
    { id: "oss_2", text: "Release notes nobody reads", col: null, row: null, order: 0 },
  ],
  status: "closed",
  proceedings: "Two sessions, three actions.",
  closedAt: LATER,
  createdAt: AT,
  updatedAt: LATER,
};

export const PRODUCT_GAME: ProductGame = {
  id: "pgame_1",
  kind: "tree",
  title: "Checkout app",
  question: "What should the app do next?",
  date: "2026-11-27",
  branches: [{ id: "payments", label: "Payments" }],
  leaves: [
    {
      id: "leaf_1",
      text: "Pay by bank transfer",
      note: "Asked for by three shops.",
      col: "near",
      row: "payments",
      order: 0,
      shift: 1,
      ref: "starter-2",
      owner: "Bo",
      sentTo: [{ route: "backlog-story", targetId: "story_7", at: LATER }],
      wasRing: "later",
      votes: 3,
    },
  ],
  boxes: [{ id: "box_1", team: "Blue", sections: { name: [{ id: "b1", text: "TapPay" }] } }],
  answers: [
    {
      id: "ans_1",
      text: "It paid out the same day",
      owner: "Ana",
      sentTo: [{ route: "hypothesis", targetId: "hyp_1", at: LATER }],
      votes: 2,
    },
  ],
  themes: [{ id: "th_1", name: "Faster money", answerIds: ["ans_1"] }],
  status: "finished",
  finishedAt: LATER,
  createdAt: AT,
  updatedAt: LATER,
};

/* P3.10, Team Types, Reteaming, the Team Structure Game and multi-team Refinement */

export const ORG_TEAM: OrgTeam = {
  id: "orgteam_1",
  name: "Payments",
  type: "stream-aligned",
  purpose: "Card payments for small shops.",
  members: ["Ana", "Sam"],
  size: 2,
  areas: [{ id: "area-1", name: "Checkout", complexity: "complicated" }],
  offers: "A payments API other teams can call.",
  contact: "#payments on chat",
  ours: true,
  watch: [{ id: "w1", text: "Two people know the ledger.", addedAt: LATER, from: "rules" }],
  createdAt: AT,
  updatedAt: LATER,
};

/** The other side of TEAM_INTERACTION. */
export const OTHER_ORG_TEAM: OrgTeam = {
  id: "orgteam_2",
  name: "Platform",
  type: "platform",
  createdAt: AT,
  updatedAt: AT,
};

export const TEAM_INTERACTION: TeamInteraction = {
  id: "tint_1",
  from: "orgteam_2",
  to: "orgteam_1",
  mode: "facilitating",
  status: "active",
  purpose: "Help Payments move to the new pipeline.",
  until: "2027-01-15",
  note: "Two days a week.",
  createdAt: AT,
  updatedAt: LATER,
};

export const RETEAMING: Reteaming = {
  id: "reteam_1",
  title: "Payments grows into two teams",
  pattern: "grow-and-split",
  status: "planned",
  why: "Nine people is too many for one stand-up.",
  date: "2027-01-04",
  teams: ["Payments", "Payouts"],
  people: [
    { id: "p1", label: "Ana", from: "Payments", to: "Payouts", role: "Developer" },
    { id: "p2", label: "Sam", from: "Payments", to: "Payments" },
  ],
  checklist: [
    {
      id: "chk1",
      text: "Tell the stakeholders who to ask now",
      when: "before",
      done: true,
      owner: "Ana",
      due: "2026-12-20",
    },
  ],
  notes: "Keep the stand-up time.",
  appliedAt: LATER,
  checkInOn: "2027-02-01",
  sentTo: [{ route: "decision", targetId: "dec_2", at: LATER }],
  createdAt: AT,
  updatedAt: LATER,
};

export const MEDDLERS_GAME: MeddlersGame = {
  id: "meddlers_1",
  title: "How should Payments grow?",
  context: "Two new people join in January.",
  peopleFrom: "roles",
  people: [
    { id: "person-1", label: "Developer 1", memberId: "member_ana" },
    { id: "person-2", label: "Tester" },
  ],
  structures: [
    {
      id: "structure-1",
      name: "As today",
      today: true,
      teams: [
        {
          id: "team-1",
          name: "Payments",
          type: "stream-aligned",
          people: ["person-1", "person-2"],
        },
      ],
      note: "One team of nine.",
    },
    {
      id: "structure-2",
      name: "Split by flow",
      teams: [
        { id: "team-1", name: "Payins", people: ["person-1"] },
        { id: "team-2", name: "Payouts", people: ["person-2"] },
      ],
    },
  ],
  challenges: [{ id: "challenge-1", text: "A bank changes its API overnight", deckId: "deck-3" }],
  ratings: [
    {
      structureId: "structure-1",
      challengeId: "challenge-1",
      score: 2.5,
      source: "room",
      answers: 6,
    },
  ],
  chosenId: "structure-2",
  reteamingId: "reteam_1",
  createdAt: AT,
  updatedAt: LATER,
};

export const MULTI_TEAM_REFINEMENT: MultiTeamRefinement = {
  id: "mtref_1",
  title: "Q1 joint refinement",
  date: "2026-11-27",
  teams: ["Payments", "Platform"],
  picks: [
    {
      storyId: "story_1",
      team: "Payments",
      also: ["Platform"],
      question: "Can the pipeline run contract tests?",
      questionFor: "Platform",
      sentTo: [{ route: "dependency", targetId: "dep_1", at: LATER }],
    },
  ],
  status: "closed",
  closedAt: LATER,
  createdAt: AT,
  updatedAt: LATER,
};

/* Fields Phase 44 adds to existing records */

/** An overall retro: the board's teams, a card's team and an action all of them take. */
export const RETRO_OVERALL: RetroBoard = {
  id: "retro:current",
  format: { id: "start-stop-continue", name: "Start, Stop, Continue", columns: [] } as never,
  phase: "actions",
  cards: [
    {
      id: "c1",
      columnKey: "stop",
      text: "Releasing on Fridays",
      votes: 3,
      groupedWith: null,
      isActionItem: false,
      assignee: "",
      discussing: false,
      team: "Payments",
    },
    {
      id: "c2",
      columnKey: "start",
      text: "Share one test environment",
      votes: 0,
      groupedWith: null,
      isActionItem: true,
      assignee: "Ana",
      discussing: false,
      team: ALL_TEAMS,
    },
  ],
  userVotes: 0,
  timerSeconds: 0,
  timerRunning: false,
  discussingIndex: 0,
  teams: ["Payments", "Platform"],
};
