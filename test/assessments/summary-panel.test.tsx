/**
 * AssessmentSummaryPanel (components/assessments/summary-panel): the AI
 * line beside "Ask Amr for a summary" only while the button will send,
 * "Suggest without AI" from the bands, keeping the paragraph and focus
 * lines with Undo (each toast its own id), focus lines refused without a
 * summary or past three, Send to by tool (none for Feedback Studio, none
 * for an example round, saying why once) under a sourceRef the back-link
 * scan reads, and removing what was kept.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { teamAssessmentsSummaryTask } from "@/lib/ai/tasks/team-assessments.lite";
import { feedbackStudioSummaryTask } from "@/lib/ai/tasks/feedback-studio.lite";
import { scoreRound } from "@/lib/assessments/score";
import {
  ASSESSMENT_NOTHING_TO_READ,
  assessmentSummaryFallback,
  type AssessmentSummaryInput,
} from "@/lib/assessments/summary";
import { ASSESSMENT_AI_SENDS } from "@/lib/site/assessment-disclosure";
import type { AssessmentRound, AssessmentSummary } from "@/lib/stores/workspace-types";
import { VISITOR_AI_CONSENT_KEY, VISITOR_AI_CONSENT_VERSION } from "@/lib/visitor-ai/consent";
import { SAMPLE, countsFrom, round, sheetAll } from "./fixtures";

const h = vi.hoisted(() => ({
  undos: [] as { label: string; id?: string; revert: () => void }[],
}));

vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
vi.mock("@/lib/utils/undoable", () => ({
  undoable: (a: { label: string; id?: string; apply: () => void; revert: () => void }) => {
    a.apply();
    h.undos.push(a);
  },
}));

import {
  AssessmentSummaryPanel,
  EXAMPLE_NOT_SENT,
  FOCUS_FULL,
  FOCUS_NEEDS_SUMMARY,
  NOTHING_NEW_TO_KEEP,
  focusSourceRef,
  keepSuggestions,
  type SummaryAdded,
} from "@/components/assessments/summary-panel";

/** Six people: focus low, help high, pace mixed (as the sample's fallback reads them). */
function lowFocusRound(o: Partial<AssessmentRound> = {}): AssessmentRound {
  return round({
    responses: 6,
    counts: countsFrom(SAMPLE, [
      { ...sheetAll(SAMPLE, 1), "focus-split": 3, "help-ask": 4, "help-offer": 4 },
      { ...sheetAll(SAMPLE, 1), "focus-split": 3, "help-ask": 4, "help-offer": 3 },
      { ...sheetAll(SAMPLE, 0), "focus-split": 4, "help-ask": 3, "help-offer": 4 },
      { ...sheetAll(SAMPLE, 2), "focus-split": 3, "help-ask": 4, "help-offer": 4 },
      { ...sheetAll(SAMPLE, 1), "focus-split": 3, "help-ask": 3, "help-offer": 3 },
      { ...sheetAll(SAMPLE, 2), "focus-split": 2, "help-ask": 4, "help-offer": 4 },
    ]),
    ...o,
  });
}

type Accept = (next: AssessmentSummary, added: SummaryAdded[]) => (() => void) | false;

function Harness({
  initial,
  toolId = "team-assessments",
  onAccept,
  onRemove,
  links = true,
  exampleReasonShown,
}: {
  initial: AssessmentRound;
  toolId?: "team-assessments" | "feedback-studio" | "sm-growth";
  onAccept?: Accept;
  onRemove?: (next: AssessmentSummary | null) => (() => void) | false;
  links?: boolean;
  exampleReasonShown?: boolean;
}) {
  const [r, setR] = useState(initial);
  const score = scoreRound(SAMPLE, r);
  return (
    <AssessmentSummaryPanel
      toolId={toolId}
      task={toolId === "feedback-studio" ? feedbackStudioSummaryTask : teamAssessmentsSummaryTask}
      instrument={SAMPLE}
      round={r}
      score={score}
      onAccept={(next, added) => {
        const out = onAccept ? onAccept(next, added) : undefined;
        if (out === false) return false;
        const before = r;
        setR({ ...r, summary: next });
        return () => setR(before);
      }}
      onRemove={
        onRemove
          ? (next) => {
              const out = onRemove(next);
              if (out === false) return false;
              const before = r;
              setR({ ...r, summary: next ?? undefined });
              return () => setR(before);
            }
          : undefined
      }
      onFocusLinksChange={links ? () => {} : undefined}
      exampleReasonShown={exampleReasonShown}
    />
  );
}

