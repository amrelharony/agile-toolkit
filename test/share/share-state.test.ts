import { beforeEach, describe, expect, it } from "vitest";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Okr, StoryMapSlice, StoryMapStep } from "@/lib/stores/workspace-types";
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

  it("carries what the page shows: the last check-in's day, no notes, history or ids", () => {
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
            checkIns: [{ date: "2026-10-20", value: 31, confidence: 6 }],
          },
          { title: "NPS", target: 50, current: 0 },
        ],
      },
    ]);
    expect(JSON.stringify(link)).not.toMatch(/Acme|Dana|can't name|"o1"|"k1"|"c2"/);
    // The page names the owner, the description, the confidence and the last check-in.
    const md = okrMarkdown([okr]);
    expect(md).toContain("Owner: Priya. Retention first");
    expect(md).toMatch(/\| Repeat rate \|.*\| 6\/10 .*\| 20 Oct/);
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
      ["2026-10-20", 31],
    ]);
    expect(readOkrs(viaLink([okr]))?.[0].keyResults[0].checkIns).toHaveLength(2);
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
