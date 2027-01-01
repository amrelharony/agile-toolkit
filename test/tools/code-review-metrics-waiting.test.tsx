import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { registry } from "@/lib/actions/registry";
import { generateCodeReviewPrompts } from "@/lib/ai-prompts/code-review-metrics";
import { CODE_REVIEW_LOG_ID } from "@/lib/quality/review";
import { DEFAULT_CALENDAR } from "@/lib/sprints/calendar";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { CodeReviewLog, PrSample } from "@/lib/stores/workspace-types";

/**
 * Code Review Metrics with pull requests still waiting: the page, its
 * Markdown, the AI prompt and tool.code_review_metrics.list_state all say
 * how many got a review and how long the others have waited, in place of a
 * median over only the reviewed ones; and saving or pasting an open PR
 * again keeps its wait current.
 */

const toastSpy = vi.hoisted(() => Object.assign(vi.fn(), { dismiss: vi.fn() }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
const exported = vi.hoisted(() => ({
  last: null as null | { csvData: { headers: string[]; rows: (string | number)[][] } },
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: (p: { csvData: { headers: string[]; rows: (string | number)[][] } }) => {
    exported.last = p;
    return null;
  },
}));
const logSpy = vi.hoisted(() => vi.fn());
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: logSpy }),
}));
vi.mock("@/app/(tools)/code-review-metrics/charts", () => ({
  BandChart: () => null,
  WeeklyMedianChart: () => null,
  PrSizeScatterChart: () => null,
}));

import "@/lib/actions/tools/code-review-metrics";
import { CodeReviewMetricsClient } from "@/app/(tools)/code-review-metrics/code-review-metrics-client";
import { buildExample } from "@/app/(tools)/code-review-metrics/example";
import { reviewMarkdown } from "@/app/(tools)/code-review-metrics/markdown";

const pr = (id: string, over: Partial<PrSample> = {}): PrSample => ({
  id,
  prNumber: id,
  author: "Ana",
  openedAt: "2026-12-14T09:00",
  reviewerCount: 1,
  commentCount: 2,
  linesChanged: 50,
  ...over,
});
const times = <T,>(count: number, make: (i: number) => T) =>
  Array.from({ length: count }, (_, i) => make(i));
const LOG: CodeReviewLog = {
  id: CODE_REVIEW_LOG_ID,
  workingWindow: { start: "09:00", end: "17:00" },
  samples: [
    ...times(6, (i) =>
      pr(`1${i}`, { firstReviewAt: "2026-12-14T11:00", mergedAt: "2026-12-14T15:48" })
    ),
    ...times(8, (i) =>
      pr(`2${i}`, { commentCount: 0, openedAt: "2026-12-15T09:00", openAsOf: "2026-12-23T09:00" })
    ),
  ],
};
const VERDICT =
  "6 of 14 pull requests have had a first review, all within 2 working hours; the other 8 had waited up to 48 when last saved.";

const samples = () =>
  (useWorkspaceStore.getState().codeReviewLogs ?? []).find((d) => d.id === CODE_REVIEW_LOG_ID)
    ?.samples ?? [];
const seed = (log: CodeReviewLog | null) =>
  useWorkspaceStore.setState({ codeReviewLogs: log ? [log] : [], ceremonyCadences: [] });
const renderPage = () =>
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <CodeReviewMetricsClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );
const type = (label: RegExp, value: string, root: HTMLElement = document.body) =>
  fireEvent.change(within(root).getAllByLabelText(label)[0], { target: { value } });

beforeEach(() => {
  // Wednesday 23 December 2026, 14:00 here.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 23, 14, 0));
  seed(null);
  toastSpy.mockReset();
  logSpy.mockReset();
  exported.last = null;
});
afterEach(() => vi.useRealTimers());

