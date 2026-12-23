import { beforeEach, describe, expect, it } from "vitest";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type {
  KeyResult,
  KeyResultCheckIn,
  Okr,
  StoryMapSlice,
  StoryMapStep,
} from "@/lib/stores/workspace-types";
import { okrVerdict, progressTrend, withCheckIn } from "@/lib/okrs/progress";
import { retroFormats } from "@/lib/constants/retro-formats";
import { snapshotValidators } from "@/lib/share/snapshot-import";
import { buildShareState } from "@/app/(tools)/retro/helpers";
import { toMarkdown as retroMarkdown } from "@/app/(tools)/retro/markdown";
import type { RetroCard } from "@/app/(tools)/retro/types";
import {
  toMarkdown as okrMarkdown,
  toShareState as okrShareState,
} from "@/app/(tools)/okrs/markdown";
import {
  toMarkdown as mapMarkdown,
  toShareState as mapShareState,
} from "@/app/(tools)/story-mapper/markdown";

/**
 * Share links (/s) carry the tool's Markdown, which the page shows, and the
 * structured copy "Copy into my browser" imports. That copy holds only what
 * the page shows: never where an item was sent, what it came from, a note
 * left out of the Markdown, or another quarter's objectives (the audit
 * report's missed privacy items). Links made before carried whole records,
 * and still import.
 */

const { readRetro, readOkrs, readStoryMap } = snapshotValidators;
/** The state as it arrives, out of the link. */
const viaLink = <T>(state: T): unknown => JSON.parse(JSON.stringify(state));

beforeEach(() => {
  useWorkspaceStore.setState({ retroBoards: [], okrs: [], storyMaps: [] });
});

describe("a retro's share link", () => {
  const format = retroFormats[0];
  const col = format.columns[0].key;
  const card = (id: string, over: Partial<RetroCard> = {}): RetroCard => ({
    id,
    columnKey: col,
    text: `Card ${id}`,
    votes: 0,
    groupedWith: null,
    isActionItem: false,
    assignee: "",
    discussing: false,
    ...over,
  });
  const board = {
    format,
    cards: [
      card("a", {
        text: "Pair on flaky CI",
        votes: 2,
        isActionItem: true,
        assignee: "Sam",
        discussing: true,
        sentTo: [{ route: "impediment", targetId: "imp-hidden", at: "2026-12-01" }],
        carriedFrom: "card-from-last-retro",
        done: true,
        doneAt: "2026-12-02",
        dueDate: "2026-12-09",
        sourceRef: { tool: "health-check", id: "red-hidden" },
      }),
      card("b", { text: "Reviews wait days", groupedWith: "a", assignee: "Dana" }),
    ],
  };

  it("carries each card as the page shows it, and nothing more", () => {
    const link = viaLink(buildShareState(board)) as { cards: unknown[] };
    expect(link.cards).toEqual([
      {
        id: "a",
        columnKey: col,
        text: "Pair on flaky CI",
        votes: 2,
        groupedWith: null,
        isActionItem: true,
        assignee: "Sam",
      },
      {
        id: "b",
        columnKey: col,
        text: "Reviews wait days",
        votes: 0,
        groupedWith: "a",
        isActionItem: false,
      },
    ]);
    // An action's owner is on the page; the owner of a card that isn't an action isn't.
    const md = retroMarkdown(board);
    expect(md).toContain("Pair on flaky CI — Owner: Sam");
    expect(md).not.toContain("Dana");
    expect(JSON.stringify(link)).not.toMatch(/imp-hidden|red-hidden|card-from-last|Dana|2026-12/);
  });

  it("imports as before, and a link made before still imports", () => {
    const copy = readRetro(viaLink(buildShareState(board)));
    expect(
      copy?.cards.map((c) => [c.id, c.text, c.votes, c.groupedWith, c.isActionItem, c.assignee])
    ).toEqual([
      ["a", "Pair on flaky CI", 2, null, true, "Sam"],
      ["b", "Reviews wait days", 0, "a", false, ""],
    ]);
    const old = readRetro(viaLink({ format, cards: board.cards, votesPerPerson: 3 }));
    expect(old?.cards).toHaveLength(2);
  });
});

