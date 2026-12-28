import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { PrioritizationItem } from "@/lib/stores/workspace-types";
import type { PairRoundResult } from "@/lib/realtime/vote-room/pair";
import { registry } from "@/lib/actions/registry";

/**
 * The Kano review fixes: a saved round is never folded in twice (the
 * preview after Save round, a second save, record_round with the same
 * round id); the survey sheet keeps list order, so saving a round or
 * typing counts in a row editor never wipes the count grid; Better and
 * Worse wait for 3 answers that aren't Reverse or Questionable, on the
 * page and for the agent; a category from one person's pair says so; the
 * add form's live line stays quiet after Add; and focus comes back to the
 * row after its editor closes.
 */

const toastSpy = vi.hoisted(() => Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { KanoModelClient } from "@/app/(tools)/kano-model/kano-model-client";
import { kanoVerdict } from "@/app/(tools)/kano-model/verdict";
import { kanoLead } from "@/lib/prioritization/methods/kano";
import { featureView, kanoRows, shownCoefficients, toCsv } from "@/app/(tools)/kano-model/model";
import { toMarkdown } from "@/app/(tools)/kano-model/markdown";
import { dotOffsets, plotSummary, plotted } from "@/app/(tools)/kano-model/results";
import { applyKanoRound, kanoSurvey } from "@/app/(tools)/kano-model/survey";
import "@/lib/actions/tools/kano-model";

const FW = "kano" as const;
const state = () => useWorkspaceStore.getState();
const stored = (id: string) => (state().prioritizations ?? []).find((r) => r.id === id);

const feature = (
  id: string,
  title: string,
  fields: Record<string, number | string> = {}
): PrioritizationItem => ({
  id,
  framework: FW,
  title,
  fields,
  status: "scored",
  updatedAt: "2026-10-20T09:00:00.000Z",
});
const counts = (A: number, O: number, M: number, I: number, R: number, Q: number) => ({
  kanoA: A,
  kanoO: O,
  kanoM: M,
  kanoI: I,
  kanoR: R,
  kanoQ: Q,
  kanoN: A + O + M + I + R + Q,
  kanoSource: "counts",
});
const joint = (cells: [number, number, number][]) => {
  const out = new Array<number>(25).fill(0);
  for (const [f, s, n] of cells) out[f * 5 + s] = n;
  return out;
};
const round = (items: PairRoundResult["items"], roundId = "round_abcdefgh"): PairRoundResult => ({
  kind: "pair",
  roundId,
  tool: "kano-model",
  sheetId: "kano-survey",
  title: "Kano survey",
  prompts: { first: "If it has this, how do you feel?", second: "If it doesn't?" },
  answers: ["I like it", "I expect it", "I'm neutral", "I can live with it", "I dislike it"],
  closedAt: "2026-10-27T10:00:00.000Z",
  minN: 3,
  ballots: 3,
  source: "live",
  items,
});
const agent = () => ({ userId: "u", source: "agent" as const, squadProfileIds: [] as string[] });

const renderPage = () =>
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <KanoModelClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );
const fill = (featureText: string, cells: [string, string, number][]) => {
  for (const [a, b, n] of cells) {
    fireEvent.change(screen.getByLabelText(`${featureText}: ${a}, then ${b}`), {
      target: { value: String(n) },
    });
  }
};
const list = (label: string) =>
  screen.getByRole("region", { name: new RegExp(`^${label} \\(\\d+\\)$`) });
const listed = (label: string) =>
  within(list(label))
    .queryAllByRole("listitem")
    .map((li) => li.textContent ?? "");

beforeEach(() => {
  toastSpy.mockReset();
  toastSpy.error.mockReset();
  useWorkspaceStore.setState({ prioritizations: [], backlogItems: [] });
});