function renderPanel(props: Parameters<typeof Harness>[0]) {
  return render(
    <TooltipProvider>
      <LiveAnnouncerProvider>
        <Harness {...props} />
      </LiveAnnouncerProvider>
    </TooltipProvider>
  );
}

const kept: AssessmentSummary = {
  text: "Focus is the lowest area.",
  focus: [{ dimensionId: "focus", text: "Agree one Sprint Goal." }],
  source: "fallback",
  at: "2026-11-30T10:00:00.000Z",
};

beforeEach(() => {
  h.undos = [];
  vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "");
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe("AssessmentSummaryPanel: asking", () => {
  it("shows the AI line only while the button will send", () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "1");
    renderPanel({ initial: lowFocusRound() });
    expect(screen.getByRole("button", { name: "Ask Amr for a summary" })).toBeInTheDocument();
    expect(screen.getByText(ASSESSMENT_AI_SENDS)).toBeInTheDocument();
  });

  it("with AI off, offers Suggest without AI and no AI line", async () => {
    renderPanel({ initial: lowFocusRound() });
    expect(screen.queryByText(ASSESSMENT_AI_SENDS)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Suggest without AI" }));
    const list = await screen.findByRole("region", { name: "Suggested summary" });
    expect(within(list).getByText(/^Suggested without AI/)).toBeInTheDocument();
    expect(within(list).getByText(/^The strongest area is Helping each other/)).toBeInTheDocument();
    expect(within(list).getByText(/^Shared focus: Agree one Sprint Goal/)).toBeInTheDocument();
  });

  it("says there is nothing to read below the round's minimum, with no button", () => {
    renderPanel({ initial: lowFocusRound({ minN: 7 }) });
    expect(screen.getByText(ASSESSMENT_NOTHING_TO_READ)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /summary|without AI/ })).toBeNull();
  });

  it("sends scores only: no round name, note or sprint", () => {
    const spy = vi.spyOn(teamAssessmentsSummaryTask, "fallback");
    renderPanel({
      initial: lowFocusRound({
        name: "Planted round name",
        note: "Planted note",
        sprintId: "spr_planted",
      }),
    });
    fireEvent.click(screen.getByRole("button", { name: "Suggest without AI" }));
    const input = spy.mock.calls[0]?.[0] as AssessmentSummaryInput;
    expect(input.instrumentId).toBe("_sample");
    expect(JSON.stringify(input)).not.toMatch(/Planted|spr_planted/);
    spy.mockRestore();
  });
});

