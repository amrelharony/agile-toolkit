import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * Prompt Registry: Save draft used to keep a second Billing@2.1.0 next to
 * the first with no word (audit E18/T087). It now refuses a name@version that
 * is already saved, by the rule the agent's workspace.prompt.create keeps
 * (lib/prompt-registry/versions), and says so until the version changes.
 */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { PromptRegistryClient } from "@/app/(tools)/prompt-registry/prompt-registry-client";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import "@/lib/actions/workspace";

const labels = () =>
  (useWorkspaceStore.getState().prompts ?? []).map((p) => `${p.name}@${p.version}`);

function type(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function saveDraft(name: string, version: string, body: string) {
  type("Prompt name", name);
  type("Version", version);
  type("Prompt body", body);
  fireEvent.click(screen.getByRole("button", { name: /Save draft/ }));
}

beforeEach(() => useWorkspaceStore.setState({ prompts: [] }));

describe("Prompt Registry: one version per name@version", () => {
  it("refuses a second draft under a saved name@version until the version changes", () => {
    render(<PromptRegistryClient />);
    saveDraft("Billing", "2.1.0", "Plain");
    saveDraft("Billing", "2.1.0", "Precise");
    expect(labels()).toEqual(["Billing@2.1.0"]);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Billing@2.1.0 is already saved. Give this draft another version."
    );
    expect(screen.getByLabelText("Version")).toHaveAttribute("aria-invalid", "true");
    // The draft is kept; bumping the version clears the message and saves.
    expect(screen.getByLabelText("Prompt body")).toHaveValue("Precise");
    type("Version", "2.2.0");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Save draft/ }));
    expect(labels()).toEqual(["Billing@2.1.0", "Billing@2.2.0"]);
  });

  it("the page refuses a label an agent saved, and the agent one the page saved", async () => {
    const create = registry.get("workspace.prompt.create")!;
    const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
    await create.handler(
      create.paramsSchema.parse({
        entity: { name: "Support", version: "1.0.0", body: "Help.", status: "draft" },
      }),
      ctx
    );
    render(<PromptRegistryClient />);
    saveDraft("Support", "1.0.0", "Help more.");
    expect(labels()).toEqual(["Support@1.0.0"]);

    saveDraft("Billing", "1.0.0", "Plain");
    await expect(
      create.handler(
        create.paramsSchema.parse({
          entity: { name: "Billing", version: "1.0.0", body: "Other.", status: "draft" },
        }),
        ctx
      )
    ).rejects.toThrow(/^duplicate_version:/);
    expect(labels()).toEqual(["Support@1.0.0", "Billing@1.0.0"]);
  });
});
