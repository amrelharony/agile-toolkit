/**
 * The AI Safety Review Checklist's completion counts only its own items, as
 * Amr's list_state does: keys written through the generic
 * workspace.ai_safety_checklist.* CRUD that name no item can't take the
 * page past 25/25.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return { ...actual, serverUpsertEntity: vi.fn(async () => {}) };
});
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: vi.fn() }),
}));

import { AISafetyChecklistClient } from "@/app/(tools)/ai-safety-checklist/ai-safety-checklist-client";
import { makeContext } from "@/lib/actions/context";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import "@/lib/actions/workspace";
import "@/lib/actions/tools/ai-safety-checklist";

const CHECKLIST_ID = "aiSafetyChecklist:current";

/** The items' ids, as the page and list_state list them. */
const ITEMS = [
  "pii-scrub",
  "data-retention",
  "logging-policy",
  "consent",
  "injection-harm",
  "jailbreak",
  "rate-limit",
  "secrets",
  "output-checked",
  "checked-sources",
  "act-approval",
  "retrieval-access",
  "content-policy",
  "harmful-content",
  "bias-tested",
  "kid-safety",
  "answers-sourced",
  "fallback",
  "monitor",
  "incident-runbook",
  "rollback",
  "nist-govern",
  "nist-map",
  "nist-measure",
  "nist-manage",
];

beforeEach(() => {
  useWorkspaceStore.setState({ aiSafetyChecklists: [] });
});

describe("the checklist's completion", () => {
  it("counts its own items only, as list_state does", async () => {
    // Two real items and three keys that name no item, through the generic CRUD.
    const checks = {
      "pii-scrub": true,
      consent: true,
      "old-item": true,
      "typo-id": true,
      extra: true,
    };
    const create = registry.get("workspace.ai_safety_checklist.create")!;
    await create.handler(
      create.paramsSchema.parse({ entity: { id: CHECKLIST_ID, checks } }),
      makeContext("u", "agent")
    );
    expect(useWorkspaceStore.getState().aiSafetyChecklists).toHaveLength(1);

    render(<AISafetyChecklistClient />);
    expect(screen.getByRole("heading", { name: "Completion: 2/25 (8%)" })).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "8");
    expect(screen.getAllByRole("checkbox", { checked: true })).toHaveLength(2);

    const state = (await registry
      .get("tool.ai_safety_checklist.list_state")!
      .handler({}, makeContext("u", "agent"))) as { checkedCount: number; totalItems: number };
    expect(state).toMatchObject({ checkedCount: 2, totalItems: 25 });
  });

  it("never goes past 25/25, whatever else is stored", () => {
    const checks = Object.fromEntries([...ITEMS, "stray-1", "stray-2"].map((id) => [id, true]));
    useWorkspaceStore.setState({ aiSafetyChecklists: [{ id: CHECKLIST_ID, checks }] });
    render(<AISafetyChecklistClient />);
    expect(screen.getByRole("heading", { name: "Completion: 25/25 (100%)" })).toBeInTheDocument();
    // One more than the items: the box that closes "If the AI can act or look things up".
    expect(screen.getAllByRole("checkbox")).toHaveLength(ITEMS.length + 1);
  });
});