describe("AssessmentSummaryPanel: keeping", () => {
  it("keeps the paragraph with Undo, then a focus line, each its own write", async () => {
    const onAccept = vi.fn<Accept>(() => undefined as unknown as () => void);
    renderPanel({ initial: lowFocusRound(), onAccept });
    fireEvent.click(screen.getByRole("button", { name: "Suggest without AI" }));
    const list = await screen.findByRole("region", { name: "Suggested summary" });
    fireEvent.click(within(list).getByRole("button", { name: /^Keep: The strongest area/ }));
    expect(onAccept).toHaveBeenCalledTimes(1);
    const [next, added] = onAccept.mock.calls[0];
    expect(next.text).toMatch(/^The strongest area is Helping each other/);
    expect(next.focus).toEqual([]);
    expect(next.source).toBe("fallback");
    expect(next.questions?.length).toBeGreaterThan(0);
    expect(added.map((a) => a.kind)).toEqual(["summary"]);
    expect(h.undos.at(-1)).toMatchObject({
      label: "Kept the summary",
      id: "assessment-summary-kept",
    });
    expect(await screen.findByText("Summary (suggested without AI)")).toBeInTheDocument();

    fireEvent.click(within(list).getByRole("button", { name: /^Keep: Shared focus/ }));
    expect(onAccept).toHaveBeenCalledTimes(2);
    const [withFocus, addedFocus] = onAccept.mock.calls[1];
    expect(withFocus.text).toBe(next.text);
    expect(withFocus.focus.map((f) => f.dimensionId)).toEqual(["focus"]);
    expect(addedFocus).toEqual([
      {
        kind: "focus",
        focus: expect.objectContaining({ dimensionId: "focus", toolId: "sprint-goal" }),
        source: "fallback",
      },
    ]);

    // Undo puts the round back as it was before the focus line.
    act(() => h.undos.at(-1)?.revert());
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /Send to… Agree one Sprint Goal/ })).toBeNull()
    );
  });

  it("offers the summary again when its keep is undone, and Keep all keeps it", async () => {
    const onAccept = vi.fn<Accept>(() => undefined as unknown as () => void);
    renderPanel({ initial: lowFocusRound(), onAccept });
    fireEvent.click(screen.getByRole("button", { name: "Suggest without AI" }));
    const list = await screen.findByRole("region", { name: "Suggested summary" });
    fireEvent.click(within(list).getByRole("button", { name: /^Keep: The strongest area/ }));
    await waitFor(() =>
      expect(within(list).queryByRole("button", { name: /^Keep: The strongest area/ })).toBeNull()
    );

    act(() => h.undos.at(-1)?.revert());
    expect(
      await within(list).findByRole("button", { name: /^Keep: The strongest area/ })
    ).toBeInTheDocument();

    fireEvent.click(within(list).getByRole("button", { name: /^Keep all/ }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(onAccept).toHaveBeenCalledTimes(2);
    const [next, added] = onAccept.mock.calls[1];
    expect(added[0].kind).toBe("summary");
    expect(next.text).toMatch(/^The strongest area is Helping each other/);
  });

  it("says nothing is new when the round already keeps every suggestion", async () => {
    const onAccept = vi.fn<Accept>(() => undefined as unknown as () => void);
    renderPanel({ initial: lowFocusRound(), onAccept });
    fireEvent.click(screen.getByRole("button", { name: "Suggest without AI" }));
    const list = await screen.findByRole("region", { name: "Suggested summary" });
    fireEvent.click(within(list).getByRole("button", { name: /^Keep all/ }));
    expect(onAccept).toHaveBeenCalledTimes(1);

    // Asked again, the same lines come back: nothing to keep, no Keep buttons.
    fireEvent.click(screen.getByRole("button", { name: "Suggest without AI" }));
    expect(await screen.findByText(NOTHING_NEW_TO_KEEP)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Keep/ })).toBeNull();
    expect(onAccept).toHaveBeenCalledTimes(1);
  });

  it("refuses a focus line before any summary is kept, keeping it in the list", async () => {
    const onAccept = vi.fn<Accept>(() => undefined as unknown as () => void);
    renderPanel({ initial: lowFocusRound(), onAccept });
    fireEvent.click(screen.getByRole("button", { name: "Suggest without AI" }));
    const list = await screen.findByRole("region", { name: "Suggested summary" });
    const keepFocus = within(list).getByRole("button", { name: /^Keep: Shared focus/ });
    fireEvent.click(keepFocus);
    expect(onAccept).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(FOCUS_NEEDS_SUMMARY);
    expect(keepFocus).toBeInTheDocument();
  });

  it("keeps everything in one write with Keep all", async () => {
    const onAccept = vi.fn<Accept>(() => undefined as unknown as () => void);
    renderPanel({ initial: lowFocusRound(), onAccept });
    fireEvent.click(screen.getByRole("button", { name: "Suggest without AI" }));
    const list = await screen.findByRole("region", { name: "Suggested summary" });
    fireEvent.click(within(list).getByRole("button", { name: /^Keep all/ }));
    expect(onAccept).toHaveBeenCalledTimes(1);
    const [next, added] = onAccept.mock.calls[0];
    expect(added[0].kind).toBe("summary");
    expect(next.focus.length).toBe(added.length - 1);
    expect(h.undos.at(-1)?.label).toMatch(/^Kept the summary and \d focus lines?$/);
  });

  it("keeps one focus line per dimension, three at most", () => {
    const meta = { source: "ai" as const, at: "2026-11-30T11:00:00.000Z" };
    const full: AssessmentSummary = {
      ...kept,
      focus: ["a", "b", "c"].map((d) => ({ dimensionId: d, text: `Try ${d}` })),
    };
    const out = keepSuggestions(full, [{ kind: "focus", dimensionId: "d", text: "Try d" }], meta);
    expect(out).toEqual({ ok: false, reason: FOCUS_FULL });
    const sent = {
      ...kept,
      focus: [
        {
          dimensionId: "focus",
          text: "Old",
          sentTo: [
            { route: "retro-topic" as const, targetId: "t1", at: "2026-11-30T09:00:00.000Z" },
          ],
        },
      ],
    };
    const replaced = keepSuggestions(
      sent,
      [{ kind: "focus", dimensionId: "focus", text: "New" }],
      meta
    );
    expect(replaced.ok && replaced.next.focus).toEqual([
      { dimensionId: "focus", text: "New", sentTo: sent.focus[0].sentTo },
    ]);
  });

  it("names the way a focus line kept on its own was suggested, keeping the summary's", () => {
    const at = "2026-11-30T11:00:00.000Z";
    const out = keepSuggestions(
      { ...kept, source: "ai" },
      [{ kind: "focus", dimensionId: "d", text: "Try d" }],
      { source: "fallback", at }
    );
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.added[0]).toEqual({
      kind: "focus",
      focus: { dimensionId: "d", text: "Try d" },
      source: "fallback",
    });
    expect(out.next.source).toBe("ai");
  });
});

