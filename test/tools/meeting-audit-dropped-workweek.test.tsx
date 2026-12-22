import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { MeetingAudit } from "@/lib/stores/workspace-types";
import { costWorking, meetingAuditSteps } from "@/lib/meeting-audit/model";

/**
 * Meeting Audit (audit V3 T132): a meeting dropped before anyone rated it
 * is not asked to be rated, and the cost shows its working, the five days
 * of a daily meeting included, on the form and on the card.
 */

vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() }),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/meeting-audit",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
vi.mock("@/lib/celebrate/cheer", () => ({ cheer: () => {} }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ title, children }: { title: string; children: ReactNode }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));

import { MeetingAuditClient } from "@/app/(tools)/meeting-audit/meeting-audit-client";

const AT = "2026-11-12T09:00:00.000Z";
const NOW = new Date("2026-11-12T10:00:00.000Z");
const audit = (over: Partial<MeetingAudit> = {}): MeetingAudit => ({
  id: "m1",
  meeting: "Weekly sync",
  cadence: "weekly",
  minutes: 60,
  attendees: 6,
  purpose: "Share progress.",
  ratings: {},
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

const renderPage = () =>
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <MeetingAuditClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );

beforeEach(() => {
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  useWorkspaceStore.setState({ meetingAudits: [], retroBoards: [] });
});

describe("Meeting Audit: a dropped meeting and the working week", () => {
  it("doesn't ask to rate a meeting already marked to drop", () => {
    const steps = meetingAuditSteps([audit({ verdict: "drop" })], NOW);
    expect(steps.map((s) => s.id)).toEqual(["meeting-audit-retro"]);
    // One not dropped still gets the step, by its own name.
    const both = meetingAuditSteps(
      [audit({ verdict: "drop" }), audit({ id: "m2", meeting: "Demo prep" })],
      NOW
    );
    expect(both[0]).toMatchObject({
      id: "meeting-audit-rate",
      label: "Rate “Demo prep” with the team",
    });
  });

  it("writes the cost's working, five days for a daily meeting", () => {
    expect(costWorking({ cadence: "daily", minutes: 15, attendees: 8 })).toBe(
      "8 people × 15 min × 5 days a week"
    );
    expect(costWorking({ cadence: "weekly", minutes: 60, attendees: 1 })).toBe(
      "1 person × 60 min × 1 a week"
    );
    expect(costWorking({ cadence: "fortnightly", minutes: 120, attendees: 7 })).toBe(
      "7 people × 120 min × 1 every two weeks"
    );
    expect(costWorking({ cadence: "monthly", minutes: 60, attendees: 13 })).toBe(
      "13 people × 60 min × 12 a year ÷ 52 weeks"
    );
    expect(costWorking({ cadence: "quarterly", minutes: 240, attendees: 13 })).toBe(
      "13 people × 240 min × 4 a year ÷ 52 weeks"
    );
  });

  it("shows the working on the card and under the form's cost", async () => {
    useWorkspaceStore.setState({
      meetingAudits: [
        audit({ meeting: "Daily Scrum", cadence: "daily", minutes: 15, attendees: 8 }),
      ],
    });
    renderPage();
    const card = await screen.findByText(
      (_, el) =>
        el?.tagName === "P" &&
        el.textContent === "Daily · 8 people × 15 min × 5 days a week · 10 person-hours a week"
    );
    expect(card).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Add meeting" }));
    const form = screen.getByRole("textbox", { name: /^Meeting/ }).closest("form")!;
    fireEvent.click(within(form).getByRole("radio", { name: "Daily" }));
    fireEvent.change(within(form).getByRole("spinbutton", { name: /^Minutes each time/ }), {
      target: { value: "20" },
    });
    fireEvent.change(within(form).getByRole("spinbutton", { name: /^People attending/ }), {
      target: { value: "9" },
    });
    expect(within(form).getByText("≈ 15 person-hours a week")).toBeInTheDocument();
    expect(within(form).getByText("9 people × 20 min × 5 days a week")).toBeInTheDocument();
  });
});
