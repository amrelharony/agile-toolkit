/**
 * Coaching Studio's example: a GROW session about your own situation (the
 * Daily Scrum has turned into a status report), an OSKAR session with
 * Noor (a made-up name, on nobody's team) under a three-way agreement,
 * two of your own stance readings a month apart and one team reading, and
 * a practice plan. Every id is an example id: never sent, counted or
 * offered to the team. Our own words; no line holds a [placeholder].
 */

import { sceneById } from "@/lib/coaching/scenes";
import type {
  CoachingAgreement,
  CoachingItem,
  CoachingSession,
  PracticePlan,
  StanceReading,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";

export interface CoachingExample {
  sessions: CoachingSession[];
  agreements: CoachingAgreement[];
  readings: StanceReading[];
  plans: PracticePlan[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function buildExample(now: Date = new Date()): CoachingExample {
  const at = (days: number) => new Date(now.getTime() + days * DAY_MS).toISOString();
  const day = (days: number) => {
    const d = new Date(now.getTime() + days * DAY_MS);
    const m = String(d.getMonth() + 1).padStart(2, "0");
    return `${d.getFullYear()}-${m}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const lines = (key: string, texts: readonly (string | [string, number])[]): CoachingItem[] =>
    texts.map((t, i) =>
      typeof t === "string"
        ? { id: exampleId(`${key}-${i + 1}`), text: t }
        : { id: exampleId(`${key}-${i + 1}`), text: t[0], due: day(t[1]) }
    );

  const agreementId = exampleId("agreement-po");

  const grow: CoachingSession = {
    id: exampleId("session-daily"),
    model: "grow",
    title: "The Daily Scrum has turned into a status report",
    self: true,
    about:
      "Every morning the developers take turns telling me what they did yesterday. It runs about 25 minutes, and nobody talks to each other. I think I started it when the team was new, and now it's stuck.",
    kind: "status-daily",
    date: day(-9),
    sections: {
      goal: lines("grow-goal", [
        "A Daily Scrum the developers run for themselves, in 15 minutes.",
        "We talk about the Sprint Goal, not about who did what.",
      ]),
      reality: lines("grow-reality", [
        "Each person reports to me in turn, looking at me, not at each other.",
        "It runs about 25 minutes most days.",
        "I set it up as a status round when the team was new.",
      ]),
      options: lines("grow-options", [
        "Stand at the board and walk the work from right to left.",
        "Let a developer facilitate, rotating each week.",
        "Step back from the circle and stay quiet for the first five minutes.",
        "Ask the team at the retro what the Daily Scrum is for.",
      ]),
      will: lines("grow-will", [
        ["Ask the team at the retro what they want from the Daily Scrum.", -2],
        ["Stay quiet for the first five minutes of each Daily Scrum next sprint.", 5],
      ]),
    },
    status: "open",
    createdAt: at(-9),
    updatedAt: at(-2),
  };

  const oskar: CoachingSession = {
    id: exampleId("session-noor"),
    model: "oskar",
    title: "Taking over the Product Backlog",
    self: false,
    who: "Noor",
    agreementId,
    date: day(-6),
    sections: {
      outcome: lines("oskar-outcome", [
        "Stakeholders bring requests to the Product Backlog, not straight to developers.",
      ]),
      scaling: lines("oskar-scaling", [
        "Four, because the top of the backlog is ordered and the team trusts it.",
        "One higher: the main stakeholders know where to take a new idea.",
      ]),
      "know-how": lines("oskar-know-how", [
        "Last month a weekly slot with the sales lead stopped the side requests.",
        "The developers already ask before taking unplanned work.",
      ]),
      affirm: lines("oskar-affirm", ["Kept the backlog ordered through a hard release."]),
      action: lines("oskar-action", [
        ["Invite the two biggest stakeholders to Backlog refinement.", 8],
      ]),
    },
    scale: { now: 4, wanted: 7 },
    status: "open",
    createdAt: at(-6),
    updatedAt: at(-6),
  };

  const agreement: CoachingAgreement = {
    id: agreementId,
    title: "Coaching a new Product Owner",
    parties: [
      { role: "coach", name: "Me", agreedAt: at(-20) },
      { role: "coachee", name: "Noor", agreedAt: at(-20) },
      { role: "sponsor", name: "Head of product", agreedAt: at(-20) },
    ],
    sections: {
      purpose: [
        {
          id: exampleId("agree-purpose"),
          text: "Help Noor grow into the Product Owner role in the first three months.",
        },
      ],
      goals: [
        {
          id: exampleId("agree-goals-1"),
          text: "Noor orders the backlog without checking with me.",
        },
        { id: exampleId("agree-goals-2"), text: "Stakeholders know where to take a new idea." },
      ],
      how: [
        { id: exampleId("agree-how-1"), text: "An hour every two weeks, away from the team room." },
        { id: exampleId("agree-how-2"), text: "Noor brings the topic; I bring questions." },
      ],
      roles: [
        {
          id: exampleId("agree-roles-1"),
          text: "The coach asks and listens, and gives advice only when asked.",
        },
        {
          id: exampleId("agree-roles-2"),
          text: "The sponsor hears how it's going, not what was said.",
        },
      ],
      privacy: [
        {
          id: exampleId("agree-privacy-1"),
          text: "What we talk about stays between the two of us.",
        },
      ],
      checks: [{ id: exampleId("agree-checks-1"), text: "A short look back every six weeks." }],
      ending: [
        {
          id: exampleId("agree-ending-1"),
          text: "After three months, or sooner if it stops helping.",
        },
      ],
    },
    reviewOn: day(22),
    reviews: [],
    status: "agreed",
    agreedAt: at(-20),
    createdAt: at(-21),
    updatedAt: at(-20),
  };

  const readings: StanceReading[] = [
    {
      id: exampleId("stances-older"),
      date: day(-35),
      source: "self",
      points: {
        "servant-leader": 2,
        facilitator: 3,
        coach: 2,
        mentor: 1,
        teacher: 2,
        "impediment-remover": 2,
        "change-agent": 1,
        manager: 1,
        "note-taker": 3,
        "process-police": 1,
        "team-boss": 1,
        "go-between": 1,
      },
      note: "A month of chasing updates.",
      createdAt: at(-35),
    },
    {
      id: exampleId("stances-latest"),
      date: day(-5),
      source: "self",
      points: {
        "servant-leader": 2,
        facilitator: 4,
        coach: 4,
        mentor: 1,
        teacher: 2,
        "impediment-remover": 2,
        "change-agent": 1,
        manager: 1,
        "note-taker": 1,
        "process-police": 1,
        "go-between": 1,
      },
      createdAt: at(-5),
    },
    {
      id: exampleId("stances-team"),
      date: day(-4),
      source: "team",
      points: {
        "servant-leader": 5,
        facilitator: 12,
        coach: 6,
        mentor: 3,
        teacher: 4,
        "impediment-remover": 9,
        "change-agent": 2,
        manager: 1,
        "note-taker": 8,
        "process-police": 3,
        "team-boss": 1,
        "go-between": 6,
      },
      answers: 6,
      createdAt: at(-4),
    },
  ];

  const scene = sceneById("po-mid-sprint");
  const plan: PracticePlan = {
    id: exampleId("practice-po"),
    scene: "po-mid-sprint",
    who: scene?.who ?? "our Product Owner",
    about: scene?.about ?? "New work keeps arriving after Sprint Planning.",
    want: scene?.want ?? "Agree that new requests wait for the next Sprint Planning.",
    worry: "That I'll sound as if I'm blocking the business.",
    stance: "defensive",
    push: "realistic",
    takeaways: [
      {
        id: exampleId("take-1"),
        kind: "went-well",
        text: "Opened with the Sprint Goal, not with the problem.",
      },
      {
        id: exampleId("take-2"),
        kind: "try-next",
        text: "Ask what makes a request urgent before saying no.",
      },
      {
        id: exampleId("take-3"),
        kind: "opener",
        text: "Can we look at how this sprint's new requests came in?",
      },
      { id: exampleId("take-4"), kind: "ask", text: "What would you need to see to let it wait?" },
    ],
    practices: 2,
    lastPractisedAt: at(-3),
    createdAt: at(-4),
    updatedAt: at(-3),
  };

  return { sessions: [grow, oskar], agreements: [agreement], readings, plans: [plan] };
}
