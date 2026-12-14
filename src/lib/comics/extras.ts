/**
 * A story's own "try this with your team" tool, over the one its theme picks
 * (lib/comics/try-tool). Optional, written in the portal. Pure, for the
 * portal, the owner route and the pages alike.
 *
 * It lives in its own column (migration 0033) and is read apart from the
 * story, so a story page works the same before that migration runs. That
 * migration's quiz column stays in the database, but nothing reads or writes
 * it any more.
 */

import { getToolById, tools, type ToolDefinition } from "@/lib/constants/tools";
import { isShelved } from "@/lib/tools/catalog";

export interface StoryExtras {
  tryTool: string | null;
}

export const NO_EXTRAS: StoryExtras = { tryTool: null };

/** A tool a story may point to: a main tool, never shelved, VIP-only or unreleased. */
export function pickableTool(id: string): ToolDefinition | null {
  const tool = getToolById(id);
  if (!tool || isShelved(tool) || tool.access || tool.pendingApproval) return null;
  return (tool.kind ?? "tool") === "tool" ? tool : null;
}

/** The tools the portal offers, by name. */
export function pickableTools(): { id: string; name: string }[] {
  return tools
    .filter((t) => pickableTool(t.id))
    .map((t) => ({ id: t.id, name: t.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Trimmed text without control characters, or null when empty or over `max`. */
export function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  // eslint-disable-next-line no-control-regex
  const clean = value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();
  return clean.length > 0 && clean.length <= max ? clean : null;
}

export type ExtrasCheck = { ok: true; extras: StoryExtras } | { ok: false; field: "tryTool" };

/**
 * The owner route's check on what the portal sends: the tool, null to clear
 * it. Anything else in the body, a quiz from an older tab included, is ignored.
 */
export function checkExtras(body: unknown): ExtrasCheck {
  const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  let tryTool: string | null = null;
  if (b.tryTool !== null && b.tryTool !== undefined) {
    if (typeof b.tryTool !== "string" || !pickableTool(b.tryTool)) {
      return { ok: false, field: "tryTool" };
    }
    tryTool = b.tryTool;
  }
  return { ok: true, extras: { tryTool } };
}
