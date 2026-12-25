/**
 * AssessmentRunPanel (components/assessments/run-panel) and its ways: the
 * vote kit's room and count entry (mocked here, so its props are read
 * straight off), "Pass one phone round", and the self check. The room's
 * subject stays put while live, and the phone round's from its first
 * answer (the tool hears when it starts and ends, and it is never saved
 * under another subject); a sensitive check is paper-only, asked once and
 * carries the host note, results are reported once per way, and the self
 * check's saving line is owner-aware and waits for auth.
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState, type ReactNode } from "react";
import type { VoteRoundResult } from "@/lib/realtime/vote-room/aggregate";
import { questionnaireIdOf } from "@/lib/assessments/counts";
import type { AssessmentRoundDraft, AssessmentSaveMeta } from "@/lib/assessments/rounds";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import {
  ASSESSMENT_SENSITIVE_HOST_NOTE,
  SELF_CHECK_SAVED_OWNER,
  SELF_CHECK_SAVED_VISITOR,
  passDeviceNote,
} from "@/lib/site/assessment-disclosure";
import { SAMPLE, sampleCopy } from "./fixtures";

const h = vi.hoisted(() => ({
  auth: null as { status: string; user: { id: string } | null } | null,
  /** The vote kit panel's latest props. */
  panel: null as null | Record<string, unknown>,
  undos: [] as { label: string; id?: string; revert: () => void }[],
}));

vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => h.auth }));
vi.mock("@/lib/utils/undoable", () => ({
  undoable: (a: { label: string; id?: string; apply: () => void; revert: () => void }) => {
    a.apply();
    h.undos.push(a);
  },
}));
vi.mock("@/components/collab/vote-room/vote-round-panel", async () => {
  const React = await import("react");
  function VoteRoundPanel(props: Record<string, unknown>) {
    h.panel = props;
    const [result, setResult] = React.useState<VoteRoundResult | null>(null);
    const also = props.alsoOneScreen as { description: ReactNode; action: ReactNode } | undefined;
    return (
      <div data-testid="vote-round-panel">
        {also && (
          <div data-testid="also-one-screen">
            {also.description}
            {also.action}
          </div>
        )}
        <button
          type="button"
          onClick={() => setResult((window as unknown as { __result: VoteRoundResult }).__result)}
        >
          Fake reveal
        </button>
        {result && (props.renderResults as (r: VoteRoundResult) => ReactNode)(result)}
      </div>
    );
  }
  return { VoteRoundPanel };
});

import { AssessmentRunPanel, OTHER_CHECK_PROBLEM } from "@/components/assessments/run-panel";
import { InstrumentPicker, LIVE_PICKER_REASON } from "@/components/assessments/instrument-picker";

const LABELS = ["Not at all", "A little", "Somewhat", "Mostly", "Completely"];

/** A revealed result of `inst`'s questionnaire, every statement at point index `i`. */
function resultOf(
  inst: AssessmentInstrument,
  ballots: number,
  i: number,
  o: Partial<VoteRoundResult> = {}
): VoteRoundResult {
  return {
    roundId: "r1",
    tool: "team-assessments",
    questionnaireId: questionnaireIdOf(inst),
    title: inst.name,
    scale: inst.scale,
    closedAt: "2026-11-30T10:00:00.000Z",
    minN: 3,
    ballots,
    source: "live",
    questions: inst.items.map((item) => {
      const d = [0, 0, 0, 0, 0];
      d[i] = ballots;
      return { id: item.id, text: item.text, responses: ballots, distribution: d };
    }),
    ...o,
  };
}

const setResult = (r: VoteRoundResult) =>
  ((window as unknown as { __result: VoteRoundResult }).__result = r);

/** Answer every statement of the passed phone's (or self) form at one label. */
function answerAll(label: string, scope: HTMLElement = document.body) {
  for (const group of within(scope).getAllByRole("radiogroup")) {
    fireEvent.click(within(group).getByRole("radio", { name: label }));
  }
}

const panelProps = () => h.panel as Record<string, unknown>;

/** The panel loads the (mocked) kit through next/dynamic: allow it a moment under load. */
const LOADED = { timeout: 5000 };
beforeAll(() => import("@/components/collab/vote-room/vote-round-panel"));