describe("eight pull requests waiting beside six reviewed", () => {
  it("reads the same on the page, in the export, in the prompt and to the agent", async () => {
    seed(LOG);
    renderPage();
    expect(screen.getByText(VERDICT)).toBeInTheDocument();
    expect(screen.getByText("6 of 14 reviewed; the rest waited up to 48 h")).toBeInTheDocument();
    expect(screen.getByText("6 of 14 merged; the rest open up to 48 h")).toBeInTheDocument();
    expect(screen.getByText("Fewer than 85% have merged so far")).toBeInTheDocument();
    expect(
      screen.getByText(/Open PRs count up to when each was last saved, 23 Dec, 09:00 at the latest/)
    ).toBeInTheDocument();
    expect(screen.getAllByText("Open, 48 h so far").length).toBeGreaterThan(0);

    const md = reviewMarkdown(LOG, DEFAULT_CALENDAR);
    expect(md).toContain(`> ${VERDICT}`);
    expect(md).toContain(
      "- Median time to first review: — (6 of 14 reviewed; the rest waited up to 48 h)"
    );
    expect(md).toContain("| Up to 100 lines | 14 | 6 | Not half yet | Not half yet | 0 |");

    const [prompt] = generateCodeReviewPrompts({
      samples: LOG.samples,
      workingWindow: LOG.workingWindow,
    });
    expect(prompt.prompt).toContain(`Verdict: ${VERDICT}`);
    expect(prompt.prompt).toContain(
      "Median time to first review: — (6 of 14 reviewed; the rest waited up to 48 h)."
    );
    expect(prompt.prompt).toContain("| Waiting 48 h so far | Open, 48 h so far |");

    const action = registry.get("tool.code_review_metrics.list_state")!;
    const agent = (await action.handler!(
      {},
      {
        userId: "u",
        source: "agent",
        squadProfileIds: [],
      }
    )) as { verdict: string; medianFirstReviewWorkingHours: number | null; openAsOf: string };
    expect(agent).toMatchObject({
      verdict: VERDICT,
      medianFirstReviewWorkingHours: null,
      openAsOf: "2026-12-23T09:00",
      firstReview: { reached: 6, waiting: 8, untimed: 0, fewerThanHalf: true },
    });
  });

  it("separates missing review times from open PRs waiting for feedback everywhere", () => {
    const log = { ...LOG, samples: [pr("7", { commentCount: 3, openAsOf: "2026-12-23T09:00" })] };
    seed(log);
    renderPage();
    expect(document.body).toHaveTextContent(
      /1 open PR has review comments but no first review time/
    );
    expect(document.body).not.toHaveTextContent(/awaiting a first review/);
    expect(reviewMarkdown(log, DEFAULT_CALENDAR)).toContain("no first review time");
    const [{ prompt }] = generateCodeReviewPrompts(log);
    expect(prompt).not.toContain("| Waiting");
  });

  it("puts how long each has been open in the CSV", () => {
    seed(LOG);
    renderPage();
    const { headers, rows } = exported.last!.csvData;
    const cell = (row: number, name: string) => rows[row][headers.indexOf(name)];
    expect(cell(0, "Open so far (working)")).toBe("");
    expect(cell(6, "Open as of")).toBe("2026-12-23T09:00");
    expect(cell(6, "Open so far (working)")).toBe("48");
  });
});

