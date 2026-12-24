import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/**
 * Audit V3 E15: the AI Safety checklist's JSON download was the raw map of
 * ticked ids ({"pii-scrub": true, ...}), with no item text, no unticked
 * items and no total. It now holds what list_state returns: the count, the
 * total and every item with its section, text and whether it is checked.
 */

const exported = vi.hoisted(() => ({ json: null as unknown }));

vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: () => null,
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: (p: { jsonData: unknown }) => {
    exported.json = p.jsonData;
    return null;
  },
}));

import "@/lib/actions/tools/ai-safety-checklist";
import { AISafetyChecklistClient } from "@/app/(tools)/ai-safety-checklist/ai-safety-checklist-client";

const ID = "aiSafetyChecklist:current";
const ctx = () => ({ userId: "u", source: "agent" as const, squadProfileIds: [] as string[] });

type Export = {
  checkedCount: number;
  totalItems: number;
  completeness: number;
  sections: { title: string; items: { id: string; text: string; checked: boolean }[] }[];
};

beforeEach(() => {
  exported.json = null;
  useWorkspaceStore.setState({
    aiSafetyChecklists: [{ id: ID, checks: { "pii-scrub": true, "nist-manage": true } }],
  });
});

describe("AI Safety checklist: JSON export (E15)", () => {
  it("lists every item with its text and state, plus the count and total", () => {
    render(<AISafetyChecklistClient />);
    const json = exported.json as Export;
    expect(json.checkedCount).toBe(2);
    expect(json.totalItems).toBe(25);
    expect(json.completeness).toBe(0.08);
    const items = json.sections.flatMap((s) => s.items);
    expect(items).toHaveLength(25);
    expect(items.find((i) => i.id === "pii-scrub")).toEqual({
      id: "pii-scrub",
      text: "PII is scrubbed or never sent to the model",
      checked: true,
      risks: ["LLM02:2026 Sensitive Information Disclosure"],
    });
    expect(items.filter((i) => i.checked).map((i) => i.id)).toEqual(["pii-scrub", "nist-manage"]);
    expect(json.sections[0].title).toBe("Data Privacy");
  });

  it("matches what list_state returns", async () => {
    render(<AISafetyChecklistClient />);
    const state = await registry.get("tool.ai_safety_checklist.list_state")!.handler({}, ctx());
    expect(exported.json).toEqual(state);
  });
});