beforeEach(() => {
  h.auth = null;
  h.panel = null;
  h.undos = [];
});
afterEach(cleanup);

describe("AssessmentRunPanel: the ways", () => {
  it("offers the room, the phone round beside count entry, and the self check", async () => {
    const onSave = vi.fn(() => () => {});
    render(
      <AssessmentRunPanel
        tool="team-assessments"
        toolName="Team Assessments"
        instrument={SAMPLE}
        audience="team"
        ways={["room", "device", "self"]}
        onSave={onSave}
        selfLabel="Your own view"
      />
    );
    expect(await screen.findByTestId("vote-round-panel", {}, LOADED)).toBeInTheDocument();
    const p = panelProps();
    expect(p.tool).toBe("team-assessments");
    expect(p.kind).toBe("scale");
    expect((p.questionnaire as { id: string }).id).toBe("_sample:v2");
    expect(p.minN).toBe(3);
    expect(p.paperOnly).toBe(false);
    expect(p.askOnce).toBe(false);
    const also = screen.getByTestId("also-one-screen");
    expect(within(also).getByRole("button", { name: "Pass one phone round" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Your own view" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save my answers" })).toBeInTheDocument();
    expect(screen.queryByText(ASSESSMENT_SENSITIVE_HOST_NOTE)).toBeNull();
  });

  it("has no room way without a tool", () => {
    render(
      <AssessmentRunPanel
        toolName="Scrum Master Growth"
        instrument={SAMPLE}
        audience="team"
        ways={["device", "self"]}
        onSave={() => () => {}}
      />
    );
    expect(screen.queryByTestId("vote-round-panel")).toBeNull();
    expect(screen.queryByRole("button", { name: /Run a live round/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Pass one phone round" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save my answers" })).toBeInTheDocument();
  });

  it("makes a sensitive check paper-only, asked once, at the tool's floor, with the host note", async () => {
    const inst: AssessmentInstrument = { ...sampleCopy(), sensitive: true, minResponses: 5 };
    render(
      <AssessmentRunPanel
        tool="feedback-studio"
        toolName="Feedback Studio"
        instrument={inst}
        audience="others"
        title="Feedback for Sam"
        ways={["room", "device"]}
        onSave={() => () => {}}
      />
    );
    await screen.findByTestId("vote-round-panel", {}, LOADED);
    const p = panelProps();
    expect(p.paperOnly).toBe(true);
    expect(p.askOnce).toBe(true);
    expect(p.minN).toBe(5);
    expect((p.questionnaire as { title: string }).title).toBe("Feedback for Sam");
    expect(screen.getByText(ASSESSMENT_SENSITIVE_HOST_NOTE)).toBeInTheDocument();
  });
});