describe("Kano fixes: a round is counted once", () => {
  it("keeps the preview at the stored counts after Save round with Add to earlier answers on", () => {
    useWorkspaceStore.setState({
      prioritizations: [
        feature("dm", "Dark mode", { functional: "like", dysfunctional: "neutral" }),
      ],
    });
    renderPage();
    fireEvent.click(screen.getByLabelText(/Add to earlier answers/));
    fill("Dark mode", [["I expect it", "I dislike it", 3]]);
    fireEvent.click(screen.getByRole("button", { name: "Show totals" }));
    expect(screen.getByText(/Must-be · 4 answers in all/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    expect(stored("dm")?.fields).toMatchObject({ kanoA: 1, kanoM: 3, kanoN: 4 });
    // Not {A 1, M 3} + {M 3} = 7: the row already holds the round.
    expect(screen.getByText(/Saved: Must-be · 4 answers/)).toBeInTheDocument();
    expect(screen.queryByText(/7 answers/)).toBeNull();
  });

  it("changes nothing when the same round is applied again", () => {
    const rows = [feature("dm", "Dark mode", counts(2, 0, 0, 0, 0, 0))];
    const r = round([{ id: "dm", text: "Dark mode", responses: 3, joint: joint([[1, 4, 3]]) }]);
    const once = applyKanoRound(rows, r, { add: true });
    expect(once[0].fields).toMatchObject({ kanoA: 2, kanoM: 3, kanoN: 5 });
    expect(applyKanoRound(once, r, { add: true })).toEqual([]);
    // Another round still adds.
    expect(applyKanoRound(once, { ...r, roundId: "round_zzzzzzzz" }, { add: true })).toHaveLength(
      1
    );
  });

  it("record_round with the same round id doesn't count it twice", async () => {
    useWorkspaceStore.setState({
      prioritizations: [feature("dm", "Dark mode", counts(2, 0, 0, 0, 0, 0))],
    });
    const record = registry.get("tool.kano_model.record_round")!;
    const params = {
      featureId: "dm",
      joint: joint([[1, 4, 3]]),
      add: true,
      roundId: "round_abcdefgh",
    };
    const first = (await record.handler(params as never, agent())) as Record<string, unknown>;
    expect(first).toMatchObject({ n: 5, alreadyRecorded: false });
    const fields = stored("dm")?.fields;
    const again = (await record.handler(params as never, agent())) as Record<string, unknown>;
    expect(again).toMatchObject({ n: 5, category: "must-be", alreadyRecorded: true });
    expect(stored("dm")?.fields).toEqual(fields);
  });

  it("adds a round to one stored pair the same way on the page and for the agent", async () => {
    const pair = feature("b", "Feature b", { functional: "like", dysfunctional: "neutral" });
    useWorkspaceStore.setState({ prioritizations: [pair] });
    const j = joint([[1, 4, 2]]);
    const page = applyKanoRound(
      [pair],
      round([{ id: "b", text: "Feature b", responses: 3, joint: j }]),
      { add: true }
    )[0];
    await registry.get("tool.kano_model.record_round")!.handler(
      {
        featureId: "b",
        joint: j,
        add: true,
        source: "room",
        roundId: "round_abcdefgh",
        at: "2026-10-27T10:00:00.000Z",
      } as never,
      agent()
    );
    expect(stored("b")?.fields).toEqual(page.fields);
    expect(stored("b")?.fields).toMatchObject({ kanoA: 1, kanoM: 2, kanoN: 3 });
  });
});

describe("Kano fixes: the count grid holds still", () => {
  it("keeps the saved view after a round answers features that were unanswered", () => {
    useWorkspaceStore.setState({
      prioritizations: [
        feature("a", "Answered", counts(3, 0, 0, 0, 0, 0)),
        feature("b", "Search"),
        feature("c", "Export"),
      ],
    });
    renderPage();
    fill("Search", [["I like it", "I dislike it", 3]]);
    fill("Export", [["I expect it", "I dislike it", 3]]);
    fireEvent.click(screen.getByRole("button", { name: "Show totals" }));
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    expect(stored("b")?.fields).toMatchObject({ kanoO: 3 });
    // The sheet kept its order, so the grid didn't start over.
    expect(screen.getByRole("button", { name: "Round saved" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Enter another round" })).toBeInTheDocument();
    expect(screen.getByLabelText("Search: I like it, then I dislike it")).toHaveValue(3);
  });

  it("keeps typed boxes when counts are saved in a row editor meanwhile", () => {
    useWorkspaceStore.setState({
      prioritizations: [
        feature("a", "Answered", counts(3, 0, 0, 0, 0, 0)),
        feature("b", "Search"),
        feature("c", "Export"),
      ],
    });
    renderPage();
    fill("Export", [["I like it", "I'm neutral", 2]]);
    fireEvent.click(screen.getByRole("button", { name: "Edit Search" }));
    const editor = screen.getByRole("button", { name: "Save" }).closest("form") as HTMLElement;
    fireEvent.click(within(editor).getByRole("radio", { name: "Survey counts" }));
    fireEvent.change(within(editor).getByLabelText(/^Performance \(O\)/), {
      target: { value: "4" },
    });
    fireEvent.submit(editor);
    expect(stored("b")?.fields).toMatchObject({ kanoO: 4 });
    expect(kanoSurvey(state().prioritizations ?? []).sheet?.items.map((i) => i.id)).toEqual([
      "a",
      "b",
      "c",
    ]);
    expect(screen.getByLabelText("Export: I like it, then I'm neutral")).toHaveValue(2);
  });
});

describe("Kano fixes: Better and Worse count only what says something", () => {
  it("waits for 3 answers that aren't Reverse or Questionable", () => {
    expect(shownCoefficients({ A: 1, O: 0, M: 0, I: 0, R: 1, Q: 1 })).toBeNull();
    expect(shownCoefficients({ A: 0, O: 0, M: 0, I: 0, R: 3, Q: 2 })).toBeNull();
    expect(shownCoefficients({ A: 2, O: 0, M: 1, I: 0, R: 4, Q: 0 })).toMatchObject({
      better: 2 / 3,
      n: 3,
    });
    useWorkspaceStore.setState({
      prioritizations: [
        feature("one", "One that counts", counts(1, 0, 0, 0, 1, 1)),
        feature("rq", "All contradictory", counts(0, 0, 0, 0, 3, 2)),
      ],
    });
    renderPage();
    // A category from 3 answers, but Better and Worse from the one that counts.
    expect(listed("Attractive")).toEqual([
      expect.stringContaining(
        "Better and Worse from 3 answers, not counting Reverse or Questionable (1 so far)"
      ),
    ]);
    expect(listed("Reverse")).toEqual([
      expect.stringContaining("All 5 answers were Reverse or Questionable: no Better or Worse"),
    ]);
    expect(screen.queryByRole("figure", { name: "Better vs Worse" })).toBeNull();
    expect(
      screen.getByText("Collect 2 more answers to see Better and Worse for a feature.")
    ).toBeInTheDocument();
  });

  it("gives the agent the same nulls", async () => {
    useWorkspaceStore.setState({
      prioritizations: [
        feature("one", "One that counts", counts(1, 0, 0, 0, 1, 1)),
        feature("ok", "Enough", counts(3, 1, 0, 0, 0, 0)),
      ],
    });
    const out = (await registry.get("tool.kano_model.list_items")!.handler({}, agent())) as Record<
      string,
      { id: string; extra?: { better?: number | null; worse?: number | null } }[]
    >;
    const one = out.attractive.find((r) => r.id === "one");
    expect(one?.extra).toMatchObject({ better: null, worse: null });
    expect(out.attractive.find((r) => r.id === "ok")?.extra?.better).toBe(1);
    const classified = (await registry
      .get("tool.kano_model.classify")!
      .handler({ counts: { A: 1, O: 0, M: 0, I: 0, R: 1, Q: 1 } } as never, agent())) as Record<
      string,
      unknown
    >;
    expect(classified).toMatchObject({ category: "attractive", better: null, worse: null });
    const recorded = (await registry
      .get("tool.kano_model.record_round")!
      .handler(
        { featureId: "ok", counts: { A: 1, O: 0, M: 0, I: 0, R: 1, Q: 1 } } as never,
        agent()
      )) as Record<string, unknown>;
    expect(recorded).toMatchObject({ n: 3, enough: true, better: null, worse: null });
  });
});

describe("Kano: the sentence is as firm as the answers", () => {
  /** Counts as A, O, M, I. */
  const says = (...features: [string, number, number, number, number][]) =>
    kanoVerdict(
      kanoRows(
        features.map(([t, a, o, m, i]) => feature(t.toLowerCase(), t, counts(a, o, m, i, 0, 0)))
      )
    );
  const FEW =
    "1 category comes from under 15 answers: ask at least 15 customers before relying on it.";

  it("says what to do first only with enough answers and a clear lead", () => {
    // All four read "Cover “Cards” first (Must-be)."
    expect(says(["Cards", 0, 1, 2, 0])).toBe(`“Cards” looks like Must-be so far; ${FEW}`);
    expect(says(["Cards", 1, 1, 1, 0])).toBe(`“Cards” looks like Must-be so far; ${FEW}`);
    expect(says(["Cards", 5, 6, 7, 2])).toBe(
      "“Cards” is only just Must-be (7 of 20 answers; Performance has 6)."
    );
    expect(says(["Cards", 4, 6, 28, 2])).toBe("Cover “Cards” first (Must-be).");
  });

  it("calls a wide lead that few answers can't settle probable, not “only just”", () => {
    // 10 against 4 read “only just”, as if one more answer could turn it.
    expect(says(["Cards", 1, 4, 10, 0])).toBe(
      "“Cards” is probably Must-be (10 of 15 answers; Performance has 4): ask more customers to be sure."
    );
    expect(says(["Cards", 1, 6, 9, 0])).toMatch(/^“Cards” is probably Must-be \(9 of 16/);
    expect(says(["Cards", 1, 7, 9, 0])).toMatch(/^“Cards” is only just Must-be \(9 of 17/);
  });

  it("puts what is clear before what isn't", () => {
    expect(says(["A", 1, 3, 20, 1], ["B", 4, 6, 7, 3], ["C", 3, 5, 6, 4], ["D", 0, 1, 3, 0])).toBe(
      `Cover “A” first (Must-be); “B” is only just Must-be (7 of 20 answers; Performance has 6); 1 more isn't clear yet; “D” looks like Must-be so far; ${FEW}`
    );
  });

  it("names a clear Performance feature before a Must-be nobody is sure of", () => {
    // One answer in five put "Login" first, over forty that agree on "Speed".
    expect(says(["Login", 0, 1, 2, 0], ["Speed", 4, 30, 4, 2])).toBe(
      `Invest in “Speed” (Performance); “Login” looks like Must-be so far; ${FEW}`
    );
    // A Must-be that is sure leaves it out, as before.
    expect(says(["Login", 2, 4, 30, 4], ["Speed", 4, 30, 4, 2])).toBe(
      "Cover “Login” first (Must-be)."
    );
    expect(says(["Login", 0, 1, 2, 0], ["Speed", 0, 3, 1, 0])).toMatch(
      /^“Login” looks like Must-be so far; 2 categories come from under 15 answers/
    );
  });

  it("holds Indifferent to the same", () => {
    expect(says(["Badges", 1, 1, 1, 22])).toBe("Customers don't mind “Badges” either way.");
    expect(says(["Badges", 0, 1, 0, 2])).toBe(`“Badges” looks like Indifferent so far; ${FEW}`);
  });

  it("holds Performance and Attractive to the same", () => {
    expect(says(["Fast", 2, 20, 2, 1])).toBe("Invest in “Fast” (Performance).");
    expect(says(["Fast", 1, 3, 0, 0])).toBe(`“Fast” looks like Performance so far; ${FEW}`);
    expect(says(["Dark", 20, 2, 0, 3])).toBe("“Dark” delights (Better 0.88).");
    expect(says(["Dark", 3, 0, 0, 1])).toBe(`“Dark” may delight (Better 0.75); ${FEW}`);
    // The one that surely delights, not the one with the best score from four answers.
    expect(says(["New", 4, 0, 0, 0], ["Dark", 20, 2, 0, 3])).toBe(
      `“Dark” delights (Better 0.88); ${FEW}`
    );
  });

  it("asks for a better question, not more answers, when they contradict", () => {
    const rows = kanoRows([feature("s", "Sounds", counts(1, 0, 0, 2, 0, 5))]);
    expect(kanoVerdict(rows)).toBe("“Sounds” got contradictory answers: check the question.");
  });

  it("tells an agent the same", async () => {
    const standing = async (c: Partial<Record<"A" | "O" | "M" | "I" | "R" | "Q", number>>) =>
      (
        (await registry
          .get("tool.kano_model.classify")!
          .handler({ counts: { A: 0, O: 0, M: 0, I: 0, R: 0, Q: 0, ...c } } as never, agent())) as {
          standing: string | null;
        }
      ).standing;
    expect(await standing({ O: 1, M: 2 })).toBe("early");
    expect(await standing({ A: 5, O: 6, M: 7, I: 2 })).toBe("close");
    expect(await standing({ A: 4, O: 6, M: 28, I: 2 })).toBe("clear");
    expect(await standing({ M: 2 })).toBeNull();
    useWorkspaceStore.setState({
      prioritizations: [
        feature("a", "Cards", counts(4, 6, 28, 2, 0, 0)),
        feature("b", "Export", { functional: "must", dysfunctional: "dislike" }),
        feature("c", "Old pick", { category: "must-be" }),
      ],
    });
    const listed = (await registry
      .get("tool.kano_model.list_items")!
      .handler({} as never, agent())) as Record<
      string,
      { id: string; extra?: { standing?: string } }[]
    >;
    expect(
      Object.fromEntries(listed["must-be"].map((r) => [r.id, r.extra?.standing ?? null]))
    ).toEqual({ a: "clear", b: "early", c: null });
  });

  it("measures the lead against the next class, among the answers in either", () => {
    const lead = (a: number, o: number, m: number, i: number) =>
      kanoLead({ A: a, O: o, M: m, I: i, R: 0, Q: 0 });
    expect(lead(0, 3, 9, 3)).toMatchObject({ count: 9, n: 15, clear: true });
    expect(lead(0, 4, 8, 3)).toMatchObject({
      count: 8,
      next: { category: "performance", count: 4 },
      clear: false,
    });
    expect(lead(0, 0, 3, 0)).toMatchObject({ next: null, clear: true });
    // A tie goes M, O, A, I, as the category does.
    expect(lead(5, 5, 5, 5)?.next).toEqual({ category: "performance", count: 5 });
    expect(lead(0, 0, 0, 0)).toBeNull();
  });
});

describe("Kano fixes: one person's answers say so", () => {
  it("marks a category from a single pair in the row and the verdict", () => {
    const rows = kanoRows([
      feature("sso", "SSO", counts(0, 1, 4, 0, 0, 0)),
      feature("csv", "Export", { functional: "must", dysfunctional: "dislike" }),
    ]);
    expect(featureView(rows.find((r) => r.row.id === "csv")!).fromPair).toBe(true);
    expect(featureView(rows.find((r) => r.row.id === "sso")!).fromPair).toBe(false);
    expect(kanoVerdict(rows)).toBe(
      "“SSO” and “Export” look like Must-be so far; 1 category comes from one person's answers: survey customers to confirm it; 1 category comes from under 15 answers: ask at least 15 customers before relying on it."
    );
    useWorkspaceStore.setState({ prioritizations: rows.map((r) => r.row) });
    renderPage();
    expect(listed("Must-be")).toEqual([
      expect.stringContaining("5 answers"),
      expect.stringContaining("One person's answers: I expect it / I dislike it"),
    ]);
    expect(
      screen.getByText(/From a survey, a feature's category shows from 3 answers\./)
    ).toBeInTheDocument();
  });
});

describe("Kano fixes: announcements and focus", () => {
  it("leaves the live line empty after Add, so only “Added …” is read out", async () => {
    renderPage();
    const form = screen.getByRole("button", { name: "Add" }).closest("form") as HTMLElement;
    const live = within(form).getByRole("status");
    expect(live).toHaveTextContent("");
    expect(within(form).getByText("Answer both questions to see the category.")).toBeVisible();
    fireEvent.change(screen.getByLabelText(/^Feature title/), { target: { value: "Dark mode" } });
    const pick = (group: string, value: string) =>
      fireEvent.click(
        within(within(form).getByRole("radiogroup", { name: group })).getByRole("radio", {
          name: value,
        })
      );
    pick("If it has this, how do you feel?", "I like it");
    expect(live).toHaveTextContent("Answer both questions to see the category.");
    pick("If it doesn't have this, how do you feel?", "I'm neutral");
    expect(live).toHaveTextContent(/Attractive \(A\)/);
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(state().prioritizations).toHaveLength(1);
    expect(within(form).getByRole("status")).toHaveTextContent("");
    await waitFor(() =>
      expect(screen.getByTestId("live-polite")).toHaveTextContent("Added “Dark mode”: Attractive")
    );
  });

  it("keeps counts another tab saved while the editor was open", () => {
    useWorkspaceStore.setState({
      prioritizations: [feature("k1", "Search", counts(8, 5, 0, 0, 0, 0))],
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Edit Search" }));
    const editor = screen.getByRole("button", { name: "Save" }).closest("form") as HTMLElement;
    act(() =>
      useWorkspaceStore.setState({
        prioritizations: [feature("k1", "Search", counts(9, 5, 0, 0, 0, 0))],
      })
    );
    fireEvent.change(within(editor).getByLabelText(/^Performance/), { target: { value: "7" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(stored("k1")?.fields).toMatchObject({ kanoA: 9, kanoO: 7, kanoN: 16 });
  });

  it("saves a count or a title set back after another tab changed it in the open editor", () => {
    const start = feature("k1", "Search", counts(8, 5, 0, 0, 0, 0));
    const elsewhere = feature("k1", "Find", counts(9, 5, 0, 0, 0, 0));
    useWorkspaceStore.setState({ prioritizations: [start] });
    renderPage();
    const open = () => {
      fireEvent.click(screen.getByRole("button", { name: "Edit Search" }));
      act(() => useWorkspaceStore.setState({ prioritizations: [elsewhere] }));
      const editor = within(screen.getByRole("button", { name: "Save" }).closest("form")!);
      expect(editor.getByLabelText(/^Feature title/)).toHaveValue("Find");
      expect(editor.getByLabelText(/^Attractive/)).toHaveValue(9);
      return editor;
    };
    const editor = open();
    fireEvent.change(editor.getByLabelText(/^Feature title/), { target: { value: "Search" } });
    fireEvent.change(editor.getByLabelText(/^Attractive/), { target: { value: "8" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(stored("k1")).toMatchObject({ title: "Search", fields: { kanoA: 8 } });
    // Left alone, the other tab's title and count stay.
    open();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(stored("k1")).toMatchObject({ title: "Find", fields: { kanoA: 9 } });
  });

  it("keeps an open editor, and what's typed, in its list when another tab changes the category", () => {
    const attractive = feature("k1", "Search", counts(9, 1, 1, 0, 0, 0));
    const mustBe = feature("k2", "Sign in", counts(0, 0, 9, 0, 0, 0));
    useWorkspaceStore.setState({ prioritizations: [attractive, mustBe] });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Edit Search" }));
    const title = within(list("Attractive")).getByLabelText<HTMLInputElement>(/^Feature title/);
    fireEvent.change(title, { target: { value: "Search by tag" } });
    act(() =>
      useWorkspaceStore.setState({
        prioritizations: [{ ...attractive, fields: counts(1, 1, 9, 0, 0, 0) }, mustBe],
      })
    );
    expect(title.isConnected).toBe(true);
    expect(title).toHaveFocus();
    expect(title).toHaveValue("Search by tag");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    // Closed, it goes to the list its answers put it in, and focus with it.
    expect(listed("Must-be").some((text) => text.includes("Search by tag"))).toBe(true);
    expect(screen.queryByRole("region", { name: /^Attractive/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Edit Search by tag" })).toHaveFocus();
    expect(stored("k1")).toMatchObject({
      title: "Search by tag",
      fields: { kanoM: 9, kanoA: 1 },
    });
  });

  it("puts focus back on the row's Edit button after Save and after Cancel", () => {
    useWorkspaceStore.setState({
      prioritizations: [
        feature("dm", "Dark mode", { functional: "like", dysfunctional: "neutral" }),
      ],
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Edit Dark mode" }));
    let editor = screen.getByRole("button", { name: "Save" }).closest("form") as HTMLElement;
    // A new answer moves the feature to Must-be.
    fireEvent.click(
      within(
        within(editor).getByRole("radiogroup", { name: "If it has this, how do you feel?" })
      ).getByRole("radio", { name: "I expect it" })
    );
    fireEvent.click(
      within(
        within(editor).getByRole("radiogroup", {
          name: "If it doesn't have this, how do you feel?",
        })
      ).getByRole("radio", { name: "I dislike it" })
    );
    fireEvent.submit(editor);
    expect(listed("Must-be")).toEqual([expect.stringContaining("Dark mode")]);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Edit Dark mode" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit Dark mode" }));
    editor = screen.getByRole("button", { name: "Save" }).closest("form") as HTMLElement;
    fireEvent.click(within(editor).getByRole("button", { name: "Cancel" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Edit Dark mode" }));
  });
});

describe("Kano fixes: the list, the exports and the plot agree", () => {
  const half = feature("a", "Half missed", counts(0, 5, 5, 5, 0, 0));
  const missed = feature("b", "Missed most", counts(0, 0, 20, 0, 0, 0));
  const same = feature("c", "Same as half", counts(0, 5, 5, 5, 0, 0));

  it("exports in list order, and numbers the plot the same way", () => {
    const ranked = kanoRows([half, missed, same]);
    const order = ["Missed most", "Half missed", "Same as half"];
    expect(toCsv(ranked).rows.map((r) => r[0])).toEqual(order);
    expect(plotted(ranked).map((f) => f.ranked.row.title)).toEqual(order);
    const md = toMarkdown(ranked);
    expect(md.indexOf("| Missed most")).toBeLessThan(md.indexOf("| Half missed"));
  });

  it("stands dots with the same Better and Worse side by side", () => {
    const [alone, first, second] = dotOffsets(plotted(kanoRows([half, missed, same])));
    for (const at of [alone, first]) expect(Math.hypot(at.dx, at.dy)).toBe(0);
    // A dot is 20 px across.
    expect(Math.hypot(second.dx, second.dy)).toBeGreaterThanOrEqual(20);
  });

  it("names every feature of a tie, and none for a Better or Worse of 0", () => {
    expect(plotSummary(plotted(kanoRows([half, same])))).toBe(
      "2 features with enough answers. " +
        "Most satisfying to have: “Half missed” and “Same as half” (Better 0.33). " +
        "Most missed when absent: “Half missed” and “Same as half” (Worse -0.67)."
    );
    expect(plotSummary(plotted(kanoRows([missed])))).toBe(
      "1 feature with enough answers. None satisfies more for being there (Better 0). " +
        "Most missed when absent: “Missed most” (Worse -1)."
    );
  });

  it("moves focus after a delete to a neighbour's Edit button, else the form", () => {
    useWorkspaceStore.setState({ prioritizations: [half, missed] });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Delete Missed most" }));
    expect(screen.getByRole("button", { name: "Edit Half missed" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Delete Half missed" }));
    expect(screen.getByLabelText(/Feature title/)).toHaveFocus();
  });
});
