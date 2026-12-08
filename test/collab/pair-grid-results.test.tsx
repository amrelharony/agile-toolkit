import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { PairGridResults } from "@/components/collab/vote-room/pair-grid-results";
import { PairGridPictureProvider } from "@/components/collab/vote-room/pair-grid-picture";
import {
  LiveRoundResults,
  PairRoundResults,
  RoundAnswerForm,
  RoundBoard,
  SavedRoundResults,
} from "@/components/collab/vote-room/round-views";
import { roundMarkdown } from "@/components/collab/vote-room/round-markdown";
import { toPairResult, type PairSheet, type RevealedPair } from "@/lib/realtime/vote-room/pair";
import type { VoteRoom } from "@/lib/realtime/vote-room/use-vote-room";
import { QV_OWN_PICTURE_PHONE } from "@/lib/site/workshop-disclosure";
import { PAIR_SHEET } from "../realtime/vote-room-fixtures";

/**
 * A revealed grid round (P3.8d): a 2×2's items as numbered dots on one
 * plane, a heat grid per item with a sentence and a table, a picture's
 * taps on the picture, withheld items said plainly; and the kit's
 * round views picking these for Quick Vote's sheets only, Kano's staying
 * as they were.
 */

const XY: PairSheet = {
  id: "qv:xy",
  title: "Where does each item sit?",
  prompts: { first: "How much value would it bring?", second: "How much effort would it take?" },
  answers: ["Low", "High"],
  items: [
    { id: "i1", text: "Search filters" },
    { id: "i2", text: "Dark mode" },
    { id: "i3", text: "CSV export" },
  ],
};
const XY_REVEALED: RevealedPair[] = [
  { responses: 6, joint: [0, 1, 4, 1] },
  { responses: 6, joint: [3, 1, 1, 1] },
  { responses: 2, joint: null },
];

const PIN = (picture: string): PairSheet => ({
  id: `qv:pin:${picture}`,
  title: "Where are we?",
  prompts: { first: "Across", second: "Up" },
  answers: ["1", "2", "3", "4", "5"],
  items: [{ id: "i1", text: "Where are we now?" }],
});
const pinJoint = () => {
  const j = new Array<number>(25).fill(0);
  j[3 * 5 + 3] = 5;
  j[0] = 4;
  return j;
};
const PIN_REVEALED: RevealedPair[] = [{ responses: 9, joint: pinJoint() }];

const meta = (ballots: number) => ({
  tool: "quick-vote" as const,
  roundId: "round_1234567",
  closedAt: "2026-11-30T10:00:00.000Z",
  minN: 3,
  ballots,
  source: "live" as const,
});

describe("PairGridResults on a 2×2", () => {
  it("puts every item with enough answers on one plane, numbered as its list", () => {
    render(<PairGridResults sheet={XY} revealed={XY_REVEALED} minN={3} ballots={6} />);
    expect(screen.getByRole("heading", { name: "Results" })).toBeInTheDocument();
    expect(
      screen.getByText("6 people answered; 2 of 3 items have enough answers to show (3 or more).")
    ).toBeInTheDocument();
    const plane = screen.getByRole("figure", { name: "Where the room put each item, on average" });
    expect(plane).toHaveAccessibleDescription(
      "Most put “Search filters” at High across and Low up (4 of 6)."
    );
    fireEvent.click(within(plane).getByRole("button", { name: /table/i }));
    const table = within(plane).getByRole("table");
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((c) => c.textContent)
    ).toEqual([
      "Item",
      "How much value would it bring? (average)",
      "How much effort would it take? (average)",
    ]);
    expect(within(table).getByRole("row", { name: /^1\. Search filters/ })).toHaveTextContent(
      "1. Search filters1.8 of 21.3 of 2"
    );
    // The withheld item has no dot.
    expect(within(table).queryByRole("row", { name: /CSV export/ })).toBeNull();
  });

  it("shows each item's grid with a sentence and a table, highest up first", () => {
    render(<PairGridResults sheet={XY} revealed={XY_REVEALED} minN={3} ballots={6} />);
    const figure = screen.getByRole("figure", { name: "1. Search filters" });
    expect(figure).toHaveAccessibleDescription("Most put it at High across and Low up (4 of 6).");
    fireEvent.click(within(figure).getByRole("button", { name: /table/i }));
    const table = within(figure).getByRole("table");
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((c) => c.textContent)
    ).toEqual(["Up ↓, across →", "Low", "High"]);
    expect(within(table).getByRole("row", { name: /^High/ })).toHaveTextContent("High11");
    expect(within(table).getByRole("row", { name: /^Low/ })).toHaveTextContent("Low04");
  });

  it("says a withheld item needed more answers, and draws no grid for it", () => {
    render(<PairGridResults sheet={XY} revealed={XY_REVEALED} minN={3} ballots={6} />);
    expect(screen.queryByRole("figure", { name: "3. CSV export" })).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(
      "It needed 1 more answer to see its results."
    );
  });

  it("caps the shading so a count keeps its contrast", () => {
    const { container } = render(
      <PairGridResults sheet={XY} revealed={XY_REVEALED} minN={3} ballots={6} />
    );
    const fills = Array.from(container.querySelectorAll<HTMLElement>("[data-pair-fill]")).map(
      (el) => Number(el.style.opacity)
    );
    expect(fills.length).toBeGreaterThan(0);
    expect(Math.max(...fills)).toBeLessThanOrEqual(0.4);
  });
});