describe("AssessmentRunPanel: the room", () => {
  it("keeps the room's check while live, and the tool's picker is disabled", async () => {
    const saved: AssessmentRoundDraft[] = [];
    const live: unknown[] = [];
    const v3: AssessmentInstrument = { ...sampleCopy(), version: 3, name: "Sample check, take 3" };
    function Harness() {
      const [inst, setInst] = useState<AssessmentInstrument>(SAMPLE);
      const [isLive, setLive] = useState(false);
      return (
        <>
          <InstrumentPicker
            instruments={[SAMPLE]}
            value={inst.id}
            onPick={() => {}}
            disabledReason={isLive ? LIVE_PICKER_REASON : null}
          />
          <button type="button" onClick={() => setInst(v3)}>
            Switch check
          </button>
          <AssessmentRunPanel
            tool="team-assessments"
            toolName="Team Assessments"
            instrument={inst}
            audience="team"
            ways={["room"]}
            onSave={(d) => {
              saved.push(d);
              return () => {};
            }}
            onLiveChange={(room) => {
              live.push(room);
              setLive(room !== null);
            }}
          />
        </>
      );
    }
    render(<Harness />);
    await screen.findByTestId("vote-round-panel", {}, LOADED);
    const onLiveChange = panelProps().onLiveChange as (r: unknown) => void;
    act(() => onLiveChange({ minN: 3, unsaved: false }));
    expect(live).toEqual([{ minN: 3, unsaved: false }]);
    expect(screen.getByRole("button", { name: "Use Sample check" })).toBeDisabled();
    expect(screen.getByText(LIVE_PICKER_REASON)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Switch check" }));
    const q = panelProps().questionnaire as { id: string; title: string };
    expect(q.id).toBe("_sample:v2");
    expect(q.title).toBe("Sample check");

    // Results and the save use the room's check, not the one shown now.
    act(() => onLiveChange({ minN: 3, unsaved: true }));
    expect(live.at(-1)).toEqual({ minN: 3, unsaved: true });
    const save = panelProps().onSave as (r: VoteRoundResult) => unknown;
    expect(typeof save(resultOf(SAMPLE, 4, 3))).toBe("function");
    expect(saved[0]).toMatchObject({
      instrumentId: "_sample",
      version: 2,
      audience: "team",
      source: "room",
      responses: 4,
      minN: 3,
    });

    act(() => onLiveChange(null));
    expect(live.at(-1)).toBeNull();
    expect((panelProps().questionnaire as { id: string }).id).toBe("_sample:v3");
    expect(screen.getByRole("button", { name: "Use Sample check" })).toBeEnabled();
  });

  it("refuses totals for another check, or with every statement withheld, saying why", async () => {
    const onSave = vi.fn(() => () => {});
    render(
      <AssessmentRunPanel
        tool="team-assessments"
        toolName="Team Assessments"
        instrument={SAMPLE}
        audience="team"
        ways={["room"]}
        onSave={onSave}
      />
    );
    await screen.findByTestId("vote-round-panel", {}, LOADED);
    const save = panelProps().onSave as (r: VoteRoundResult) => unknown;
    let out: unknown;
    act(() => {
      out = save(resultOf(SAMPLE, 4, 3, { questionnaireId: "_sample:v1" }));
    });
    expect(out).toBe(false);
    expect(screen.getByRole("alert")).toHaveTextContent(OTHER_CHECK_PROBLEM);
    const withheld = resultOf(SAMPLE, 4, 3);
    withheld.questions = withheld.questions.map((x) => ({ ...x, distribution: null }));
    act(() => {
      out = save(withheld);
    });
    expect(out).toBe(false);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Every statement had fewer than 3 answers, so there is nothing to save."
    );
    expect(onSave).not.toHaveBeenCalled();
  });

  it("hands back the subject key the room opened with, whatever the tool shows by the save", async () => {
    const saved: AssessmentSaveMeta[] = [];
    function Harness() {
      const [key, setKey] = useState("ask_alice");
      return (
        <>
          <button type="button" onClick={() => setKey("ask_bob")}>
            Show Bob&apos;s ask
          </button>
          <AssessmentRunPanel
            tool="feedback-studio"
            toolName="Feedback Studio"
            instrument={SAMPLE}
            audience="others"
            subjectKey={key}
            ways={["room"]}
            onSave={(_d, meta) => {
              saved.push(meta);
              return () => {};
            }}
          />
        </>
      );
    }
    render(<Harness />);
    await screen.findByTestId("vote-round-panel", {}, LOADED);
    const onLiveChange = panelProps().onLiveChange as (r: unknown) => void;
    act(() => onLiveChange({ minN: 5, unsaved: false }));
    fireEvent.click(screen.getByRole("button", { name: "Show Bob's ask" }));
    const save = panelProps().onSave as (r: VoteRoundResult) => unknown;
    act(() => {
      save(resultOf(SAMPLE, 6, 3, { tool: "feedback-studio" }));
    });
    expect(saved).toEqual([{ subjectKey: "ask_alice" }]);
  });

  it("scores the revealed totals and reports the room's results once", async () => {
    const shown = vi.fn();
    render(
      <AssessmentRunPanel
        tool="team-assessments"
        toolName="Team Assessments"
        instrument={SAMPLE}
        audience="team"
        ways={["room"]}
        onSave={() => () => {}}
        onResultsShown={shown}
      />
    );
    await screen.findByTestId("vote-round-panel", {}, LOADED);
    setResult(resultOf(SAMPLE, 4, 3));
    fireEvent.click(screen.getByRole("button", { name: "Fake reveal" }));
    expect(await screen.findByTestId("assessment-results")).toBeInTheDocument();
    expect(screen.getByText("4 people answered; totals only, nothing per person.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Fake reveal" }));
    expect(shown).toHaveBeenCalledTimes(1);
    expect(shown).toHaveBeenCalledWith("room");
  });

  it("starts count entry again for another subject, but keeps an open room's", async () => {
    const saved: AssessmentSaveMeta[] = [];
    function Harness() {
      const [team, setTeam] = useState("team_payments");
      return (
        <>
          <button type="button" onClick={() => setTeam("team_search")}>
            Show Search
          </button>
          <AssessmentRunPanel
            tool="team-topologies"
            toolName="Team Types"
            instrument={SAMPLE}
            audience="team"
            title={team === "team_payments" ? "Payments load check" : "Search load check"}
            subjectKey={team}
            ways={["room"]}
            onSave={(_d, meta) => {
              saved.push(meta);
              return () => {};
            }}
          />
        </>
      );
    }
    const { unmount } = render(<Harness />);
    await screen.findByTestId("vote-round-panel", {}, LOADED);
    // Totals counted for Payments, revealed on one screen (no room opened).
    setResult(resultOf(SAMPLE, 4, 3, { tool: "team-topologies" }));
    fireEvent.click(screen.getByRole("button", { name: "Fake reveal" }));
    expect(await screen.findByTestId("assessment-results")).toBeInTheDocument();
    // Another team shown: the count entry starts again, empty, so Payments'
    // totals can't be saved as Search's.
    fireEvent.click(screen.getByRole("button", { name: "Show Search" }));
    await waitFor(() => expect(screen.queryByTestId("assessment-results")).toBeNull());
    expect((panelProps().questionnaire as { title: string }).title).toBe("Search load check");
    unmount();

    // With a room open, the room keeps its subject, its results and its key.
    render(<Harness />);
    await screen.findByTestId("vote-round-panel", {}, LOADED);
    act(() => (panelProps().onLiveChange as (r: unknown) => void)({ minN: 3, unsaved: false }));
    fireEvent.click(screen.getByRole("button", { name: "Fake reveal" }));
    expect(await screen.findByTestId("assessment-results")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show Search" }));
    expect(screen.getByTestId("assessment-results")).toBeInTheDocument();
    act(() => {
      (panelProps().onSave as (r: VoteRoundResult) => unknown)(
        resultOf(SAMPLE, 4, 3, { tool: "team-topologies" })
      );
    });
    expect(saved).toEqual([{ subjectKey: "team_payments" }]);
  });
});

