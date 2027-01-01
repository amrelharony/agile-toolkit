/**
 * AssessmentRunPanel on the real vote kit, with live rounds off: the count
 * entry and "Pass one phone round" sit side by side, typed-in totals show
 * the check's own results and save as a round of totals.
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import type { AssessmentRoundDraft } from "@/lib/assessments/rounds";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { SAMPLE, sampleCopy } from "./fixtures";

const toastMock = vi.hoisted(() =>
  Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() })
);
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
vi.mock("@/lib/realtime/supabase-client", () => ({
  isRealtimeAvailable: () => false,
  getSupabaseClient: () => null,
}));
vi.mock("@/lib/sonification/emit", () => ({ emit: () => {}, emitRtEvent: () => {} }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastMock }));

import { AssessmentRunPanel } from "@/components/assessments/run-panel";

// The panel loads the vote kit on demand (next/dynamic): warm it so the first wait is short.
beforeAll(() => import("@/components/collab/vote-room/vote-round-panel"));
beforeEach(() => vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", ""));

/** The kit arrives through next/dynamic, so allow it a moment under load. */
const LOADED = { timeout: 5000 };
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

function renderKit(inst: AssessmentInstrument, onSave = vi.fn(() => () => {})) {
  const shown = vi.fn();
  render(
    <LiveAnnouncerProvider>
      <AssessmentRunPanel
        tool="team-assessments"
        toolName="Team Assessments"
        instrument={inst}
        audience="team"
        ways={["room", "device"]}
        onSave={onSave}
        onResultsShown={shown}
      />
    </LiveAnnouncerProvider>
  );
  return { onSave, shown };
}

describe("AssessmentRunPanel on the vote kit", () => {
  it("offers count entry and the phone round, and saves typed totals with the check's results", async () => {
    const { onSave, shown } = renderKit(SAMPLE);
    expect(
      await screen.findByText(/Live rounds are off on this site/, {}, LOADED)
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pass one phone round" })).toBeInTheDocument();
    for (const q of SAMPLE.items) {
      const group = screen.getByRole("group", { name: new RegExp(q.text.replace(/\./g, "\\.")) });
      fireEvent.change(within(group).getByLabelText("Mostly"), { target: { value: "4" } });
    }
    fireEvent.click(screen.getByRole("button", { name: "Show totals" }));
    expect(await screen.findByTestId("assessment-results")).toBeInTheDocument();
    expect(
      screen.getByText("At least 4 people answered; totals only, nothing per person.")
    ).toBeVisible();
    expect(shown).toHaveBeenCalledTimes(1);
    expect(shown).toHaveBeenCalledWith("room");
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    expect(onSave).toHaveBeenCalledTimes(1);
    const [draft] = onSave.mock.calls[0] as unknown as [AssessmentRoundDraft];
    expect(draft).toMatchObject({
      instrumentId: "_sample",
      version: 2,
      audience: "team",
      source: "count",
      responses: 4,
      minN: 3,
    });
    expect(draft.counts["help-ask"]).toEqual([0, 0, 0, 4, 0]);
  });

  it("asks for paper slips on a sensitive check", async () => {
    renderKit({ ...sampleCopy(), sensitive: true, minResponses: 5 });
    expect(
      await screen.findByText(
        "Live rounds are off on this site, so collect paper slips, count them and enter the totals here.",
        {},
        LOADED
      )
    ).toBeInTheDocument();
    expect(screen.getByText(/Results show from 5 answers/)).toBeInTheDocument();
  });
});