describe("a log that records no first reviews", () => {
  it("says so everywhere, and calls no open PR unreviewed", async () => {
    // Ten merged and three open, from an export with no firstReviewAt column.
    const log: CodeReviewLog = {
      ...LOG,
      samples: [
        ...["01", "02", "03", "04", "07", "08", "09", "10", "11", "14"].map((d, i) =>
          pr(`10${i}`, { openedAt: `2026-12-${d}T09:00`, mergedAt: `2026-12-${d}T17:00` })
        ),
        ...["15", "16", "17"].map((d, i) =>
          pr(`12${i}`, { openedAt: `2026-12-${d}T09:00`, openAsOf: "2026-12-23T12:00" })
        ),
      ],
    };
    seed(log);
    renderPage();
    const verdict =
      "Half of pull requests merge within 8 working hours. No first review is recorded, so waiting times can't be told: edit a PR to add one, or import new PRs with a firstReviewAt column.";
    expect(screen.getByText(verdict)).toBeInTheDocument();
    expect(screen.getByText("Log 3 more PRs with a first review to see it")).toBeInTheDocument();
    expect(screen.getByText("Still open").closest("div")?.parentElement).toHaveTextContent(
      "Still open310 merged"
    );
    expect(document.body).not.toHaveTextContent(/awaiting a first review|had a first review/);

    const md = reviewMarkdown(log, DEFAULT_CALENDAR);
    expect(md).toContain(`> ${verdict}`);
    expect(md).toContain("| Up to 100 lines | 13 | 10 | — | 8 | 2 |");

    const [{ prompt }] = generateCodeReviewPrompts({
      samples: log.samples,
      workingWindow: log.workingWindow,
    });
    expect(prompt).toContain(
      "10 merged, 3 open (no first review is recorded for any, so waiting times can't be told)."
    );
    expect(prompt).toContain(`Verdict: ${verdict}`);
    expect(prompt).toContain("| 120 | Up to 100 lines | 50 | — | Open, 51 h so far |");
    expect(prompt).not.toContain("| Waiting");

    const state = await registry.get("tool.code_review_metrics.list_state")!.handler!(
      {},
      { userId: "u", source: "agent", squadProfileIds: [] }
    );
    expect(state).toMatchObject({
      verdict,
      openCount: 3,
      awaitingReviewCount: null,
      mergedWithoutReviewCount: 10,
      firstReview: { reached: 0, waiting: 0, fewerThanHalf: false },
    });
  });
});

describe("keeping an open pull request's wait current", () => {
  it("stamps one logged by hand with the time it was saved", async () => {
    renderPage();
    type(/^Author/, "Ben");
    type(/^Opened/, "2026-12-22T09:00");
    type(/^Reviewers/, "1");
    type(/^Review comments/, "0");
    type(/^Lines changed/, "40");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add PR" })));
    expect(samples()).toHaveLength(1);
    expect(samples()[0]).toMatchObject({ author: "Ben", openAsOf: "2026-12-23T14:00" });
  });

  it("counts a save with nothing changed as still open now, with no history entry", async () => {
    seed({ ...LOG, samples: [LOG.samples[13]] });
    renderPage();
    fireEvent.click(screen.getAllByRole("button", { name: "Edit PR 27" })[0]);
    const panel = screen.getByRole("heading", { name: "Edit PR 27" }).parentElement as HTMLElement;
    await act(async () => fireEvent.click(within(panel).getByRole("button", { name: "Save" })));
    expect(samples()[0]).toEqual({ ...LOG.samples[13], openAsOf: "2026-12-23T14:00" });
    expect(logSpy).not.toHaveBeenCalled();
  });

  it("updates open PRs from a pasted export, and Undo puts them back", async () => {
    seed(LOG);
    renderPage();
    type(
      /^CSV rows/,
      [
        "prNumber,author,openedAt,firstReviewAt,mergedAt,reviewerCount,commentCount,linesChanged",
        "20,Ana,2026-12-15T09:00,2026-12-22T09:00,2026-12-22T15:00,1,4,50",
        "30,Ben,2026-12-21T09:00,,,1,0,20",
        "10,Ana,2026-12-14T09:00,2026-12-14T11:00,2026-12-14T15:48,1,2,50",
      ].join("\n")
    );
    fireEvent.click(screen.getByRole("button", { name: "Check rows" }));
    expect(
      screen.getAllByText(
        "2 rows ready to import. 1 of them updates a PR logged as open. 1 row skipped as already logged (row 4: PR 10)."
      ).length
    ).toBeGreaterThan(0);
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Import 2 pull requests" }))
    );
    expect(samples()).toHaveLength(15);
    expect(samples()[6]).toMatchObject({ id: "20", mergedAt: "2026-12-22T15:00", commentCount: 4 });
    expect(samples()[6]).not.toHaveProperty("openAsOf");
    const [label, options] = toastSpy.mock.calls.at(-1)!;
    expect(label).toBe("Imported 1 pull request and updated 1 open one");
    act(() => options.action.onClick());
    expect(samples()).toEqual(LOG.samples);
  });

  it("says when every row only updates an open PR", async () => {
    seed(LOG);
    renderPage();
    type(
      /^CSV rows/,
      [
        "prNumber,author,openedAt,mergedAt,reviewerCount,commentCount,linesChanged",
        "20,Ana,2026-12-15T09:00,,1,4,50",
      ].join("\n")
    );
    fireEvent.click(screen.getByRole("button", { name: "Check rows" }));
    expect(
      screen.getAllByText("1 row ready to import. It updates a PR logged as open.").length
    ).toBeGreaterThan(0);
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Import 1 pull request" }))
    );
    expect(samples()).toHaveLength(14);
    expect(samples()[6]).toMatchObject({ id: "20", openAsOf: "2026-12-23T14:00" });
    expect(toastSpy.mock.calls.at(-1)?.[0]).toBe("Updated 1 open pull request");
  });
});

