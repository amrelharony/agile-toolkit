import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/**
 * Model Migration and Amr before anything is saved. The page shows ten
 * starter steps, but Amr's verbs started from an empty list: the first model
 * he filled in, or the first step he added, took the ten off the page, which
 * has no way to bring them back.
 */

vi.mock("next/navigation", () => ({
  usePathname: () => "/model-migration",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));

import { ModelMigrationClient } from "@/app/(tools)/model-migration/model-migration-client";
import { registry } from "@/lib/actions/registry";
import "@/lib/actions/tools/model-migration";

const FIRST = "Run the eval suite on the current model, as the baseline";
const askAmr = (verb: string, params: Record<string, unknown>) =>
  act(async () => {
    await registry
      .get(`tool.model_migration.${verb}`)!
      .handler(params, { userId: "u", source: "agent", squadProfileIds: [] });
  });

describe("Model Migration's starter steps", () => {
  beforeEach(() => useWorkspaceStore.setState({ modelMigrations: [] }));
  afterEach(cleanup);

  it("stay on the page when Amr fills in the models", async () => {
    render(<ModelMigrationClient />);
    expect(screen.getByText("0 of 10 steps ticked (0%)")).toBeTruthy();

    await askAmr("set_details", { fromModel: "Model A", toModel: "Model B" });
    expect((screen.getByLabelText("From model") as HTMLInputElement).value).toBe("Model A");
    expect(screen.getByText("0 of 10 steps ticked (0%)")).toBeTruthy();
    expect(screen.getByText(FIRST)).toBeTruthy();
  });

  it("stay when he adds one, and he can tick them", async () => {
    render(<ModelMigrationClient />);
    await askAmr("add_step", { text: "Tell support" });
    expect(screen.getByText("Tell support")).toBeTruthy();
    expect(screen.getByText(FIRST)).toBeTruthy();

    await askAmr("toggle_step", { stepId: "default-step-0" });
    expect(screen.getByText("1 of 11 steps ticked (9%)")).toBeTruthy();
    expect(screen.getByRole("button", { name: FIRST }).getAttribute("aria-pressed")).toBe("true");
  });
});
