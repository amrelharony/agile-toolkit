import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * On-call roster: the page's Log page and the agent's log_page credit a page
 * by one rule (lib/oncall/shifts). On a hand-over day both credit the newest
 * shift, and neither can credit a shift that isn't on call.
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
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import "@/lib/actions/tools/oncall-roster";

const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
const pages = () => (useWorkspaceStore.getState().oncallRosters ?? [])[0]?.pages ?? [];

beforeEach(() => {
  // Local noon on the hand-over day: Ana's last day, Ben's first.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 4, 7, 12));
  useWorkspaceStore.setState({
    oncallRosters: [
      {
        id: "oncallRoster:current",
        shifts: [
          { id: "ana", person: "Ana", startDate: "2026-05-01", endDate: "2026-05-07" },
          { id: "ben", person: "Ben", startDate: "2026-05-07", endDate: "2026-05-14" },
          { id: "cy", person: "Cy", startDate: "2026-06-01", endDate: "2026-06-07" },
        ],
        pages: [],
      },
    ],
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("On-call: page and agent credit a page by one rule", () => {
  it("both credit the newest shift on call now", async () => {
    render(<OncallRosterClient />);
    fireEvent.click(screen.getByRole("button", { name: /Log page/ }));

    const action = registry.get("tool.oncall_roster.log_page")!;
    const r = (await action.handler(action.paramsSchema.parse({ severity: "sev2" }), ctx)) as {
      shiftId: string;
    };
    expect(r.shiftId).toBe("ben");
    expect(pages().map((p) => p.shiftId)).toEqual(["ben", "ben"]);
  });

  it("the agent can't credit a shift the page couldn't, one not on call", async () => {
    const action = registry.get("tool.oncall_roster.log_page")!;
    const r = (await action.handler(
      action.paramsSchema.parse({ shiftId: "cy", severity: "sev2" }),
      ctx
    )) as { logged: boolean; reason: string };
    expect(r).toMatchObject({ logged: false, reason: "not_on_call" });
    expect(pages()).toEqual([]);
  });
});
