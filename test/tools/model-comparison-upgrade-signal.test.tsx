import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { ModelEntry } from "@/lib/stores/workspace-types";
import { installSignalBridge, uninstallSignalBridge } from "@/lib/signals/signal-bridge";
import { subscribeSignals, __resetSignalBus, type Signal } from "@/lib/signals/signal-bus";
import { registry } from "@/lib/actions/registry";
import "@/lib/actions/tools/model-comparison";

/**
 * Audit V3 FLOW-09: `model.upgraded` has one definition, a model moving
 * into production, emitted by the store bridge with {id, name, status}.
 * The page used to emit its own {name} event on every replace, so a
 * replace that promoted a model fired twice, and a price edit or a
 * demotion fired an "upgrade". The page and set_status now agree.
 */

const undo = vi.hoisted(() => ({
  last: null as null | { label: string; apply: () => void; revert: () => void },
}));
vi.mock("@/lib/utils/undoable", () => ({
  undoable: (a: { label: string; apply: () => void; revert: () => void }) => {
    undo.last = a;
    a.apply();
  },
}));
// A native select so the status can be chosen in jsdom.
vi.mock("@/components/ui/select", () => ({
  Select: ({ value, onValueChange }: { value: string; onValueChange: (v: string) => void }) => (
    <select aria-label="Status" value={value} onChange={(e) => onValueChange(e.target.value)}>
      {["production", "evaluation", "experimental", "deprecated"].map((s) => (
        <option key={s} value={s}>
          {s}
        </option>
      ))}
    </select>
  ),
  SelectContent: () => null,
  SelectItem: () => null,
  SelectTrigger: () => null,
  SelectValue: () => null,
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: () => null,
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: () => null,
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { ModelComparisonClient } from "@/app/(tools)/model-comparison/model-comparison-client";

const flush = () => new Promise<void>((res) => setTimeout(res, 40));
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const seed = (status: ModelEntry["status"]): ModelEntry => ({
  id: "m1",
  name: "gpt-x",
  vendor: "OpenAI",
  inputCostPer1k: 0.01,
  evalScore: 0.8,
  status,
  version: 1,
});

let got: Signal[];
let unsub: (() => void) | null = null;

async function start(status: ModelEntry["status"]) {
  __resetSignalBus();
  useWorkspaceStore.setState({ models: [seed(status)] });
  installSignalBridge();
  await flush();
  got = [];
  unsub = subscribeSignals(["model.upgraded"], (s) => got.push(s));
}

function replaceOnPage(inCost: string, status: ModelEntry["status"]) {
  render(<ModelComparisonClient />);
  type("Model name", "gpt-x");
  type("Vendor", "OpenAI");
  type("Input cost ($ per 1k tokens)", inCost);
  type("Status", status);
  fireEvent.click(screen.getByRole("button", { name: /Replace model/ }));
}

beforeEach(() => {
  undo.last = null;
});
afterEach(() => {
  cleanup();
  unsub?.();
  unsub = null;
  uninstallSignalBridge();
  useWorkspaceStore.setState({ models: [] });
});

describe("Model Comparison: model.upgraded (FLOW-09)", () => {
  it("a replace that moves a model into production emits one event", async () => {
    await start("evaluation");
    replaceOnPage("0.02", "production");
    await flush();
    expect(useWorkspaceStore.getState().models![0].status).toBe("production");
    expect(got).toHaveLength(1);
    expect(got[0].payload).toEqual({ id: "m1", name: "gpt-x", status: "production" });
  });

  it("a price-only replace is not an upgrade", async () => {
    await start("evaluation");
    replaceOnPage("0.02", "evaluation");
    await flush();
    expect(useWorkspaceStore.getState().models![0].inputCostPer1k).toBe(0.02);
    expect(got).toHaveLength(0);
  });

  it("a replace that takes a model out of production is not an upgrade", async () => {
    await start("production");
    replaceOnPage("0.02", "evaluation");
    await flush();
    expect(useWorkspaceStore.getState().models![0].status).toBe("evaluation");
    expect(got).toHaveLength(0);
  });

  it("the page and set_status emit the same event for a promotion", async () => {
    await start("evaluation");
    await registry
      .get("tool.model_comparison.set_status")!
      .handler(
        { id: "m1", status: "production" },
        { userId: "u", source: "agent", squadProfileIds: [] }
      );
    await flush();
    expect(got).toHaveLength(1);
    expect(got[0].payload).toEqual({ id: "m1", name: "gpt-x", status: "production" });
  });
});