describe("an OKR share link", () => {
  const okr: Okr = {
    id: "o1",
    objective: "Grow repeat orders",
    quarter: "2026 Q4",
    owner: "Priya",
    description: "Retention first",
    keyResults: [
      {
        id: "k1",
        title: "Repeat rate",
        description: "Most churn is one account we can't name",
        target: 40,
        current: 31,
        unit: "%",
        baseline: 25,
        direction: "increase",
        confidence: 6,
        checkIns: [
          { id: "c1", date: "2026-10-05", value: 27, confidence: 4, note: "Lost the Acme deal" },
          { id: "c2", date: "2026-10-20", value: 31, confidence: 6, note: "Ask Dana why" },
        ],
      },
      { id: "k2", title: "NPS", target: 50, current: 0 },
    ],
  };

  it("carries what the page shows: the check-ins its last day and verdict read, no notes or ids", () => {
    const link = viaLink(okrShareState([okr]));
    expect(link).toEqual([
      {
        objective: "Grow repeat orders",
        quarter: "2026 Q4",
        owner: "Priya",
        description: "Retention first",
        keyResults: [
          {
            title: "Repeat rate",
            target: 40,
            current: 31,
            unit: "%",
            confidence: 6,
            baseline: 25,
            direction: "increase",
            checkIns: [
              { date: "2026-10-05", value: 27, confidence: 4 },
              { date: "2026-10-20", value: 31, confidence: 6 },
            ],
          },
          { title: "NPS", target: 50, current: 0 },
        ],
      },
    ]);
    expect(JSON.stringify(link)).not.toMatch(/Acme|Dana|can't name|"o1"|"k1"|"c1"|"c2"/);
    // The page names the owner, the description, the confidence, the last
    // check-in and, in the verdict, the reading before.
    const md = okrMarkdown([okr]);
    expect(md).toContain("Owner: Priya. Retention first");
    expect(md).toMatch(/\| Repeat rate \|.*\| 6\/10 .*\| 20 Oct/);
    expect(md).toContain("up from 4 since 5 Oct");
    expect(md).not.toContain("can't name");
  });

  it("imports with the numbers the page shows, and a link made before still imports", () => {
    const [copy] = readOkrs(viaLink(okrShareState([okr])))!;
    expect(copy.keyResults[0]).toMatchObject({
      current: 31,
      confidence: 6,
      baseline: 25,
      direction: "increase",
    });
    expect(copy.keyResults[0].checkIns?.map((c) => [c.date, c.value])).toEqual([
      ["2026-10-05", 27],
      ["2026-10-20", 31],
    ]);
    expect(readOkrs(viaLink([okr]))?.[0].keyResults[0].checkIns).toHaveLength(2);
    // A link made with only each key result's last check-in still imports.
    const lastOnly = [
      {
        objective: "Grow repeat orders",
        quarter: "2026 Q4",
        keyResults: [
          {
            title: "Repeat rate",
            target: 40,
            current: 31,
            checkIns: [{ date: "2026-10-20", value: 31, confidence: 6 }],
          },
        ],
      },
    ];
    expect(readOkrs(viaLink(lastOnly))?.[0].keyResults[0]).toMatchObject({
      current: 31,
      confidence: 6,
      checkIns: [{ date: "2026-10-20", value: 31, confidence: 6 }],
    });
  });
});

describe("an OKR share link's copy", () => {
  // The verdict in the Markdown reads more than the last check-in: an ended
  // quarter's close (each key result's latest check-in by its last day, once
  // a later one moved the value on) and the reading before (the trend line's
  // "up from 5.5 since 10 Apr"). The copy must read the same.
  const ci = (date: string, value: number, confidence?: number, note?: string) =>
    ({
      id: `ci-${date}-${value}`,
      date,
      value,
      ...(confidence !== undefined ? { confidence } : {}),
      ...(note !== undefined ? { note } : {}),
    }) satisfies KeyResultCheckIn;
  /** A key result checked in as the OKR page records it. */
  const kr = (title: string, checkIns: KeyResultCheckIn[], patch: Partial<KeyResult> = {}) =>
    checkIns.reduce(withCheckIn, {
      id: title,
      title,
      target: 100,
      current: 0,
      baseline: 0,
      ...patch,
    } as KeyResult);
  /** The objectives "Copy into my browser" makes of a share link for `okrs`. */
  const copyOf = (okrs: Okr[]) => readOkrs(viaLink(okrShareState(okrs)))!;
  /** Each key result's check-ins as the link carries them. */
  const sent = (o: Okr) =>
    (viaLink(okrShareState([o])) as { keyResults: { checkIns?: unknown }[] }[])[0].keyResults.map(
      (k) => k.checkIns
    );

  it("closes an ended quarter where it closed, after a check-in dated later", () => {
    const NOW = new Date(2026, 3, 16); // 16 Apr 2026: 2026 Q1 ended on 31 Mar
    const ended: Okr = {
      id: "o1",
      objective: "Ship the mobile app",
      quarter: "2026 Q1",
      keyResults: [
        kr("Installs", [
          ci("2026-02-10", 20, undefined, "Board wants 50 by May"),
          ci("2026-03-31", 40, 6),
          ci("2026-04-15", 80, 7),
        ]),
        kr("Rating", [ci("2026-03-20", 30, 4), ci("2026-04-10", 50, 5)]),
      ],
    };
    expect(okrVerdict(ended, NOW)).toMatch(/; confidence 6\/10, up from 5\.5 since 10 Apr\.$/);
    const [copy] = copyOf([ended]);
    // Where the quarter closed: the progress as of the last check-in day by 31 Mar.
    const close = (o: Okr) =>
      progressTrend(o)
        .filter((p) => p.date <= "2026-03-31")
        .pop();
    expect(close(copy)).toEqual(close(ended));
    expect(okrVerdict(copy, NOW)).toBe(okrVerdict(ended, NOW));
    expect(okrMarkdown([copy], NOW)).toBe(okrMarkdown([ended], NOW));
    // Only the check-ins those read, without notes: 10 Feb's stays here, and
    // 20 Mar's (the Rating's close) goes without the confidence nothing reads.
    expect(sent(ended)).toEqual([
      [
        { date: "2026-03-31", value: 40, confidence: 6 },
        { date: "2026-04-15", value: 80, confidence: 7 },
      ],
      [
        { date: "2026-03-20", value: 30 },
        { date: "2026-04-10", value: 50, confidence: 5 },
      ],
    ]);
  });

  it("says where confidence went since the reading before, as the Markdown does", () => {
    const NOW = new Date(2026, 10, 3); // 3 Nov 2026, inside 2026 Q4
    const growing: Okr = {
      id: "o2",
      objective: "Grow repeat orders",
      quarter: "2026 Q4",
      keyResults: [
        kr("Repeat rate", [
          ci("2026-10-01", 30, 9, "Lost the Acme deal"),
          ci("2026-10-03", 40, 8),
          ci("2026-10-20", 63, 6, "Ask Dana why"),
          ci("2026-10-28", 65),
        ]),
        kr("Basket size", [ci("2026-10-10", 20, 5)], { target: 50 }),
        // Scored, never checked in: its score counts on every day.
        kr("NPS", [], { target: 10, current: 4, confidence: 7 }),
        // Scored for the first time after the reading before.
        kr("Referrals", [ci("2026-10-20", 10, 3)]),
      ],
    };
    expect(okrVerdict(growing, NOW)).toMatch(
      /; confidence 5\.3\/10, down from 6\.7 since 10 Oct \(3 of 4 key results scored then\)\.$/
    );
    const [copy] = copyOf([growing]);
    expect(okrVerdict(copy, NOW)).toBe(okrVerdict(growing, NOW));
    expect(okrMarkdown([copy], NOW)).toBe(okrMarkdown([growing], NOW));
    // The last check-in, the latest scored one and the one the reading
    // before took; 1 Oct's and every note stay here.
    expect(sent(growing)).toEqual([
      [
        { date: "2026-10-03", value: 40, confidence: 8 },
        { date: "2026-10-20", value: 63, confidence: 6 },
        { date: "2026-10-28", value: 65 },
      ],
      [{ date: "2026-10-10", value: 20, confidence: 5 }],
      undefined,
      [{ date: "2026-10-20", value: 10, confidence: 3 }],
    ]);
    expect(JSON.stringify(viaLink(okrShareState([growing])))).not.toMatch(/2026-10-01|Acme|Dana/);
  });

  it("carries no scored check-in for a trend the verdict doesn't read", () => {
    // Every score in each objective is on one day, so its verdict has no
    // reading before: "confidence 6/10", which each key result's own
    // confidence gives the copy. A scored check-in that is neither the last
    // one nor where the quarter closed is on no page, and stays here.
    const during: Okr = {
      id: "o3",
      objective: "Cut support load",
      quarter: "2026 Q4",
      keyResults: [
        kr("Docs deflection", [
          ci("2026-10-03", 30, 6, "Docs team on leave"),
          ci("2026-10-20", 45),
        ]),
        kr("First reply", [ci("2026-10-03", 12, 8)]),
        // Typed, kept over an unscored check-in: its score counts on every day.
        kr("CSAT", [ci("2026-10-12", 70)], { confidence: 4 }),
      ],
    };
    const ended: Okr = {
      id: "o4",
      objective: "Ship the mobile app",
      quarter: "2026 Q1",
      keyResults: [
        kr("Installs", [
          ci("2026-03-31", 40),
          ci("2026-04-10", 60, 6, "Store feature ends in May"),
          ci("2026-04-15", 80),
        ]),
        kr("Rating", [ci("2026-03-20", 30)]),
      ],
    };
    const cases: [Okr, Date, RegExp][] = [
      [during, new Date(2026, 10, 3), /; confidence 6\/10\.$/],
      [ended, new Date(2026, 3, 16), /; confidence 6\/10 \(1 of 2 key results scored\)\.$/],
    ];
    for (const [o, now, confidence] of cases) {
      expect(okrVerdict(o, now)).toMatch(confidence);
      const [copy] = copyOf([o]);
      expect(okrVerdict(copy, now)).toBe(okrVerdict(o, now));
      expect(okrMarkdown([copy], now)).toBe(okrMarkdown([o], now));
    }
    // 3 Oct's scored check-in on Docs deflection and 10 Apr's on Installs
    // stay here; a last check-in that is scored keeps its confidence, the
    // key result's.
    expect(sent(during)).toEqual([
      [{ date: "2026-10-20", value: 45 }],
      [{ date: "2026-10-03", value: 12, confidence: 8 }],
      [{ date: "2026-10-12", value: 70 }],
    ]);
    expect(sent(ended)).toEqual([
      [
        { date: "2026-03-31", value: 40 },
        { date: "2026-04-15", value: 80 },
      ],
      [{ date: "2026-03-20", value: 30 }],
    ]);
    expect(JSON.stringify(viaLink(okrShareState([during, ended])))).not.toMatch(
      /2026-04-10|on leave|Store feature/
    );
  });

  it("carries no scored check-in for a key result whose score hasn't moved since the reading before", () => {
    // Each verdict reads a trend, but one key result was last scored before
    // the reading before: it had its score now on that day too, which its
    // own confidence gives the copy. Its scored check-in is on no page.
    const NOW = new Date(2026, 10, 3); // 3 Nov 2026
    const flat: Okr = {
      id: "o5",
      objective: "Cut churn",
      quarter: "2026 Q4",
      keyResults: [
        kr("Activation", [ci("2026-10-01", 10, 5, "Pilot only"), ci("2026-10-20", 30)]),
        kr("Retention", [ci("2026-10-05", 20, 6), ci("2026-10-15", 25, 8)]),
      ],
    };
    const still: Okr = {
      id: "o6",
      objective: "Grow repeat orders",
      quarter: "2026 Q4",
      keyResults: [
        kr("Moving", [ci("2026-10-10", 20, 5), ci("2026-10-20", 30, 7)]),
        kr("Still", [ci("2026-10-03", 42, 8), ci("2026-10-28", 55)]),
      ],
    };
    // 2026 Q3 ended on 30 Sep: Still's 20 Sep check-in is where it closed,
    // so it goes, with its confidence (the key result's), as that.
    const ended: Okr = {
      id: "o7",
      objective: "Ship the mobile app",
      quarter: "2026 Q3",
      keyResults: [
        kr("Moving", [ci("2026-09-25", 20, 5), ci("2026-10-15", 30, 7)]),
        kr("Still", [ci("2026-09-02", 10, 6), ci("2026-09-20", 42, 8), ci("2026-10-10", 55)]),
      ],
    };
    const cases: [Okr, RegExp][] = [
      [flat, /; confidence 6\.5\/10, up from 5\.5 since 5 Oct\.$/],
      [still, /; confidence 7\.5\/10, up from 6\.5 since 10 Oct\.$/],
      [ended, /; confidence 7\.5\/10, up from 6\.5 since 25 Sep\.$/],
    ];
    for (const [o, confidence] of cases) {
      expect(okrVerdict(o, NOW)).toMatch(confidence);
      const [copy] = copyOf([o]);
      expect(okrVerdict(copy, NOW)).toBe(okrVerdict(o, NOW));
      expect(okrMarkdown([copy], NOW)).toBe(okrMarkdown([o], NOW));
    }
    expect(sent(flat)).toEqual([
      [{ date: "2026-10-20", value: 30 }],
      [
        { date: "2026-10-05", value: 20, confidence: 6 },
        { date: "2026-10-15", value: 25, confidence: 8 },
      ],
    ]);
    expect(sent(still)[1]).toEqual([{ date: "2026-10-28", value: 55 }]);
    expect(sent(ended)[1]).toEqual([
      { date: "2026-09-20", value: 42, confidence: 8 },
      { date: "2026-10-10", value: 55 },
    ]);
    expect(JSON.stringify(viaLink(okrShareState([flat, still, ended])))).not.toMatch(
      /2026-10-01|2026-10-03|2026-09-02|Pilot only/
    );
    // A link made before, which carried Activation's 1 Oct check-in, still
    // imports, and its copy reads the same.
    const [madeBefore] = viaLink(okrShareState([flat])) as {
      keyResults: { checkIns: unknown[] }[];
    }[];
    madeBefore.keyResults[0].checkIns.unshift({ date: "2026-10-01", value: 10, confidence: 5 });
    const [old] = readOkrs([madeBefore])!;
    expect(old.keyResults[0].checkIns?.map((c) => c.date)).toEqual(["2026-10-01", "2026-10-20"]);
    expect(okrVerdict(old, NOW)).toBe(okrVerdict(flat, NOW));
    expect(okrMarkdown([old], NOW)).toBe(okrMarkdown([flat], NOW));
  });
});

describe("a story map's share link", () => {
  const steps: StoryMapStep[] = [{ id: "s1", name: "Browse" }];
  const slices: StoryMapSlice[] = [
    {
      id: "sl1",
      name: "MVP",
      cards: {
        s1: [
          {
            id: "c1",
            title: "Search by name",
            description: "Typo-tolerant",
            color: "#00f0ff",
            estimate: "3",
            sentTo: [{ route: "backlog-story", targetId: "story-hidden", at: "2026-12-01" }],
          },
        ],
        // Filed under a step the map no longer has: never drawn.
        gone: [{ id: "c2", title: "Old idea", description: "Not on the map", color: "#00f0ff" }],
      },
    },
  ];

  it("carries the cards the page shows, without where they were sent", () => {
    const link = viaLink(mapShareState({ steps, slices }));
    expect(link).toEqual({
      steps: [{ id: "s1", name: "Browse" }],
      slices: [
        {
          id: "sl1",
          name: "MVP",
          cards: {
            s1: [
              {
                id: "c1",
                title: "Search by name",
                description: "Typo-tolerant",
                color: "#00f0ff",
                estimate: "3",
              },
            ],
          },
        },
      ],
    });
    expect(mapMarkdown({ steps, slices })).toContain("Search by name (3 points) — Typo-tolerant");
    expect(mapMarkdown({ steps, slices })).not.toContain("Old idea");
    expect(JSON.stringify(link)).not.toMatch(/story-hidden|Old idea/);
  });

  it("imports, and a link made before still imports", () => {
    expect(readStoryMap(viaLink(mapShareState({ steps, slices })))?.slices[0].cards.s1).toEqual([
      {
        id: "c1",
        title: "Search by name",
        description: "Typo-tolerant",
        color: "#00f0ff",
        estimate: "3",
      },
    ]);
    const old = { steps, slices: [{ ...slices[0], cards: { s1: slices[0].cards.s1 } }] };
    expect(readStoryMap(viaLink(old))).not.toBeNull();
  });
});