describe("an export that writes the PR number without its #", () => {
  const HEADER =
    "prNumber,author,openedAt,firstReviewAt,mergedAt,reviewerCount,commentCount,linesChanged";
  const NUMBERS = ["30", "31", "32", "33", "34", "35"];
  const checkRows = (...numbers: string[]) => {
    type(
      /^CSV rows/,
      [
        HEADER,
        ...numbers.map((n) => `${n},Ana,2026-12-21T09:00,2026-12-21T11:00,2026-12-21T15:00,1,2,50`),
      ].join("\n")
    );
    fireEvent.click(screen.getByRole("button", { name: "Check rows" }));
  };
  const typed = (n: string) =>
    pr(`typed-${n}`, {
      prNumber: `#${n}`,
      openedAt: "2026-12-21T09:00",
      openAsOf: "2026-12-21T09:05",
    });

  it("updates the PRs typed with one, as the page advises", async () => {
    seed({ ...LOG, samples: NUMBERS.map(typed) });
    renderPage();
    expect(document.body).toHaveTextContent(/import a fresh export/);
    checkRows(...NUMBERS);
    // It said "6 rows ready to import." and added six second copies.
    expect(
      screen.getAllByText("6 rows ready to import. They update PRs logged as open.").length
    ).toBeGreaterThan(0);
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Import 6 pull requests" }))
    );
    expect(samples().map((s) => [s.prNumber, s.mergedAt])).toEqual(
      NUMBERS.map((n) => [`#${n}`, "2026-12-21T15:00"])
    );
    expect(
      screen.getByText(
        "Half of pull requests get a first review within 2 working hours and merge within 6."
      )
    ).toBeInTheDocument();
  });

  it("isn't logged twice when the PR was logged between the check and the import", async () => {
    seed(LOG);
    renderPage();
    checkRows("30", "#31");
    const since = [typed("30"), { ...typed("31"), prNumber: "31" }];
    act(() => seed({ ...LOG, samples: [...LOG.samples, ...since] }));
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Import 2 pull requests" }))
    );
    expect(samples()).toHaveLength(16);
    expect(toastSpy).not.toHaveBeenCalled();
  });
});

