/**
 * What the Import window lands is what a board can hold: a table past 500
 * rows or 50 columns, or a Jira issue with a long tail of labels, used to
 * land whole, and a shared board turned it away with everything it came
 * with. The window says what a big table leaves out.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {}, toolRunId: "test" }),
}));

import { ImportModal } from "@/app/(tools)/canvas/components/import-modal";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardCard, WhiteboardTable } from "@/lib/stores/workspace-types";
import { issuesToCards, parseJiraCsv } from "@/lib/whiteboard/jira-import";
import { isValidObject } from "@/lib/whiteboard/object-validator";

const csv = (rows: number, cols: number) =>
  Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => `r${r}c${c}`).join(",")
  ).join("\n");

beforeEach(() => {
  useWorkspaceStore.setState({ stories: [], risks: [], okrs: [], whiteboardObjects: [] });
});

describe("CSV → Table", () => {
  const paste = (text: string) => {
    render(<ImportModal boardId="b1" onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText("CSV → Table"), { target: { value: text } });
  };
  const landed = () => {
    fireEvent.click(screen.getByRole("button", { name: "Import as table" }));
    const [table] = useWorkspaceStore.getState().whiteboardObjects as WhiteboardTable[];
    expect(isValidObject(table)).toBe(true);
    return table;
  };

  it("lands the first 500 rows and says how many it leaves out", () => {
    paste(csv(501, 5));
    const note = screen.getByText(
      "A table on the board holds 500 rows and 50 columns: 1 row will be left out."
    );
    expect(screen.getByLabelText("CSV → Table").getAttribute("aria-describedby")).toContain(
      note.id
    );
    expect(landed().rows).toHaveLength(500);
  });

  it("the same for columns", () => {
    paste(csv(502, 53));
    expect(screen.getByText(/: 2 rows and 3 columns will be left out\.$/)).toBeInTheDocument();
    expect(landed().rows[0]).toHaveLength(50);
  });

  it("says nothing of one that fits, and lands all of it", () => {
    paste(csv(500, 50));
    expect(screen.queryByText(/left out/)).toBeNull();
    expect(landed().rows).toHaveLength(500);
  });
});

describe("Jira → Kanban", () => {
  const cardOf = (summary: string, labels: string[], description = "") => {
    const head = ["Issue key", "Summary", "Description", ...labels.map(() => "Labels")].join(",");
    const { issues } = parseJiraCsv(
      `${head}\n${["A-1", summary, description, ...labels].join(",")}`
    );
    const card = issuesToCards("b1", issues).find((o): o is WhiteboardCard => o.type === "card");
    expect(isValidObject(card)).toBe(true);
    return card!;
  };

  it("keeps as many labels as a card holds", () => {
    const labels = Array.from({ length: 17 }, (_, i) => `label-${i}`);
    expect(cardOf("One", labels).tags).toEqual(labels.slice(0, 16));
  });

  it("cuts a label, a title and a description that are too long", () => {
    const card = cardOf("S".repeat(3_000), ["l".repeat(70)], "d".repeat(60_000));
    expect(card.tags).toEqual(["l".repeat(64)]);
    expect(card.title).toHaveLength(2_000);
    expect(card.description).toHaveLength(50_000);
  });
});