describe("PairGridResults on a picture", () => {
  it("shows where the taps landed, by row from the top and column", () => {
    render(<PairGridResults sheet={PIN("target")} revealed={PIN_REVEALED} minN={3} ballots={9} />);
    // A picture has no plane: its spots are the answer.
    expect(screen.queryByRole("figure", { name: /on average/ })).toBeNull();
    const figure = screen.getByRole("figure", { name: "1. Where are we now?" });
    expect(figure).toHaveAccessibleDescription("Most taps: row 2, column 4 (5 of 9).");
    fireEvent.click(within(figure).getByRole("button", { name: /table/i }));
    const table = within(figure).getByRole("table");
    expect(within(table).getByRole("row", { name: /^Row 2/ })).toHaveTextContent("Row 200050");
    expect(screen.getByText(/^Target: A target/)).toBeInTheDocument();
  });

  it("calls a picture's questions questions in its verdict, never items", () => {
    const sheet: PairSheet = {
      ...PIN("road"),
      items: [
        { id: "i1", text: "Where are we now?" },
        { id: "i2", text: "Where do we want to be?" },
      ],
    };
    render(
      <PairGridResults
        sheet={sheet}
        revealed={[...PIN_REVEALED, { responses: 2, joint: null }]}
        minN={3}
        ballots={9}
      />
    );
    expect(
      screen.getByText(
        "9 people answered; 1 of 2 questions have enough answers to show (3 or more)."
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/\bitems?\b/)).toBeNull();
  });

  it("draws the host's own picture on the host's screen, and tells a phone where to look", () => {
    const { unmount } = render(
      <PairGridResults sheet={PIN("own")} revealed={PIN_REVEALED} minN={3} ballots={9} />
    );
    expect(screen.getByText(QV_OWN_PICTURE_PHONE)).toBeInTheDocument();
    expect(document.querySelector("img")).toBeNull();
    unmount();
    render(
      <PairGridPictureProvider url="blob:host-picture">
        <PairGridResults sheet={PIN("own")} revealed={PIN_REVEALED} minN={3} ballots={9} />
      </PairGridPictureProvider>
    );
    expect(screen.queryByText(QV_OWN_PICTURE_PHONE)).toBeNull();
    expect(document.querySelector("img")?.getAttribute("src")).toBe("blob:host-picture");
  });

  it("tells the host a saved round's own picture wasn't saved, not to look at a shared screen", async () => {
    render(
      <PairGridPictureProvider url={null}>
        <SavedRoundResults result={toPairResult(PIN("own"), PIN_REVEALED, meta(9))} />
      </PairGridPictureProvider>
    );
    expect(await screen.findByText("Pinned on your own picture (not saved).")).toBeInTheDocument();
    expect(screen.queryByText(QV_OWN_PICTURE_PHONE)).toBeNull();
    expect(document.querySelector("img")).toBeNull();
  });
});

