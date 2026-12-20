import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import type { PromptVersion } from "@/lib/stores/workspace-types";

/**
 * Prompt Registry: versions saved under the same name@version before Save
 * draft refused that (audit E18/T087) are kept and flagged as copies, and
 * each card's Status, Publish and Remove say which copy they act on. They
 * used to read "Publish Greeting@1.0.0" on both cards, so a screen reader
 * user couldn't tell the two apart.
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
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { nameVersionCopies } from "@/lib/prompt-registry/versions";

const draft = (id: string, name: string, version: string, body: string): PromptVersion => ({
  id,
  name,
  version,
  body,
  status: "draft",
});

/** The accessible names of every card's Status, Publish and Remove controls. */
const controlNames = () =>
  [...screen.getAllByRole("button"), ...screen.getAllByRole("combobox")]
    .map((el) => el.getAttribute("aria-label") ?? "")
    .filter((n) => /^(Status for|Publish|Remove) /.test(n));

beforeEach(() => {
  useWorkspaceStore.setState({
    prompts: [
      draft("g1", "Greeting", "1.0.0", "Friendly"),
      draft("b1", "Billing", "2.1.0", "Plain"),
      draft("g2", "Greeting", "1.0.0", "Brief"),
    ],
  });
});

describe("Prompt Registry: versions sharing a name@version", () => {
  it("are kept, their controls named apart, and flagged as copies", () => {
    render(<PromptRegistryClient />);
    const names = controlNames();
    expect(names).toHaveLength(9);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual(
      expect.arrayContaining([
        "Status for Greeting@1.0.0, copy 1 of 2",
        "Publish Greeting@1.0.0, copy 1 of 2",
        "Remove Greeting@1.0.0, copy 1 of 2",
        "Status for Greeting@1.0.0, copy 2 of 2",
        "Publish Greeting@1.0.0, copy 2 of 2",
        "Remove Greeting@1.0.0, copy 2 of 2",
        // A version with a label of its own is named as before.
        "Status for Billing@2.1.0",
        "Publish Billing@2.1.0",
        "Remove Billing@2.1.0",
      ])
    );

    expect(useWorkspaceStore.getState().prompts).toHaveLength(3);
    expect(screen.getByText("copy 1 of 2")).toBeInTheDocument();
    expect(screen.getByText("copy 2 of 2")).toBeInTheDocument();
    // Copies can still arrive (two devices saving offline, then syncing),
    // so the note doesn't say they all date from before the rule.
    expect(
      screen.getByText(
        "2 versions share their name@version with another. They are marked as copies below and nothing was removed: keep one of each and remove the rest, or save a body again under a new version."
      )
    ).toBeInTheDocument();
  });

  it("each control acts on its own copy, and the flag goes once one is left", () => {
    render(<PromptRegistryClient />);
    fireEvent.click(screen.getByRole("button", { name: "Publish Greeting@1.0.0, copy 2 of 2" }));
    const byId = () =>
      Object.fromEntries((useWorkspaceStore.getState().prompts ?? []).map((p) => [p.id, p.status]));
    expect(byId()).toEqual({ g1: "draft", b1: "draft", g2: "production" });

    fireEvent.click(screen.getByRole("button", { name: "Remove Greeting@1.0.0, copy 1 of 2" }));
    expect(Object.keys(byId())).toEqual(["b1", "g2"]);
    expect(screen.queryByText(/copy \d of \d/)).not.toBeInTheDocument();
    expect(screen.queryByText(/share their name@version/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove Greeting@1.0.0" })).toBeInTheDocument();
  });

  it("matches labels as the save rule does, trimmed", () => {
    const copies = nameVersionCopies([
      draft("a", "Greeting", "1.0.0", "x"),
      draft("b", "Greeting ", " 1.0.0", "y"),
      draft("c", "Greeting", "1.0.1", "z"),
    ]);
    expect(Object.fromEntries(copies)).toEqual({
      a: { copy: 1, of: 2 },
      b: { copy: 2, of: 2 },
    });
  });
});
