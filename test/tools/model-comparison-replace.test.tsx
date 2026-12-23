import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { ModelEntry } from "@/lib/stores/workspace-types";
import { registry } from "@/lib/actions/registry";
import "@/lib/actions/tools/model-comparison";
import "@/lib/actions/tools/model-registry";
import { replacementRow } from "@/app/(tools)/model-comparison/replace";

/**
 * Model Comparison's replace (audit FLOW-08). Adding a model that is already
 * in the table replaced its row with one built from the form alone: an
 * agent's notes were dropped, a same-named model at another vendor was
 * overwritten, and the write carried no version. Its Undo wrote the old row
 * blind, over an agent's promotion made since. Now the replace keeps what
 * the form doesn't hold, matches name and vendor, carries the version the
 * form showed, and Undo puts the old row back exactly, only while the row
 * still holds what the replace wrote.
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
const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), {
    dismiss: vi.fn(),
    error: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
    message: vi.fn(),
  })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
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

const ctx = () => ({ userId: "u", source: "agent" as const, squadProfileIds: [] as string[] });
const models = () => useWorkspaceStore.getState().models ?? [];
const byId = (id: string) => models().find((m) => m.id === id);
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const setModels = (list: ModelEntry[]) => useWorkspaceStore.setState({ models: list });

const SEED: ModelEntry = {
  id: "m1",
  name: "gpt-x",
  vendor: "OpenAI",
  latencyP50Ms: 420,
  evalScore: 0.8,
  status: "evaluation",
  notes: "Agent: chosen for the summarisation pilot",
  version: 3,
};

/** Re-enter gpt-x at `vendor` with a new p50 (and eval score) and press the button. */
function reenter({ vendor = "OpenAI", p50 = "300", evalScore = "0.8" } = {}) {
  render(<ModelComparisonClient />);
  type("Model name", "gpt-x");
  type("Vendor", vendor);
  type("Latency p50 (ms)", p50);
  type("Eval score (0-1)", evalScore);
  fireEvent.click(screen.getByRole("button", { name: /Add model|Replace model/ }));
}

beforeEach(() => {
  undo.last = null;
  toastSpy.error.mockClear();
  setModels([{ ...SEED }]);
});

describe("Model Comparison replace: what the form doesn't hold stays", () => {
  it("keeps an agent's notes and a field the form doesn't know, and writes the form's fields", () => {
    setModels([{ ...SEED, latencyP95Ms: 900, extra: "kept" } as ModelEntry]);
    reenter({ p50: "300", evalScore: "" });
    const row = byId("m1")! as ModelEntry & { extra?: string };
    expect(models()).toHaveLength(1);
    expect(row).toMatchObject({ latencyP50Ms: 300, notes: SEED.notes, extra: "kept" });
    // A field the form leaves blank is "not measured", as the warning says.
    expect(row.latencyP95Ms).toBeUndefined();
    expect(row.evalScore).toBeUndefined();
    expect(undo.last?.label).toBe("Replaced gpt-x");
  });

  it("keeps the notes the agent's deprecate wrote", async () => {
    setModels([{ ...SEED, notes: undefined }]);
    const r = await registry
      .get("tool.model_registry.deprecate")!
      .handler({ id: "m1", reason: "superseded by gpt-y" }, ctx());
    expect(r).toMatchObject({ updated: true });
    const noted = byId("m1")!.notes;
    expect(noted).toContain("superseded by gpt-y");
    reenter();
    expect(byId("m1")).toMatchObject({ latencyP50Ms: 300, notes: noted });
  });

  it("replaces a row stored without a version", () => {
    setModels([{ ...SEED, version: undefined }]);
    reenter();
    expect(byId("m1")).toMatchObject({ latencyP50Ms: 300, notes: SEED.notes, version: 1 });
  });

  it("writes the version the form showed, so the store refuses it once the row moved on", () => {
    const write = replacementRow(SEED, {
      name: "gpt-x",
      vendor: "OpenAI",
      latencyP50Ms: 300,
      status: "evaluation",
    });
    expect(write.version).toBe(3);
    useWorkspaceStore.getState().upsertModel({ ...SEED, status: "production" }); // v4
    useWorkspaceStore.getState().upsertModel(write);
    expect(byId("m1")).toMatchObject({ status: "production", latencyP50Ms: 420, version: 4 });
  });
});

describe("Model Comparison replace: name and vendor", () => {
  it("adds a row for the same name at another vendor and leaves the first alone", () => {
    render(<ModelComparisonClient />);
    type("Model name", "gpt-x");
    type("Vendor", "Azure");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    type("Latency p50 (ms)", "300");
    fireEvent.click(screen.getByRole("button", { name: /Add model/ }));
    expect(models()).toHaveLength(2);
    expect(byId("m1")).toEqual(SEED);
    expect(models().find((m) => m.id !== "m1")).toMatchObject({
      name: "gpt-x",
      vendor: "Azure",
      latencyP50Ms: 300,
    });
    expect(undo.last).toBeNull();
  });

  it("replaces the typed vendor's row when the name is at two vendors", () => {
    const azure: ModelEntry = { ...SEED, id: "m2", vendor: "Azure", notes: undefined };
    setModels([{ ...SEED }, azure]);
    reenter({ vendor: "Azure" });
    expect(models()).toHaveLength(2);
    expect(byId("m1")).toEqual(SEED);
    expect(byId("m2")).toMatchObject({ vendor: "Azure", latencyP50Ms: 300 });
  });
});