describe("a PR closed without merging", () => {
  const HEADER =
    "prNumber,author,openedAt,mergedAt,closedAt,reviewerCount,commentCount,linesChanged";
  const checkRows = (...rows: string[]) => {
    type(/^CSV rows/, [HEADER, ...rows].join("\n"));
    fireEvent.click(screen.getByRole("button", { name: "Check rows" }));
  };

  it("is taken out of the log by the import, and Undo puts it back in its place", async () => {
    seed(LOG);
    renderPage();
    checkRows(
      "20,Ana,2026-12-15T09:00,,2026-12-16T09:00,1,2,50",
      "21,Ana,2026-12-15T09:00,2026-12-22T15:00,2026-12-22T15:00,1,2,50",
      "30,Ben,2026-12-22T09:00,,,1,0,20"
    );
    expect(
      screen.getAllByText(
        "2 rows ready to import. 1 of them updates a PR logged as open. PR 20 is logged as open but was closed without merging: importing takes it out of the log."
      ).length
    ).toBeGreaterThan(0);
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Import 2 pull requests, take out 1" }))
    );
    expect(samples().map((s) => s.id)).not.toContain("20");
    expect(samples()).toHaveLength(14);
    const [label, options] = toastSpy.mock.calls.at(-1)!;
    expect(label).toBe(
      "Imported 1 pull request, updated 1 open one and took out 1 closed without merging"
    );
    act(() => options.action.onClick());
    expect(samples()).toEqual(LOG.samples);
  });

  it("isn't one whose closed column says false: it comes in as open", async () => {
    // The GitHub CLI's `closed` is true or false. It said "PRs 30, 31 and 32
    // are logged as open but were closed without merging".
    const open = (n: string, openedAt: string, over: Partial<PrSample> = {}) =>
      pr(n, { openedAt, openAsOf: "2026-12-21T12:00", ...over });
    seed({
      ...LOG,
      samples: [
        open("30", "2026-12-21T09:00"),
        open("31", "2026-12-21T10:00"),
        open("32", "2026-12-21T11:00"),
      ],
    });
    renderPage();
    type(
      /^CSV rows/,
      [
        "number,author,openedAt,mergedAt,closed,reviewerCount,commentCount,linesChanged",
        "30,alice,2026-12-21T09:00,,false,1,2,50",
        "31,alice,2026-12-21T10:00,,false,1,2,50",
        "32,alice,2026-12-21T11:00,,false,1,2,50",
        "33,alice,2026-12-22T10:00,,false,1,2,50",
      ].join("\n")
    );
    fireEvent.click(screen.getByRole("button", { name: "Check rows" }));
    expect(
      screen.getAllByText("4 rows ready to import. 3 of them update PRs logged as open.").length
    ).toBeGreaterThan(0);
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Import 4 pull requests" }))
    );
    expect(samples().map((s) => [s.prNumber, s.openAsOf])).toEqual(
      ["30", "31", "32", "33"].map((n) => [n, "2026-12-23T14:00"])
    );
  });

  it("can be all there is to do, unless it has been merged since the check", async () => {
    seed(LOG);
    renderPage();
    const rows = ["20", "22"].map((n) => `${n},Ana,2026-12-15T09:00,,2026-12-16T09:00,1,2,50`);
    checkRows(...rows);
    // It said "No rows ready to import." and left both waiting.
    expect(
      screen.getAllByText(
        "PRs 20 and 22 are logged as open but were closed without merging: importing takes them out of the log."
      ).length
    ).toBeGreaterThan(0);
    act(() =>
      seed({
        ...LOG,
        samples: LOG.samples.map((s) =>
          s.id === "22" ? { ...s, mergedAt: "2026-12-23T10:00", openAsOf: undefined } : s
        ),
      })
    );
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Take out 2 closed pull requests" }))
    );
    expect(samples().map((s) => s.id)).not.toContain("20");
    expect(samples().map((s) => s.id)).toContain("22");
    expect(toastSpy.mock.calls.at(-1)![0]).toBe("Took out 1 pull request closed without merging");
  });
});

describe("open PRs logged once and left", () => {
  it("are named on the page, in the export, in the prompt and to the agent", async () => {
    const left = {
      ...LOG,
      samples: LOG.samples.map((s) => (s.openAsOf ? { ...s, openAsOf: "2026-12-15T09:30" } : s)),
    };
    seed(left);
    renderPage();
    const verdict =
      "Half of pull requests get a first review within 2 working hours and merge within 6.8. 8 open ones were last saved on 15 Dec and count only up to then: edit and save each, or import a fresh export.";
    expect(screen.getByText(verdict)).toBeInTheDocument();
    expect(reviewMarkdown(left, DEFAULT_CALENDAR)).toContain(verdict);
    expect(generateCodeReviewPrompts(left)[0].prompt).toContain(verdict);
    const state = (await registry
      .get("tool.code_review_metrics.list_state")!
      .handler({}, { userId: "u", source: "agent", squadProfileIds: [] })) as {
      verdict: string;
      staleOpenCount: number;
    };
    expect(state).toMatchObject({ verdict, staleOpenCount: 8 });
  });
});

describe("the example", () => {
  it("counts its two open PRs", () => {
    const md = reviewMarkdown(buildExample("2026-12-23"), DEFAULT_CALENDAR);
    expect(md).toContain("22 merged, 2 open");
    expect(md).not.toContain("counted yet");
    expect(md).toMatch(
      /Median cycle time: [\d.]+ h working \([\d.]+ h elapsed · 22 merged, 2 still open\)/
    );
  });
});
