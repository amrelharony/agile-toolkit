import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/**
 * On-call roster: Add shift did nothing, and said nothing, with no name, a
 * missing day or an end date before the start. A start picked ahead was
 * enough, as the end stayed on today. The form now says what is missing, on
 * its field, and a later start takes the end date along.
 */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import { OncallRosterClient } from "@/app/(tools)/oncall-roster/oncall-roster-client";

const box = (label: RegExp) => screen.getByLabelText(label) as HTMLInputElement;
const PERSON = /^Person/;
const START = /^Start date/;
const END = /^End date/;
const fill = (label: RegExp, value: string) => fireEvent.change(box(label), { target: { value } });
const add = () => fireEvent.click(screen.getByRole("button", { name: "Add shift" }));
const shifts = () => useWorkspaceStore.getState().oncallRosters?.[0]?.shifts ?? [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 19, 12));
  useWorkspaceStore.setState({ oncallRosters: [] });
  render(<OncallRosterClient />);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("On-call roster: Add shift", () => {
  it("says who is missing on the field, goes to it, and keeps the rest", () => {
    fill(/^Description/, "Black Friday");
    add();
    expect(screen.getByText("Say who is on call.")).toBeInTheDocument();
    expect(box(PERSON)).toHaveAttribute("aria-invalid", "true");
    expect(box(PERSON)).toHaveFocus();
    expect(box(/^Description/)).toHaveValue("Black Friday");
    expect(shifts()).toEqual([]);

    fill(PERSON, "Mona");
    expect(screen.queryByText("Say who is on call.")).toBeNull();
    add();
    expect(shifts()).toMatchObject([{ person: "Mona", description: "Black Friday" }]);
    expect(box(PERSON)).toHaveValue("");
  });

  it("says when a day is missing or the end date is before the start", () => {
    fill(PERSON, "Mona");
    fill(END, "2026-10-12");
    add();
    expect(screen.getByText("The end date is before the start date.")).toBeInTheDocument();
    expect(box(END)).toHaveFocus();
    fill(END, "");
    expect(screen.getByText("Pick the last day.")).toBeInTheDocument();
    fill(START, "");
    expect(screen.getByText("Pick the first day.")).toBeInTheDocument();
    add();
    expect(shifts()).toEqual([]);
  });

  it("moves the end date along with a later start, and keeps one picked after it", () => {
    fill(PERSON, "Mona");
    fill(START, "2026-11-02");
    expect(box(END)).toHaveValue("2026-11-02");
    fill(END, "2026-11-08");
    fill(START, "2026-11-04");
    expect(box(END)).toHaveValue("2026-11-08");
    // A date typed one number at a time passes through a later one.
    fill(START, "2026-11-30");
    fill(START, "2026-11-03");
    expect(box(END)).toHaveValue("2026-11-08");
    add();
    expect(shifts()).toMatchObject([
      { person: "Mona", startDate: "2026-11-03", endDate: "2026-11-08" },
    ]);
    // The next shift starts on today again, both days.
    expect([box(START).value, box(END).value]).toEqual(["2026-10-19", "2026-10-19"]);
    fill(START, "2026-10-21");
    expect(box(END)).toHaveValue("2026-10-21");
  });
});
