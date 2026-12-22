/**
 * Estimation Guide — tool-local actions.
 *
 * Category: Sprint Planning & Estimation (squad S1 — reference)
 * Agent surface: tool.estimation_guide.*
 *
 * get_reference is pure reference data, no persistence (the in-app tool lets
 * users customise descriptions, but the agent surface exposes the canonical
 * scale reference). Reuses the shared `scales` + `defaultDescriptions`
 * constants so the agent and the UI speak the same vocabulary.
 *
 * get_size_check reads the team's finished stories as the page's "Do your sizes
 * hold?" does (lib/estimation/size-check). It changes nothing.
 */

import { z } from "zod";
import { registry } from "../registry";
import { serverListEntities } from "../server-store";
import { scales, defaultDescriptions } from "@/lib/constants/scales";
import {
  SIZE_CHECK_LIMIT,
  SIZE_CHECK_MIN,
  sizeCheck,
  sizedTimes,
  sizeVerdict,
} from "@/lib/estimation/size-check";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Story } from "@/lib/stores/workspace-types";

// ──────── tool.estimation_guide.get_reference ────────
registry.register({
  id: "tool.estimation_guide.get_reference",
  toolId: "tool.estimation_guide",
  name: "get_reference",
  category: "read",
  description:
    "Return the estimation-scale reference: each scale's point values paired with a default complexity description. Optionally filter to one scale (Fibonacci | T-Shirt | Powers of 2 | Linear). Pure reference data, no persistence.",
  paramsSchema: z.object({
    scale: z
      .string()
      .optional()
      .describe("Scale name to return (case-insensitive). Omit for all scales."),
  }),
  handler: async (params) => {
    const want = params.scale?.trim().toLowerCase();
    const matched = want ? scales.filter((s) => s.name.toLowerCase() === want) : scales;
    const selected = matched.length > 0 ? matched : scales;
    return {
      scales: selected.map((s) => ({
        name: s.name,
        points: s.values.map((v) => ({
          value: v,
          description: defaultDescriptions[String(v)] ?? "",
        })),
      })),
    };
  },
});

// ──────── tool.estimation_guide.get_size_check ────────
function checkSizes(stories: readonly Story[]) {
  const check = sizeCheck(sizedTimes(stories));
  return { ...check, minStories: SIZE_CHECK_MIN, verdict: sizeVerdict(check) };
}

registry.register({
  id: "tool.estimation_guide.get_size_check",
  toolId: "tool.estimation_guide",
  name: "get_size_check",
  category: "read",
  description: `Whether the team's story points tell long stories from short ones, from its finished stories (the latest ${SIZE_CHECK_LIMIT} with points, a start and a finish; example rows left out). No params. Returns {n, sizes: {points, n, medianDays, minDays, maxDays}[] (calendar days from start to done, both included, waiting too), link: {biggerSlower (0-1: of pairs of stories with different points, the share where the bigger took longer; 0.5 is a coin toss), pValue, clear} | null (null below minStories stories or with one size), blurred: {smaller, bigger}[] (neighbouring sizes where the bigger is typically no slower), minStories, verdict: string | null}. Elapsed days, not effort: never use it to judge people or to turn points into days.`,
  paramsSchema: z.object({}),
  handler: async () => checkSizes(useWorkspaceStore.getState().stories ?? []),
  mcpHandler: async (_params, ctx) =>
    checkSizes(await serverListEntities<Story>(ctx.userId, "workspace:story")),
});