describe("AssessmentSummaryPanel: what was kept", () => {
  it("offers Send to on a focus line for Team Assessments", () => {
    renderPanel({ initial: lowFocusRound({ summary: kept }) });
    expect(screen.getByRole("button", { name: "Send to… Agree one Sprint Goal." })).toBeEnabled();
  });

  it("offers no Send to for Feedback Studio", () => {
    renderPanel({ initial: lowFocusRound({ summary: kept }), toolId: "feedback-studio" });
    expect(screen.getByText("Shared focus: Agree one Sprint Goal.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Send to/ })).toBeNull();
  });

  it("sends a focus line under its tool's own literal id, with the round as its document", () => {
    expect(focusSourceRef("team-assessments", "asmt_r1", "focus")).toEqual({
      tool: "team-assessments",
      id: "asmt_r1:focus",
      doc: "asmt_r1",
    });
    expect(focusSourceRef("sm-growth", "asmt_r1", "focus")?.tool).toBe("sm-growth");
    expect(focusSourceRef("team-topologies", "asmt_r1", "focus")?.tool).toBe("team-topologies");
    expect(focusSourceRef("feedback-studio", "asmt_r1", "focus")).toBeNull();
    // The hand-off scan (SENT_RE in test/handoffs/outcomes-sources.test.ts) reads only a
    // literal or an UPPER_CASE constant after `tool:`, so it must find all three senders.
    const src = readFileSync(
      join(process.cwd(), "src/components/assessments/summary-panel.tsx"),
      "utf8"
    );
    const SENT_RE =
      /sourceRef(?::\s*HandoffRef)?\s*[:=]\s*\{\s*tool:\s*(?:"([^"]+)"|([A-Z][A-Z0-9_]*))\s*,\s*id:/g;
    const sent = Array.from(src.matchAll(SENT_RE)).map((m) => m[1] ?? m[2]);
    expect(sent.sort()).toEqual(["sm-growth", "team-assessments", "team-topologies"]);
  });

  it("never sends an example round's focus lines, saying why", () => {
    renderPanel({ initial: lowFocusRound({ id: "example-asmt-1", summary: kept }) });
    const send = screen.getByRole("button", { name: "Send to… Agree one Sprint Goal." });
    expect(send).toBeDisabled();
    // The reason sits beside the off trigger, as its description, and only there.
    expect(send).toHaveAccessibleDescription(EXAMPLE_NOT_SENT);
    expect(screen.getAllByText(EXAMPLE_NOT_SENT)).toHaveLength(1);
  });

  it("says why an example round's focus lines can't be sent once, however many there are", () => {
    const two: AssessmentSummary = {
      ...kept,
      focus: [
        { dimensionId: "focus", text: "Agree one Sprint Goal." },
        { dimensionId: "pace", text: "Leave slack in the sprint." },
      ],
    };
    renderPanel({ initial: lowFocusRound({ id: "example-asmt-1", summary: two }) });
    const first = screen.getByRole("button", { name: "Send to… Agree one Sprint Goal." });
    const second = screen.getByRole("button", { name: "Send to… Leave slack in the sprint." });
    expect(first).toBeDisabled();
    expect(second).toBeDisabled();
    expect(first).toHaveAccessibleDescription(EXAMPLE_NOT_SENT);
    expect(screen.getAllByText(EXAMPLE_NOT_SENT)).toHaveLength(1);
  });

  it("leaves the reason to the tool when it already shows it beside an earlier send", () => {
    renderPanel({
      initial: lowFocusRound({ id: "example-asmt-1", summary: kept }),
      exampleReasonShown: true,
    });
    const send = screen.getByRole("button", { name: "Send to… Agree one Sprint Goal." });
    expect(send).toBeDisabled();
    expect(screen.queryByText(EXAMPLE_NOT_SENT)).toBeNull();
  });

  it("removes a focus line, then the summary, each with its own Undo", async () => {
    const onRemove = vi.fn(() => undefined as unknown as () => void);
    renderPanel({ initial: lowFocusRound({ summary: kept }), onRemove });
    fireEvent.click(
      screen.getByRole("button", { name: "Remove Shared focus: Agree one Sprint Goal." })
    );
    expect(onRemove).toHaveBeenLastCalledWith({ ...kept, focus: [] });
    expect(h.undos.at(-1)).toMatchObject({ id: "assessment-focus-removed" });
    await waitFor(() => expect(screen.getByText(/^Summary/)).toHaveFocus());
    fireEvent.click(screen.getByRole("button", { name: "Remove the summary" }));
    expect(onRemove).toHaveBeenLastCalledWith(null);
    expect(h.undos.at(-1)).toMatchObject({
      label: "Removed the summary",
      id: "assessment-summary-removed",
    });
    await waitFor(() => expect(screen.queryByText(/^Summary/)).toBeNull());
  });
});

describe("AssessmentSummaryPanel: another round shown", () => {
  /** One panel, no key, showing one of two rounds of the same check (as a tool renders it). */
  function Switcher({
    onAccept,
  }: {
    onAccept: (roundId: string, next: AssessmentSummary) => void;
  }) {
    const [rounds, setRounds] = useState([
      lowFocusRound({ id: "asmt_alice001" }),
      lowFocusRound({ id: "asmt_bob00001" }),
    ]);
    const [shown, setShown] = useState(0);
    const r = rounds[shown];
    return (
      <>
        <button type="button" onClick={() => setShown(1)}>
          Show the other round
        </button>
        <AssessmentSummaryPanel
          toolId="team-assessments"
          task={teamAssessmentsSummaryTask}
          instrument={SAMPLE}
          round={r}
          score={scoreRound(SAMPLE, r)}
          onAccept={(next) => {
            onAccept(r.id, next);
            setRounds((all) => all.map((x) => (x.id === r.id ? { ...x, summary: next } : x)));
            return () => {};
          }}
        />
      </>
    );
  }
  function renderSwitcher() {
    const onAccept = vi.fn<(roundId: string, next: AssessmentSummary) => void>();
    render(
      <TooltipProvider>
        <LiveAnnouncerProvider>
          <Switcher onAccept={onAccept} />
        </LiveAnnouncerProvider>
      </TooltipProvider>
    );
    return onAccept;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    window.localStorage.removeItem(VISITOR_AI_CONSENT_KEY);
  });

  it("drops the suggestions listed for one round when another is shown", async () => {
    const onAccept = renderSwitcher();
    fireEvent.click(screen.getByRole("button", { name: "Suggest without AI" }));
    const list = await screen.findByRole("region", { name: "Suggested summary" });
    expect(within(list).getByRole("button", { name: /^Keep: The strongest area/ })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Show the other round" }));
    await waitFor(() =>
      expect(screen.queryByRole("region", { name: "Suggested summary" })).toBeNull()
    );
    expect(screen.queryByRole("button", { name: /^Keep/ })).toBeNull();
    expect(onAccept).not.toHaveBeenCalled();

    // Asked again on the round shown now, Keep writes onto that round.
    fireEvent.click(screen.getByRole("button", { name: "Suggest without AI" }));
    const again = await screen.findByRole("region", { name: "Suggested summary" });
    fireEvent.click(within(again).getByRole("button", { name: /^Keep: The strongest area/ }));
    expect(onAccept).toHaveBeenCalledTimes(1);
    expect(onAccept.mock.calls[0][0]).toBe("asmt_bob00001");
  });

  it("leaves out an answer that arrives after another round is shown", async () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "1");
    window.localStorage.setItem(VISITOR_AI_CONSENT_KEY, VISITOR_AI_CONSENT_VERSION);
    const answers: { input: AssessmentSummaryInput; resolve: (r: Response) => void }[] = [];
    const fetchMock = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((resolve) => {
          const body = JSON.parse(String(init.body)) as { input: AssessmentSummaryInput };
          answers.push({ input: body.input, resolve });
        })
    );
    vi.stubGlobal("fetch", fetchMock);
    const reply = async (n: number) => {
      const { input, resolve } = answers[n];
      await act(async () => {
        resolve(
          new Response(
            JSON.stringify({ ok: true, data: assessmentSummaryFallback(input), source: "ai" }),
            { status: 200 }
          )
        );
      });
    };
    const onAccept = renderSwitcher();
    const ask = screen.getByRole("button", { name: "Ask Amr for a summary" });

    fireEvent.click(ask);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Show the other round" }));
    await reply(0);
    await waitFor(() => expect(ask).not.toHaveAttribute("aria-busy"));
    expect(screen.queryByRole("region", { name: "Suggested summary" })).toBeNull();
    expect(onAccept).not.toHaveBeenCalled();

    // Asked on the round shown, the answer is listed.
    fireEvent.click(ask);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await reply(1);
    expect(await screen.findByRole("region", { name: "Suggested summary" })).toBeInTheDocument();
  });
});
