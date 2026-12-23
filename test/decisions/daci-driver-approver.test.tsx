import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Decision } from "@/lib/stores/workspace-types";

/**
 * Audit V3 T111: DACI let one person be both Driver and Approver with no
 * hint. Now a proposed DACI record with the same person in both roles
 * carries advice (not a thing to fix, nothing blocked), from one rule the
 * card and the agents' list_state both read.
 */

vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn() }),
}));

import { decisionAdvice, decisionIssues } from "@/lib/decisions/model";
import { DecisionCard } from "@/app/(tools)/decision-log/decision-card";
import { registry } from "@/lib/actions/registry";
import "@/lib/actions/tools/daci";
import "@/lib/actions/tools/decision-log";

const TODAY = "2026-12-15";
const MESSAGE =
  "Kim Lee is both the Driver and the Approver, so nobody else checks the proposal before it's approved. That's fine for a small call; for a bigger one, name another Approver.";

const daci = (over: Partial<Decision> = {}): Decision => ({
  id: "d1",
  number: 4,
  template: "daci",
  title: "Pick a feature-flag vendor",
  decision: "",
  status: "proposed",
  date: TODAY,
  decider: "Kim Lee",
  roles: { driver: ["kim lee"] },
  ...over,
});
const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };

beforeEach(() => {
  useWorkspaceStore.setState({ decisions: [], daciDecisions: [], rapidDecisions: [] });
});

describe("DACI: the Driver is also the Approver (T111)", () => {
  it("is advice, not an issue, while the record is proposed", () => {
    expect(decisionAdvice(daci())).toEqual([{ kind: "driver_is_approver", message: MESSAGE }]);
    expect(decisionIssues(daci(), TODAY)).toEqual([]);
    expect(decisionAdvice(daci({ decider: "Sam" }))).toEqual([]);
    expect(decisionAdvice(daci({ roles: {} }))).toEqual([]);
    expect(decisionAdvice(daci({ status: "accepted", decision: "LaunchDarkly" }))).toEqual([]);
    expect(decisionAdvice(daci({ template: "rapid" }))).toEqual([]);
  });

  it("shows under People on the card, without a thing to fix", () => {
    const d = daci();
    render(
      <TooltipProvider>
        <DecisionCard
          decision={d}
          all={[d]}
          today={TODAY}
          roster={[]}
          expanded
          onToggle={() => {}}
          onJump={() => {}}
          onChange={() => {}}
          onDelete={() => {}}
        />
      </TooltipProvider>
    );
    const people = screen.getByRole("region", { name: "People" });
    expect(people).toHaveTextContent(MESSAGE);
    expect(screen.queryByText(/things? to fix/)).toBeNull();
  });

  it("comes back from the agents' list_state", async () => {
    useWorkspaceStore.setState({ decisions: [daci()] });
    const daciState = (await registry.get("tool.daci.list_state")!.handler({}, ctx)) as {
      items: { id: string; advice: unknown }[];
    };
    expect(daciState.items[0].advice).toEqual([{ kind: "driver_is_approver", message: MESSAGE }]);
    const logState = (await registry.get("tool.decision_log.list_state")!.handler({}, ctx)) as {
      items: { id: string; advice: unknown }[];
    };
    expect(logState.items.find((i) => i.id === "d1")?.advice).toEqual([
      { kind: "driver_is_approver", message: MESSAGE },
    ]);
  });

  it("is named in the agents' doc among what tool.daci adds", () => {
    const doc = readFileSync(join(process.cwd(), "docs", "MCP-AGENTS.md"), "utf8");
    const aliases = doc.split("\n").find((l) => l.startsWith("- `tool.daci.{list_state,"));
    expect(aliases).toBeDefined();
    expect(aliases).toContain("and `issues` added, and on `tool.daci` also `advice`");
  });
});
