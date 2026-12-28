/**
 * The Community of Practice Kit's example: "Testing guild", an active guild
 * across four made-up product teams. Its charter is filled in; 8 members
 * (2 of them core); it meets monthly at 12:30 for an hour; 6 topics with
 * votes (one sent from a training plan's open question); 4 sessions with
 * takeaways; and 2 pulses of 7 answers each, the later one with "I've used
 * something from here" down 1.3, more than who happened to answer explains,
 * so How it's going has a fall to show.
 *
 * Every id is an example id, so nothing here is ever sent, counted or
 * offered elsewhere, and Clear example takes it all away. Days count back
 * from `now`, so the example never looks late.
 */

import type {
  CommunitySession,
  CommunityTopic,
  PracticeCommunity,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";
import { localDayFrom } from "@/lib/utils/local-day";

const DAY_MS = 86_400_000;

/** A day `days` before `now`, "YYYY-MM-DD". */
const daysAgo = (now: Date, days: number) => localDayFrom(now, -days);
/** A time `days` before `now`, as an ISO time. */
const timeAgo = (now: Date, days: number) => new Date(now.getTime() - days * DAY_MS).toISOString();

export const EXAMPLE_COMMUNITY_ID = exampleId("cop-testing");

/** The example community and its sessions. */
export function buildExample(now: Date = new Date()): {
  community: PracticeCommunity;
  sessions: CommunitySession[];
} {
  const id = EXAMPLE_COMMUNITY_ID;
  const line = (key: string, text: string) => ({ id: exampleId(`cop-l-${key}`), text });
  const s = (n: number) => exampleId(`cops-${n}`);
  const t = (n: number) => exampleId(`cop-t${n}`);
  const topic = (n: number, over: Partial<CommunityTopic> & Pick<CommunityTopic, "title">) =>
    ({
      id: t(n),
      votes: 0,
      status: "open",
      createdAt: timeAgo(now, 40 - n),
      ...over,
    }) as CommunityTopic;

  const community: PracticeCommunity = {
    id,
    name: "Testing guild",
    kind: "guild",
    status: "active",
    brief:
      "Testers and developers from the four product teams who want to test earlier and share what works. Each team tests its own way today, and the same bugs reach customers twice.",
    sections: {
      domain: [line("d1", "Testing that starts early, across the four product teams")],
      why: [
        line("w1", "Each team tests its own way, so lessons stay in one team"),
        line("w2", "The same kinds of bug reach customers more than once"),
      ],
      who: [
        line("o1", "Testers in any of the product teams"),
        line("o2", "Developers who write and run their own tests"),
        line("o3", "Product Owners who want to know what's covered"),
      ],
      practice: [
        line("p1", "A shared checklist for exploratory testing"),
        line("p2", "Examples of good acceptance tests from each team"),
        line("p3", "A short guide to contract tests between services"),
      ],
      aims: [line("a1", "Every team runs an exploratory session before each release")],
      ways: [
        line("y1", "Anyone can bring a topic, and the group votes on what comes next"),
        line("y2", "We meet monthly at lunch, and keep notes everyone can read"),
      ],
      not: [line("n1", "We won't set one test process for every team")],
      support: [line("s1", "Two hours a month for each member to take part")],
      measures: [line("m1", "Fewer bugs of a kind we've already talked about reach customers")],
    },
    coordinators: ["Priya Raman", "Tom Becker"],
    members: [
      { id: exampleId("cop-m1"), name: "Priya Raman", team: "Payments", role: "core" },
      { id: exampleId("cop-m2"), name: "Tom Becker", team: "Search", role: "core" },
      { id: exampleId("cop-m3"), name: "Lena Ortiz", team: "Payments", role: "regular" },
      { id: exampleId("cop-m4"), name: "Sam Okafor", team: "Mobile", role: "regular" },
      { id: exampleId("cop-m5"), name: "Mei Chen", team: "Accounts", role: "regular" },
      { id: exampleId("cop-m6"), name: "Jonas Weber", team: "Search", role: "regular" },
      { id: exampleId("cop-m7"), name: "Aisha Khan", team: "Mobile", role: "drop-in" },
      { id: exampleId("cop-m8"), name: "Diego Ruiz", team: "Accounts", role: "drop-in" },
    ],
    cadence: { every: "monthly", from: daysAgo(now, 120), time: "12:30", minutes: 60 },
    topics: [
      topic(1, {
        title: "Contract tests between the mobile app and the payments service",
        detail: "Both teams found the same break in different sprints.",
        proposedBy: "Sam Okafor",
        votes: 6,
      }),
      topic(2, {
        title: "How do we write acceptance criteria for a spike?",
        detail: "Left open in the Splitting stories training.",
        votes: 4,
        // Training Planner's example "Splitting stories" sent it: its question
        // "q1" names this topic in its sentTo.
        sourceRef: { tool: "training-planner", id: "q1", doc: exampleId("plan-split") },
      }),
      topic(3, {
        title: "Flaky tests: when to quarantine one",
        proposedBy: "Jonas Weber",
        votes: 3,
      }),
      topic(4, { title: "Exploratory testing charters", votes: 0, status: "done", doneIn: s(1) }),
      topic(5, { title: "Pairing on test design", votes: 0, status: "done", doneIn: s(3) }),
      topic(6, { title: "Test data we can share safely", proposedBy: "Mei Chen", votes: 2 }),
    ],
    pulses: [
      {
        id: exampleId("cop-p1"),
        at: daysAgo(now, 70),
        source: "count",
        responses: 7,
        counts: {
          value: [0, 0, 1, 4, 2],
          voice: [0, 0, 2, 3, 2],
          use: [0, 1, 2, 2, 2],
          people: [0, 0, 1, 3, 3],
          invite: [0, 1, 1, 3, 2],
        },
      },
      {
        id: exampleId("cop-p2"),
        at: daysAgo(now, 10),
        source: "room",
        responses: 7,
        counts: {
          value: [0, 0, 1, 4, 2],
          voice: [0, 0, 2, 3, 2],
          use: [1, 3, 2, 1, 0],
          people: [0, 0, 1, 3, 3],
          invite: [0, 1, 1, 3, 2],
        },
      },
    ],
    createdAt: timeAgo(now, 125),
    updatedAt: timeAgo(now, 10),
  };

  const session = (
    n: number,
    days: number,
    over: Omit<CommunitySession, "id" | "communityId" | "date" | "createdAt" | "updatedAt">
  ): CommunitySession => ({
    id: s(n),
    communityId: id,
    date: daysAgo(now, days),
    createdAt: timeAgo(now, days),
    updatedAt: timeAgo(now, days),
    ...over,
  });

  const sessions: CommunitySession[] = [
    session(1, 105, {
      title: "Exploratory testing charters",
      format: "workshop",
      host: "Priya Raman",
      topicIds: [t(4)],
      attendees: 9,
      takeaways: [
        {
          id: exampleId("cop-k1"),
          text: "Each team tries one 60-minute charter before its next release",
        },
      ],
    }),
    session(2, 75, {
      title: "Show and tell: one test each of us is proud of",
      format: "demo",
      host: "Tom Becker",
      attendees: 8,
      takeaways: [{ id: exampleId("cop-k2"), text: "Collect the examples on one shared page" }],
    }),
    session(3, 45, {
      title: "Pairing on test design",
      format: "workshop",
      host: "Lena Ortiz",
      topicIds: [t(5)],
      attendees: 7,
      notes: "Pairs from different teams worked best.",
      takeaways: [
        {
          id: exampleId("cop-k3"),
          text: "Pair across teams when designing tests for a shared service",
        },
      ],
    }),
    session(4, 14, {
      title: "Problem clinic: the slow end-to-end suite",
      format: "clinic",
      host: "Tom Becker",
      attendees: 6,
      takeaways: [
        { id: exampleId("cop-k4"), text: "Run the end-to-end suite on two machines at once" },
        { id: exampleId("cop-k5"), text: "Ask the platform team for more test machines" },
      ],
    }),
  ];

  return { community, sessions };
}
