import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { ModelMigration } from "@/lib/stores/workspace-types";

/**
 * Model Migration's Export menu (SYS-03, D02). The page holds one migration
 * and the next one overwrites it, and the guide says to export it when you're
 * done, but Export JSON and Export CSV held only the checklist: no From or To
 * model and neither delta. Now the JSON is the whole migration, the deltas
 * exactly as typed ("-12.5", "+2.1"), and the CSV, still the checklist, says
 * so in the menu and in its file name.
 */

const exportMock = vi.hoisted(() => ({
  exportToCSV: vi.fn(),
  exportToJSON: vi.fn(),
  exportToPNG: vi.fn(async () => {}),
}));
vi.mock("@/lib/utils/export", () => ({
  exportToCSV: exportMock.exportToCSV,
  exportToJSON: exportMock.exportToJSON,
  exportToPNG: exportMock.exportToPNG,
  exportToMarkdown: vi.fn(),
  copyToClipboard: vi.fn(async () => true),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/model-migration",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@/lib/sonification/emit", () => ({ emitUiEvent: () => {} }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));

import { ModelMigrationClient } from "@/app/(tools)/model-migration/model-migration-client";
import { ExportButton } from "@/components/shared/export-button";

const MIGRATION: ModelMigration = {
  id: "modelMigration:current",
  fromModel: "Model-A",
  toModel: "Model-B",
  evalDeltaPct: "+2.1",
  costDeltaPct: "-12.5",
  steps: [
    { id: "s1", text: "Run eval suite on candidate model", done: true },
    { id: "s2", text: "Canary roll to 1% traffic", done: false },
  ],
};

function openMenu() {
  const trigger = screen.getByRole("button", { name: /Export|Exported/ });
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "mouse" });
}

describe("Model Migration export", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    useWorkspaceStore.setState({ modelMigrations: [] });
  });

  it("exports the whole migration as JSON, deltas as typed", async () => {
    useWorkspaceStore.setState({ modelMigrations: [MIGRATION] });
    render(<ModelMigrationClient />);

    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Export JSON" }));
    expect(exportMock.exportToJSON).toHaveBeenCalledTimes(1);
    const [data, filename] = exportMock.exportToJSON.mock.calls[0] as unknown as [
      ModelMigration,
      string,
    ];
    expect(filename).toBe("model-migration");
    expect(data).toEqual(MIGRATION);
    expect(JSON.parse(JSON.stringify(data))).toMatchObject({
      fromModel: "Model-A",
      toModel: "Model-B",
      evalDeltaPct: "+2.1",
      costDeltaPct: "-12.5",
    });
  });

  it("labels and names the CSV as the checklist it is", async () => {
    useWorkspaceStore.setState({ modelMigrations: [MIGRATION] });
    render(<ModelMigrationClient />);

    openMenu();
    expect(screen.queryByRole("menuitem", { name: "Export CSV" })).toBeNull();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Export checklist (CSV)" }));
    expect(exportMock.exportToCSV).toHaveBeenCalledWith(
      ["Step", "Done"],
      [
        ["Run eval suite on candidate model", "yes"],
        ["Canary roll to 1% traffic", "no"],
      ],
      "model-migration-checklist"
    );
  });

  it("exports the starter migration before anything is saved", async () => {
    render(<ModelMigrationClient />);

    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Export JSON" }));
    const [data] = exportMock.exportToJSON.mock.calls[0] as unknown as [ModelMigration];
    expect(data).toMatchObject({ fromModel: "", toModel: "", evalDeltaPct: "", costDeltaPct: "" });
    expect(data.steps.length).toBeGreaterThan(0);
  });
});

describe("ExportButton CSV item", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("keeps 'Export CSV' and the shared file name when a page names neither", async () => {
    render(<ExportButton filename="retro" csvData={{ headers: ["A"], rows: [["1"]] }} />);
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Export CSV" }));
    expect(exportMock.exportToCSV).toHaveBeenCalledWith(["A"], [["1"]], "retro");
  });
});
