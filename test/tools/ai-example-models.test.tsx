import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import type { ZodObject, ZodRawShape } from "zod";
import { registry } from "@/lib/actions/registry";
import "@/lib/actions/tools/llm-eval-tracker";
import { offeredModels } from "@/lib/llm/pricing";
import { PROVIDER_IDS } from "@/lib/llm/registry";

/**
 * The models the LLM Eval Tracker names as examples, on the page and to an
 * agent, are ones the vendors still serve.
 */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));

import { LLMEvalTrackerClient } from "@/app/(tools)/llm-eval-tracker/llm-eval-tracker-client";

/** The ids in "… (e.g. gpt-6-luna, claude-opus-5-6)". */
const examples = (text: string | null | undefined) =>
  /\(e\.g\. (.+)\)/.exec(text ?? "")?.[1].split(", ") ?? [];

describe("LLM Eval Tracker: the example models", () => {
  const offered = PROVIDER_IDS.flatMap((p) => offeredModels(p).map((m) => m.id));

  it("on the page are on offer", () => {
    render(<LLMEvalTrackerClient />);
    const named = examples(screen.getByLabelText("Model").getAttribute("placeholder"));
    expect(named).toHaveLength(1);
    expect(offered).toEqual(expect.arrayContaining(named));
  });

  it("in the agent's action are on offer", () => {
    const action = registry.get("tool.llm_eval_tracker.record_eval")!;
    const params = (action.paramsSchema as ZodObject<ZodRawShape>).shape;
    const named = examples((params.model as { description?: string }).description);
    expect(named).toHaveLength(2);
    expect(offered).toEqual(expect.arrayContaining(named));
  });
});
