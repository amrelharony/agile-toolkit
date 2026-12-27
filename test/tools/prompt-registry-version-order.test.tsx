import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * Prompt Registry lists the newest version first. "v10.0.0" was read as
 * version 0, so versions written with a v came in the wrong order on the
 * page, and Amr's list_state, which had its own copy of the sort, named an
 * old draft as the latest. Both now read one rule (lib/prompt-registry/versions).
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
import type { PromptVersion } from "@/lib/stores/workspace-types";
import "@/lib/actions/tools/prompt-registry";

const saved = (...versions: string[]) =>
  useWorkspaceStore.setState({
    prompts: versions.map(
      (version): PromptVersion => ({
        id: version,
        name: "Support",
        version,
        body: "Help.",
        status: "draft",
      })
    ),
  });
const onPage = () => screen.getAllByText(/^Support@/).map((el) => el.textContent);
const listState = async () =>
  (await registry
    .get("tool.prompt_registry.list_state")!
    .handler({}, { userId: "u", source: "agent", squadProfileIds: [] })) as {
    groups: { versions: PromptVersion[]; latestDraftVersion: PromptVersion | null }[];
  };

beforeEach(() => useWorkspaceStore.setState({ prompts: [] }));

describe("Prompt Registry: newest version first", () => {
  it.each([
    {
      saved: ["v1.0.0", "v2.0.0", "v10.0.0", "v3.1.0"],
      first: ["v10.0.0", "v3.1.0", "v2.0.0", "v1.0.0"],
    },
    // With and without the v, and written other ways.
    { saved: ["2.0.0", "v1.9", "V1.10", "v 3"], first: ["v 3", "2.0.0", "V1.10", "v1.9"] },
    { saved: ["1.9.0", "1.10.0", "1.2.3"], first: ["1.10.0", "1.9.0", "1.2.3"] },
  ])("$saved", async ({ saved: versions, first }) => {
    saved(...versions);
    render(<PromptRegistryClient />);
    expect(onPage()).toEqual(first.map((v) => `Support@${v}`));

    const [group] = (await listState()).groups;
    expect(group.versions.map((p) => p.version)).toEqual(first);
    expect(group.latestDraftVersion?.version).toBe(first[0]);
  });
});