describe("the kit's round views", () => {
  const room = (sheet: PairSheet, revealed: RevealedPair[] | null = null) =>
    ({
      spec: { kind: "pair", sheet },
      revealedRound: revealed ? { kind: "pair", rows: revealed } : null,
      minN: 3,
      ballots: 6,
    }) as unknown as VoteRoom;

  it("asks a Quick Vote grid sheet on the grid, and Kano's as two questions", async () => {
    const onSubmit = vi.fn(async () => "sent" as const);
    const { unmount } = render(<RoundAnswerForm room={room(XY)} onSubmit={onSubmit} />);
    expect(
      await screen.findByRole("radiogroup", { name: "1. Search filters" })
    ).toBeInTheDocument();
    unmount();
    render(<RoundAnswerForm room={room(PAIR_SHEET)} onSubmit={onSubmit} />);
    expect(
      screen.getByRole("radiogroup", { name: "Dark mode: If it has this, how do you feel?" })
    ).toBeInTheDocument();
  });

  it("shows a revealed grid round and a saved one on the grid", async () => {
    const { unmount } = render(<LiveRoundResults room={room(XY, XY_REVEALED)} />);
    expect(
      await screen.findByRole("figure", { name: "Where the room put each item, on average" })
    ).toBeInTheDocument();
    unmount();
    render(<SavedRoundResults result={toPairResult(PIN("road"), PIN_REVEALED, meta(9))} />);
    expect(
      await screen.findByRole("figure", { name: "1. Where are we now?" })
    ).toHaveAccessibleDescription("Most taps: row 2, column 4 (5 of 9).");
  });

  it("keeps Kano's results as they were", () => {
    const joint = new Array<number>(25).fill(0);
    joint[4] = 4;
    render(
      <SavedRoundResults
        result={toPairResult(
          PAIR_SHEET,
          [
            { responses: 4, joint },
            { responses: 4, joint },
            { responses: 0, joint: null },
          ],
          { ...meta(4), tool: "kano-model" }
        )}
      />
    );
    expect(screen.getByText("Each question on its own")).toBeInTheDocument();
  });

  it("writes a grid round's Markdown as its grid, and Kano's as before", () => {
    const md = roundMarkdown(toPairResult(PIN("own"), PIN_REVEALED, meta(9)));
    expect(md).toContain("Pinned on your own picture (not saved).");
    expect(md).toContain("| Row / column | 1 | 2 | 3 | 4 | 5 |");
    const xy = roundMarkdown(toPairResult(XY, XY_REVEALED, meta(6)));
    expect(xy).toContain(
      "| Search filters | 1.8 of 2 | 1.3 of 2 | High across and Low up (4 of 6) |"
    );
    const kano = roundMarkdown(
      toPairResult(PAIR_SHEET, [{ responses: 0, joint: null }], { ...meta(0), tool: "kano-model" })
    );
    expect(kano).toContain("Rows: If it has this, how do you feel?");
  });

  it("picks the grid or Kano's pairs for a view that shows results itself", async () => {
    const { unmount } = render(
      <PairRoundResults sheet={XY} revealed={XY_REVEALED} minN={3} ballots={6} />
    );
    expect(await screen.findByRole("figure", { name: /on average/ })).toBeInTheDocument();
    unmount();
    const joint = new Array<number>(25).fill(0);
    joint[4] = 4;
    render(
      <PairRoundResults
        sheet={PAIR_SHEET}
        revealed={[
          { responses: 4, joint },
          { responses: 4, joint },
          { responses: 0, joint: null },
        ]}
        minN={3}
        ballots={4}
      />
    );
    expect(screen.getByText("Each question on its own")).toBeInTheDocument();
  });

  it("shows a pin round's picture to the room while it answers, and nothing for another round", async () => {
    const { unmount } = render(
      <PairGridPictureProvider url="blob:host-picture">
        <RoundBoard room={room(PIN("own"))} />
      </PairGridPictureProvider>
    );
    expect(await screen.findByRole("img", { name: "The host's own picture." })).toBeInTheDocument();
    expect(screen.getByText("Columns count from the left, rows from the top.")).toBeInTheDocument();
    unmount();
    const { container } = render(<RoundBoard room={room(XY)} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("is drawn on the host's big screen above the live count, until Reveal", () => {
    const host = readFileSync(
      join(process.cwd(), "src/components/collab/vote-room/host-vote-room.tsx"),
      "utf8"
    );
    const board = host.indexOf("<RoundBoard room={room} />");
    expect(board).toBeGreaterThan(host.indexOf("<LiveRoundResults room={room} />"));
    expect(host.indexOf("<VoteLiveCount", board)).toBeGreaterThan(board);
  });
});
