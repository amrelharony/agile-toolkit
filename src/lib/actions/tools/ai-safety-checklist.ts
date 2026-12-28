/**
 * AI Safety Review Checklist — tool-local actions.
 *
 * Category: AI / LLM Product Management (squad S12b)
 * Tool:     Pre-launch checklist across data privacy, security, content,
 *           operations, and NIST RMF alignment.
 *
 * Agent surface: tool.ai_safety_checklist.*
 * Backing CRUD : workspace.ai_safety_checklist.* (auto-generated). Singleton:
 *                one checklist document (a checks map) under a fixed id.
 *
 *   1. list_state  — the fixed item catalog overlaid with checked state +
 *                    completeness.
 *   2. set_item    — toggle one item by id (validated against the catalog).
 *   3. set_section — close a section that doesn't apply to the feature, or
 *                    open it again.
 *
 * The items and the counting are the page's (lib/ai-safety/checklist); only
 * the checked state is persisted. Entity kind "workspace:aiSafetyChecklist" +
 * the fixed CHECKLIST_ID match the client.
 */

import { z } from "zod";
import { registry } from "../registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { serverGetEntity, serverUpsertEntity } from "../server-store";
import type { AiSafetyChecklist } from "@/lib/stores/workspace-types";
import {
  CLOSABLE_IDS,
  ITEM_IDS,
  checklistSummary,
  withItem,
  withSection,
} from "@/lib/ai-safety/checklist";

const KIND_CHECKLIST = "workspace:aiSafetyChecklist";
// MUST match CHECKLIST_ID in ai-safety-checklist-client.tsx.
const CHECKLIST_ID = "aiSafetyChecklist:current";

const ws = () => useWorkspaceStore.getState();

function browserChecklist(): AiSafetyChecklist | null {
  return (ws().aiSafetyChecklists ?? []).find((c) => c.id === CHECKLIST_ID) ?? null;
}

const empty = (): AiSafetyChecklist => ({ id: CHECKLIST_ID, checks: {} });

// ──────── tool.ai_safety_checklist.list_state ────────
registry.register({
  id: "tool.ai_safety_checklist.list_state",
  toolId: "tool.ai_safety_checklist",
  name: "list_state",
  category: "read",
  description:
    "Read the AI safety checklist. Returns {checkedCount, totalItems, completeness (0..1), sections: {id, title, applies, items: {id, text, checked, risks: the OWASP 2026 risks it is evidence against}[]}[], addedSince (what changed under a list ticked before December 2026, or null: tell the user)}. A section with applies false isn't counted. A full list only says what people ticked: before calling a feature ready, read tool.ai_red_team.list_state too. While its openCount is above 0, name those attacks and ask if they are about this feature.",
  paramsSchema: z.object({}),
  handler: async () => checklistSummary(browserChecklist()),
  mcpHandler: async (_params, ctx) => {
    const checklist = await serverGetEntity<AiSafetyChecklist>(
      ctx.userId,
      KIND_CHECKLIST,
      CHECKLIST_ID
    );
    return checklistSummary(checklist);
  },
});

// ──────── tool.ai_safety_checklist.set_item ────────
registry.register({
  id: "tool.ai_safety_checklist.set_item",
  toolId: "tool.ai_safety_checklist",
  name: "set_item",
  category: "write",
  requiresConfirmation: false,
  description:
    "Check or uncheck one checklist item by id (see list_state for valid ids). Creates the checklist if absent. Returns {updated: false} when the itemId isn't in the catalog.",
  paramsSchema: z.object({
    itemId: z.string(),
    checked: z.boolean(),
  }),
  handler: async (params) => {
    if (!ITEM_IDS.has(params.itemId)) return { updated: false };
    ws().upsertAiSafetyChecklist(
      withItem(browserChecklist() ?? empty(), params.itemId, params.checked)
    );
    return { updated: true };
  },
  mcpHandler: async (params, ctx) => {
    if (!ITEM_IDS.has(params.itemId)) return { updated: false };
    const base =
      (await serverGetEntity<AiSafetyChecklist>(ctx.userId, KIND_CHECKLIST, CHECKLIST_ID)) ??
      empty();
    await serverUpsertEntity<AiSafetyChecklist>(
      ctx.userId,
      KIND_CHECKLIST,
      withItem(base, params.itemId, params.checked)
    );
    return { updated: true };
  },
});

// ──────── tool.ai_safety_checklist.set_section ────────
registry.register({
  id: "tool.ai_safety_checklist.set_section",
  toolId: "tool.ai_safety_checklist",
  name: "set_section",
  category: "write",
  requiresConfirmation: false,
  description:
    "Say whether a section applies to this feature. Only 'act-or-look-up' can be closed, for an AI that can't act or look anything up: applies false leaves its items out of the count and keeps their ticks. Ask the user before closing it. Returns {updated: false} for any other section.",
  paramsSchema: z.object({
    sectionId: z.string().describe("The section's id from list_state, e.g. 'act-or-look-up'"),
    applies: z.boolean(),
  }),
  handler: async (params) => {
    if (!CLOSABLE_IDS.includes(params.sectionId)) return { updated: false };
    ws().upsertAiSafetyChecklist(
      withSection(browserChecklist() ?? empty(), params.sectionId, params.applies)
    );
    return { updated: true };
  },
  mcpHandler: async (params, ctx) => {
    if (!CLOSABLE_IDS.includes(params.sectionId)) return { updated: false };
    const base =
      (await serverGetEntity<AiSafetyChecklist>(ctx.userId, KIND_CHECKLIST, CHECKLIST_ID)) ??
      empty();
    await serverUpsertEntity<AiSafetyChecklist>(
      ctx.userId,
      KIND_CHECKLIST,
      withSection(base, params.sectionId, params.applies)
    );
    return { updated: true };
  },
});