describe("AssessmentRunPanel: pass one phone round", () => {
  function renderDevice(inst: AssessmentInstrument = SAMPLE, onSave = vi.fn(() => () => {})) {
    const shown = vi.fn();
    render(
      <AssessmentRunPanel
        toolName="Team Assessments"
        instrument={inst}
        audience="team"
        ways={["device"]}
        onSave={onSave}
        onResultsShown={shown}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Pass one phone round" }));
    return { onSave, shown, round: screen.getByTestId("pass-device-round") };
  }
  const done = () => fireEvent.click(screen.getByRole("button", { name: "Done, hide my answers" }));

  it("folds each sheet, clears it, shows no totals before minN and moves focus to the status line", async () => {
    const { round } = renderDevice();
    expect(within(round).getByText(passDeviceNote(3))).toBeInTheDocument();
    const showResults = screen.getByRole("button", { name: "Show results" });
    expect(showResults).toBeDisabled();
    expect(showResults).toHaveAccessibleDescription("3 more before results can show.");

    answerAll("Mostly", round);
    done();
    const status = await screen.findByText("1 person has answered. Hand it on.");
    await waitFor(() => expect(status).toHaveFocus());
    // A fresh form for the next person: nothing picked.
    for (const r of within(round).getAllByRole("radio")) {
      expect(r).toHaveAttribute("aria-checked", "false");
    }
    expect(screen.queryByTestId("assessment-results")).toBeNull();

    answerAll("Mostly", round);
    done();
    expect(await screen.findByText("2 people have answered. Hand it on.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show results" })).toBeDisabled();
    expect(screen.queryByTestId("assessment-results")).toBeNull();
  });

  it("shows results at minN, takes no sheet after, saves the totals and reports once", async () => {
    const { onSave, shown, round } = renderDevice();
    for (const label of ["Mostly", "Mostly", "Completely"]) {
      answerAll(label, round);
      done();
      await screen.findByText(/answered\. Hand it on\./);
    }
    fireEvent.click(screen.getByRole("button", { name: "Show results" }));
    expect(await screen.findByTestId("assessment-results")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Done, hide my answers" })).toBeNull();
    expect(screen.queryAllByRole("radiogroup")).toHaveLength(0);
    expect(shown).toHaveBeenCalledTimes(1);
    expect(shown).toHaveBeenCalledWith("device");

    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    expect(onSave).toHaveBeenCalledTimes(1);
    const [draft] = onSave.mock.calls[0] as unknown as [AssessmentRoundDraft];
    expect(draft).toMatchObject({
      instrumentId: "_sample",
      version: 2,
      audience: "team",
      source: "device",
      responses: 3,
      minN: 3,
    });
    expect(draft.counts["focus-goal"]).toEqual([0, 0, 0, 2, 1]);
    expect(screen.getByRole("button", { name: "Round saved" })).toBeDisabled();
    // Pressed from the keyboard, it would take focus with it as it greys out.
    await waitFor(() => expect(screen.getByRole("button", { name: "Start over" })).toHaveFocus());
    expect(h.undos.at(-1)).toMatchObject({
      label: "Saved the round",
      id: "assessment-device-saved",
    });
    act(() => h.undos.at(-1)?.revert());
    expect(screen.getByRole("button", { name: "Save round" })).toBeEnabled();
    // Not sensitive: Start over, asking first.
    fireEvent.click(screen.getByRole("button", { name: "Start over" }));
    expect(await screen.findByRole("dialog", { name: "Start over?" })).toBeInTheDocument();
  });

  it("offers no Start over once a sensitive check's results have shown", async () => {
    const inst: AssessmentInstrument = { ...sampleCopy(), sensitive: true, minResponses: 5 };
    const { round } = renderDevice(inst);
    expect(screen.getByText(ASSESSMENT_SENSITIVE_HOST_NOTE)).toBeInTheDocument();
    for (let n = 0; n < 5; n++) {
      answerAll("Somewhat", round);
      done();
      await screen.findByText(/answered\. Hand it on\./);
    }
    // Before the results, Start over is there.
    expect(screen.getByRole("button", { name: "Start over" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show results" }));
    await screen.findByTestId("assessment-results");
    expect(screen.queryByRole("button", { name: "Start over" })).toBeNull();
    expect(
      screen.getByText("This check is asked only once, so it can't start over.")
    ).toBeVisible();
  });

  it("starts over only after asking, with focus back on the status line", async () => {
    const { round } = renderDevice();
    answerAll("Mostly", round);
    done();
    await screen.findByText("1 person has answered. Hand it on.");
    fireEvent.click(screen.getByRole("button", { name: "Start over" }));
    const dialog = await screen.findByRole("dialog", { name: "Start over?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Start over" }));
    const status = await screen.findByText(
      "Nobody has answered yet. Hand the phone to the first person."
    );
    await waitFor(() => expect(status).toHaveFocus());
    expect(screen.getByRole("button", { name: "Show results" })).toBeDisabled();
  });

  it("asks before closing a phone round that holds answers", async () => {
    const { round } = renderDevice();
    answerAll("Mostly", round);
    done();
    await screen.findByText("1 person has answered. Hand it on.");
    fireEvent.click(screen.getByRole("button", { name: "Hide the phone round" }));
    const dialog = await screen.findByRole("dialog", { name: "Close the phone round?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Close the round" }));
    await waitFor(() => expect(screen.queryByTestId("pass-device-round")).toBeNull());
  });

  it("keeps its check from the first answer on, whatever the tool shows next", async () => {
    const saved: AssessmentRoundDraft[] = [];
    const v3: AssessmentInstrument = { ...sampleCopy(), version: 3, name: "Sample check, take 3" };
    function Harness() {
      const [inst, setInst] = useState<AssessmentInstrument>(SAMPLE);
      return (
        <>
          <button type="button" onClick={() => setInst(v3)}>
            Switch check
          </button>
          <AssessmentRunPanel
            toolName="Team Assessments"
            instrument={inst}
            audience="team"
            ways={["device"]}
            onSave={(d) => {
              saved.push(d);
              return () => {};
            }}
          />
        </>
      );
    }
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Pass one phone round" }));
    const round = screen.getByTestId("pass-device-round");
    answerAll("Mostly", round);
    done();
    await screen.findByText("1 person has answered. Hand it on.");
    fireEvent.click(screen.getByRole("button", { name: "Switch check" }));
    expect(
      screen.getByText(
        "This phone round asks Sample check. Start over to switch to the check shown now."
      )
    ).toBeInTheDocument();
    for (let n = 0; n < 2; n++) {
      answerAll("Mostly", round);
      done();
      await screen.findByText(`${n + 2} people have answered. Hand it on.`);
    }
    fireEvent.click(screen.getByRole("button", { name: "Show results" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save round" }));
    expect(saved[0]).toMatchObject({ instrumentId: "_sample", version: 2, responses: 3 });
  });

  /** Answer `n` sheets on the open phone round, each at "Mostly". */
  async function answerSheets(round: HTMLElement, n: number) {
    for (let i = 0; i < n; i++) {
      answerAll("Mostly", round);
      done();
      await screen.findByText(
        `${i + 1} ${i === 0 ? "person has" : "people have"} answered. Hand it on.`
      );
    }
  }

  it("tells the tool when the round starts, whether it is saved, and when it ends", async () => {
    const changes: unknown[] = [];
    render(
      <AssessmentRunPanel
        toolName="Team Assessments"
        instrument={SAMPLE}
        audience="team"
        ways={["device"]}
        onSave={() => () => {}}
        onDeviceChange={(d) => changes.push(d)}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Pass one phone round" }));
    const round = screen.getByTestId("pass-device-round");
    expect(changes).toEqual([]);
    await answerSheets(round, 3);
    expect(changes).toEqual([{ unsaved: true }]);

    fireEvent.click(screen.getByRole("button", { name: "Show results" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save round" }));
    await waitFor(() => expect(changes.at(-1)).toEqual({ unsaved: false }));
    act(() => h.undos.at(-1)?.revert());
    await waitFor(() => expect(changes.at(-1)).toEqual({ unsaved: true }));

    fireEvent.click(screen.getByRole("button", { name: "Start over" }));
    const dialog = await screen.findByRole("dialog", { name: "Start over?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Start over" }));
    await waitFor(() => expect(changes.at(-1)).toBeNull());
    expect(changes).toEqual([{ unsaved: true }, { unsaved: false }, { unsaved: true }, null]);

    // Closing a round that holds answers ends it for the tool too.
    await answerSheets(round, 1);
    fireEvent.click(screen.getByRole("button", { name: "Hide the phone round" }));
    const close = await screen.findByRole("dialog", { name: "Close the phone round?" });
    fireEvent.click(within(close).getByRole("button", { name: "Close the round" }));
    await waitFor(() => expect(screen.queryByTestId("pass-device-round")).toBeNull());
    expect(changes.slice(4)).toEqual([{ unsaved: true }, null]);
  });

  /** A tool showing one ask at a time (Feedback Studio's colleague asks), with or without keys. */
  function AskHarness({
    keyed,
    saved,
  }: {
    keyed: boolean;
    saved: { meta: AssessmentSaveMeta; shownKey: string }[];
  }) {
    const alice = { key: "ask_alice", title: "Feedback for Alice" };
    const [ask, setAsk] = useState(alice);
    return (
      <>
        <button type="button" onClick={() => setAsk({ key: "ask_bob", title: "Feedback for Bob" })}>
          Show Bob&apos;s ask
        </button>
        <button type="button" onClick={() => setAsk({ ...ask, title: "Feedback for Alicia" })}>
          Rename the person
        </button>
        <button type="button" onClick={() => setAsk(alice)}>
          Show Alice&apos;s ask
        </button>
        <AssessmentRunPanel
          toolName="Feedback Studio"
          instrument={SAMPLE}
          audience="others"
          title={ask.title}
          {...(keyed ? { subjectKey: ask.key } : {})}
          ways={["device"]}
          onSave={(_d, meta) => {
            saved.push({ meta, shownKey: ask.key });
            return () => {};
          }}
        />
      </>
    );
  }

  const OTHER_ASK =
    "This phone round asks Feedback for Alice. Show that again to save it, or start over for the one shown now.";

  it("is never saved under another subject: it warns, and hands back the key it started with", async () => {
    const saved: { meta: AssessmentSaveMeta; shownKey: string }[] = [];
    render(<AskHarness keyed saved={saved} />);
    fireEvent.click(screen.getByRole("button", { name: "Pass one phone round" }));
    await answerSheets(screen.getByTestId("pass-device-round"), 3);

    fireEvent.click(screen.getByRole("button", { name: "Show Bob's ask" }));
    expect(screen.getByText(OTHER_ASK)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show results" }));
    const save = await screen.findByRole("button", { name: "Save round" });
    expect(save).toBeDisabled();
    expect(save).toHaveAccessibleDescription(OTHER_ASK);
    fireEvent.click(save);
    expect(saved).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: "Show Alice's ask" }));
    expect(screen.queryByText(OTHER_ASK)).toBeNull();
    expect(save).toBeEnabled();
    fireEvent.click(save);
    expect(saved).toEqual([{ meta: { subjectKey: "ask_alice" }, shownKey: "ask_alice" }]);
  });

  it("with a key, a renamed title is the same subject; without one, the title says who", async () => {
    const saved: { meta: AssessmentSaveMeta; shownKey: string }[] = [];
    render(<AskHarness keyed saved={saved} />);
    fireEvent.click(screen.getByRole("button", { name: "Pass one phone round" }));
    await answerSheets(screen.getByTestId("pass-device-round"), 3);
    fireEvent.click(screen.getByRole("button", { name: "Rename the person" }));
    expect(screen.getByText("This phone round asks Feedback for Alice.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show results" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save round" }));
    expect(saved).toEqual([{ meta: { subjectKey: "ask_alice" }, shownKey: "ask_alice" }]);
    cleanup();

    const untitled: { meta: AssessmentSaveMeta; shownKey: string }[] = [];
    render(<AskHarness keyed={false} saved={untitled} />);
    fireEvent.click(screen.getByRole("button", { name: "Pass one phone round" }));
    await answerSheets(screen.getByTestId("pass-device-round"), 3);
    fireEvent.click(screen.getByRole("button", { name: "Show Bob's ask" }));
    expect(screen.getByText(OTHER_ASK)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show results" }));
    const save = await screen.findByRole("button", { name: "Save round" });
    expect(save).toBeDisabled();
    fireEvent.click(save);
    expect(untitled).toEqual([]);
  });
});

describe("AssessmentRunPanel: the self check", () => {
  function renderSelf(onSave = vi.fn(() => () => {})) {
    render(
      <AssessmentRunPanel
        toolName="Scrum Master Growth"
        instrument={{ ...sampleCopy(), respondent: "self", minResponses: 1 }}
        audience="self"
        ways={["self"]}
        onSave={onSave}
      />
    );
    return onSave;
  }

  it("saves a round of one with the statements answered, offering Undo", async () => {
    const onSave = renderSelf();
    answerAll("Mostly");
    // The optional statement is left blank.
    fireEvent.click(screen.getByRole("button", { name: /Clear 6\./ }));
    fireEvent.click(screen.getByRole("button", { name: "Save my answers" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const [draft] = onSave.mock.calls[0] as unknown as [AssessmentRoundDraft];
    expect(draft).toMatchObject({
      audience: "self",
      source: "self",
      responses: 1,
      minN: 1,
      version: 2,
    });
    expect(Object.keys(draft.counts).sort()).toEqual([
      "focus-goal",
      "focus-split",
      "help-ask",
      "help-offer",
      "pace-steady",
    ]);
    expect(draft.counts["help-ask"]).toEqual([0, 0, 0, 1, 0]);
    expect(h.undos.at(-1)).toMatchObject({
      label: "Saved your answers",
      id: "assessment-self-saved",
    });
    // Two saves are two rounds: the newer toast's Undo never takes back the older save.
    expect(h.undos.at(-1)).toMatchObject({ chain: false });
    // The form starts blank again.
    await waitFor(() =>
      expect(screen.getAllByRole("radio", { name: "Mostly" })[0]).toHaveAttribute(
        "aria-checked",
        "false"
      )
    );
  });

  it("chains a second save's Undo only for a tool that asks for it", async () => {
    render(
      <AssessmentRunPanel
        toolName="Feedback Studio"
        instrument={{ ...sampleCopy(), respondent: "self", minResponses: 1 }}
        audience="self"
        ways={["self"]}
        onSave={() => () => {}}
        selfChainUndo
      />
    );
    answerAll("Mostly");
    fireEvent.click(screen.getByRole("button", { name: "Save my answers" }));
    await waitFor(() => expect(h.undos).toHaveLength(1));
    expect(h.undos[0]).toMatchObject({ id: "assessment-self-saved", chain: true });
  });

  it("hands back the tool's subject key with the round", async () => {
    const onSave = vi.fn<(draft: AssessmentRoundDraft, meta: AssessmentSaveMeta) => () => void>(
      () => () => {}
    );
    render(
      <AssessmentRunPanel
        toolName="Feedback Studio"
        instrument={{ ...sampleCopy(), respondent: "self", minResponses: 1 }}
        audience="self"
        subjectKey="pair_1"
        ways={["self"]}
        onSave={onSave}
      />
    );
    answerAll("Mostly");
    fireEvent.click(screen.getByRole("button", { name: "Save my answers" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][1]).toEqual({ subjectKey: "pair_1" });
  });

  it("keeps the answers when the tool refuses the save, with no Undo, beside the tool's reason", async () => {
    const REASON = "This round is too big to save. Nothing was saved.";
    const onSave = vi.fn(() => false as const);
    function Harness() {
      const [reason, setReason] = useState<string | null>(null);
      return (
        <>
          {reason && <p role="alert">{reason}</p>}
          <AssessmentRunPanel
            toolName="Scrum Master Growth"
            instrument={{ ...sampleCopy(), respondent: "self", minResponses: 1 }}
            audience="self"
            ways={["self"]}
            onSave={() => {
              setReason(REASON);
              return onSave();
            }}
          />
        </>
      );
    }
    render(<Harness />);
    answerAll("Mostly");
    fireEvent.click(screen.getByRole("button", { name: "Save my answers" }));
    expect(await screen.findByText(REASON)).toBeInTheDocument();
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(h.undos).toEqual([]);
    // The answers stay picked, to change or save again.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save my answers" })).toBeEnabled()
    );
    for (const group of screen.getAllByRole("radiogroup")) {
      expect(within(group).getByRole("radio", { name: "Mostly" })).toHaveAttribute(
        "aria-checked",
        "true"
      );
    }
    // Only the tool's reason: the form adds no "Couldn't send" of its own.
    expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual([REASON]);
    expect(screen.queryByText(/Couldn't send/)).toBeNull();
  });

  it("says a visitor's answers stay in this browser", () => {
    renderSelf();
    expect(screen.getByText(SELF_CHECK_SAVED_VISITOR)).toBeInTheDocument();
    expect(screen.queryByText(SELF_CHECK_SAVED_OWNER)).toBeNull();
  });

  it("says the owner's answers sync to their account", () => {
    h.auth = { status: "authenticated", user: { id: "owner" } };
    renderSelf();
    expect(screen.getByText(SELF_CHECK_SAVED_OWNER)).toBeInTheDocument();
    expect(screen.queryByText(SELF_CHECK_SAVED_VISITOR)).toBeNull();
  });

  it("says nothing about saving before auth settles", () => {
    h.auth = { status: "loading", user: null };
    renderSelf();
    expect(screen.queryByText(SELF_CHECK_SAVED_OWNER)).toBeNull();
    expect(screen.queryByText(SELF_CHECK_SAVED_VISITOR)).toBeNull();
  });
});

// Every scale label the sample uses is a radio's name.
it("answers on the sample's own scale", () => {
  expect(SAMPLE.scale.points.map((p) => p.label)).toEqual(LABELS);
});
