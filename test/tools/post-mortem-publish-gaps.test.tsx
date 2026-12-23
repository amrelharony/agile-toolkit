import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import type { PostMortem } from "@/lib/stores/workspace-types";

/**
 * Post-mortem: a published post-mortem that lacks a summary, contributing
 * factors or action items says so on the page, from the rule the agent's
 * set_status answers with (lib/post-mortem/readiness). Publishing it is still
 * allowed; drafts and complete ones carry no note.
 */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import { PostMortemClient } from "@/app/(tools)/post-mortem/post-mortem-client";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import "@/lib/actions/tools/post-mortem";

const pm = (id: string, patch: Partial<PostMortem>): PostMortem => ({
  id,
  title: id,
  incidentDate: "2026-12-01",
  status: "published",
  publishedAt: "2026-12-02T10:00:00.000Z",
  contributingFactors: [],
  timeline: [],
  actions: [],
  ...patch,
});

function seed(postmortems: PostMortem[]) {
  useWorkspaceStore.setState({
    postMortemLogs: [{ id: "postMortem:current", postmortems }],
  });
}

beforeEach(() => seed([]));

describe("Post-mortem: what a published one lacks", () => {
  it("notes the gaps of a published post-mortem, and none on a draft or a complete one", () => {
    seed([
      pm("Empty one", {}),
      pm("Half one", { summary: "Checkout failed.", contributingFactors: ["Retry storm"] }),
      pm("Draft one", { status: "draft", publishedAt: undefined }),
      pm("Complete one", {
        summary: "Checkout failed.",
        contributingFactors: ["Retry storm"],
        actions: [{ id: "a1", text: "Add backoff", status: "open" }],
      }),
    ]);
    render(<PostMortemClient />);
    expect(
      screen.getByText("Published without a summary, contributing factors or action items.")
    ).toBeInTheDocument();
    expect(screen.getByText("Published without action items.")).toBeInTheDocument();
    expect(screen.getAllByText(/^Published without/)).toHaveLength(2);
  });

  it("says what the agent's set_status answers for the same post-mortem", async () => {
    seed([pm("Agent one", { status: "draft", publishedAt: undefined, summary: "Short." })]);
    const action = registry.get("tool.post_mortem.set_status")!;
    const r = (await action.handler(
      action.paramsSchema.parse({ postmortemId: "Agent one", status: "published" }),
      { userId: "u", source: "agent", squadProfileIds: [] }
    )) as { gaps: string[] };
    expect(r.gaps).toEqual(["factors", "actions"]);
    render(<PostMortemClient />);
    expect(
      screen.getByText("Published without contributing factors or action items.")
    ).toBeInTheDocument();
  });
});
