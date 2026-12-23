import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { BugReport } from "@/lib/stores/workspace-types";

vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return { ...actual, serverListEntities: vi.fn(async () => []), serverUpsertEntity: vi.fn() };
});

import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { placedWhy } from "@/lib/bug-triage/model";
import { BugDetail } from "@/app/(tools)/bug-triage/bug-detail";
import { TooltipProvider } from "@/components/ui/tooltip";
import "@/lib/actions/tools/bug-triage";

/**
 * Bug Triage (audit V3 T135): a placed bug says why it sits in its cell,
 * the rule that puts it there or, when it was placed elsewhere (by hand, by
 * Ask Amr or the agent), where the rules suggest, in its panel and in the
 * agent's list.
 */

const bug = (over: Partial<BugReport> = {}): BugReport => ({
  id: "bug_a",
  title: "Currency label",
  status: "triaged",
  severity: "critical",
  priority: "now",
  checks: { dataLoss: true },
  createdAt: "2026-12-15T09:00:00.000Z",
  updatedAt: "2026-12-15T09:05:00.000Z",
  triagedAt: "2026-12-15T09:05:00.000Z",
  ...over,
});
const noop = () => {};
const actions = {
  send: noop,
  close: noop,
  reopen: noop,
  remove: noop,
  place: noop,
  edit: noop,
  open: noop,
};

beforeEach(() => {
  useWorkspaceStore.setState({ bugReports: [], stories: [], interruptItems: [], sprints: [] });
});

describe("Bug Triage: why a placed bug is where it is", () => {
  it("names the rule, or where the rules suggest when it was placed elsewhere", () => {
    expect(placedWhy(bug())).toBe("It loses, damages or leaks data.");
    expect(placedWhy(bug({ checks: undefined, severity: "minor", priority: "later" }))).toBe(
      "Nothing in it says it is worse than minor."
    );
    expect(placedWhy(bug({ checks: undefined }))).toBe(
      "The quick checks and its words suggest Minor × Later; it was placed here instead."
    );
    expect(placedWhy(bug({ status: "new", severity: undefined, priority: undefined }))).toBeNull();
  });

  it("shows it in the bug's panel", () => {
    render(
      <TooltipProvider>
        <BugDetail
          bug={bug()}
          bugs={[bug()]}
          slices={{ stories: [], interrupts: [] }}
          today="2026-12-15"
          sprintRunning={false}
          actions={actions}
          onDismiss={noop}
        />
      </TooltipProvider>
    );
    expect(screen.getByText("Why here: It loses, damages or leaks data.")).toBeInTheDocument();
  });

  it("returns it in the agent's list", async () => {
    useWorkspaceStore.setState({
      bugReports: [
        bug(),
        bug({
          id: "bug_b",
          status: "new",
          severity: undefined,
          priority: undefined,
          checks: undefined,
        }),
      ],
    });
    const out = (await registry
      .get("tool.bug_triage.list_state")!
      .handler({}, { userId: "u", source: "agent", squadProfileIds: [] })) as {
      bugs: { id: string; why: string | null }[];
    };
    expect(Object.fromEntries(out.bugs.map((b) => [b.id, b.why]))).toEqual({
      bug_a: "It loses, damages or leaks data.",
      bug_b: null,
    });
  });
});