describe("Model Comparison replace: Undo", () => {
  it("puts the old row back exactly when nothing changed since", () => {
    reenter({ evalScore: "" });
    const v = byId("m1")!.version!;
    undo.last!.revert();
    expect(byId("m1")).toStrictEqual({ ...SEED, version: v + 1 });
    expect(toastSpy.error).not.toHaveBeenCalled();
  });

  it("still puts it back after the replace comes back from the server unchanged", () => {
    reenter({ evalScore: "" });
    const wrote = byId("m1")!;
    // The realtime echo of the push: a fresh object, keys in another
    // order, the blank fields gone.
    const echo = JSON.parse(JSON.stringify(wrote)) as Record<string, unknown>;
    const reordered = Object.fromEntries(Object.entries(echo).reverse()) as unknown as ModelEntry;
    setModels([reordered]);
    undo.last!.revert();
    expect(byId("m1")).toMatchObject({ latencyP50Ms: 420, evalScore: 0.8, notes: SEED.notes });
    expect(toastSpy.error).not.toHaveBeenCalled();
  });

  it("keeps a promotion the agent made after the replace, and says so", async () => {
    reenter();
    const r = await registry
      .get("tool.model_comparison.set_status")!
      .handler({ id: "m1", status: "production" }, ctx());
    expect(r).toEqual({ updated: true });
    const promoted = byId("m1")!;
    undo.last!.revert();
    expect(byId("m1")).toBe(promoted);
    expect(toastSpy.error).toHaveBeenCalledWith("Couldn't put back gpt-x", {
      description: "It changed after the replace, so it keeps the newer values.",
    });
  });

  it("keeps the agent's promote_to_production made after the replace", async () => {
    reenter();
    const r = await registry
      .get("tool.model_registry.promote_to_production")!
      .handler({ id: "m1" }, ctx());
    expect(r).toMatchObject({ promoted: true });
    undo.last!.revert();
    expect(byId("m1")).toMatchObject({ status: "production", latencyP50Ms: 300 });
  });

  it("keeps a promotion that arrived by realtime after the replace", () => {
    reenter();
    // The entity adapter's setEntities writes the server's row as is;
    // serverVersionedUpdate bumped its version by one.
    const now = byId("m1")!;
    setModels([{ ...now, status: "production", version: now.version! + 1 }]);
    undo.last!.revert();
    expect(byId("m1")).toMatchObject({ status: "production", latencyP50Ms: 300 });
    expect(toastSpy.error).toHaveBeenCalledTimes(1);
  });

  it("leaves a row removed after the replace removed, and says so", () => {
    reenter();
    useWorkspaceStore.getState().removeModel("m1");
    undo.last!.revert();
    expect(models()).toHaveLength(0);
    expect(toastSpy.error).toHaveBeenCalledWith("Couldn't put back gpt-x", {
      description: "It was removed after the replace.",
    });
  });
});

describe("Model Comparison replace: a row that changed after the page showed it", () => {
  it("isn't replaced, says so and keeps what was typed", () => {
    render(<ModelComparisonClient />);
    type("Model name", "gpt-x");
    type("Vendor", "OpenAI");
    type("Latency p50 (ms)", "300");
    const button = screen.getByRole("button", { name: /Replace model/ });
    // An agent's write lands in the store as the button is pressed, before
    // the page has drawn it (a listener that runs ahead of React's).
    const promoted: ModelEntry = { ...SEED, status: "production", version: 4 };
    const land = () => setModels([promoted]);
    window.addEventListener("click", land, { capture: true, once: true });
    fireEvent.click(button);
    expect(byId("m1")).toEqual(promoted);
    expect(undo.last).toBeNull();
    expect(toastSpy.error).toHaveBeenCalledWith("Couldn't replace gpt-x", {
      description: "It changed while you were typing. Check the table, then replace it again.",
    });
    expect((screen.getByLabelText("Latency p50 (ms)") as HTMLInputElement).value).toBe("300");
  });

  it("isn't brought back when it was removed as the button was pressed, and says so", () => {
    render(<ModelComparisonClient />);
    type("Model name", "gpt-x");
    type("Vendor", "OpenAI");
    type("Latency p50 (ms)", "300");
    const button = screen.getByRole("button", { name: /Replace model/ });
    // An agent's remove (or another device's delete) lands in the store as
    // the button is pressed, before the page has drawn it.
    const removed = () => useWorkspaceStore.getState().removeModel("m1");
    window.addEventListener("click", removed, { capture: true, once: true });
    fireEvent.click(button);
    expect(models()).toHaveLength(0);
    expect(undo.last).toBeNull();
    expect(toastSpy.error).toHaveBeenCalledWith("Couldn't replace gpt-x", {
      description: "It was removed while you were typing. Check the table, then add it again.",
    });
    expect((screen.getByLabelText("Latency p50 (ms)") as HTMLInputElement).value).toBe("300");
  });
});
