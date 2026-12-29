/** What the Prompt Registry draws: the trail to production and the trunk that joins a prompt's versions. */

import { beforeEach, describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { PromptRegistryClient } from "@/app/(tools)/prompt-registry/prompt-registry-client";
import { StatusTrail, stepOf } from "@/app/(tools)/prompt-registry/version-marks";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { PromptVersion } from "@/lib/stores/workspace-types";

type Status = PromptVersion["status"];
const saved = (name: string, version: string, status: string, evalScore?: number) =>
  ({
    id: `${name}-${version}`,
    name,
    version,
    status: status as Status,
    body: "Answer in one line.",
    evalScore,
  }) satisfies PromptVersion;

describe("Prompt Registry: the trail to production", () => {
  it("places each status, and one it doesn't know at the start", () => {
    expect((["draft", "review", "production", "wip"] as Status[]).map(stepOf)).toEqual([
      0, 1, 2, 0,
    ]);
  });

  it("reads out the status word alone, as it is saved", () => {
    for (const status of ["draft", "review", "production", "deprecated", "wip"] as Status[]) {
      const { container, unmount } = render(<StatusTrail status={status} />);
      expect(screen.getByText(status)).toBeInTheDocument();
      expect(container).toHaveTextContent(new RegExp(`^${status}$`));
      expect(container.querySelector(".ink-stamp") !== null).toBe(status === "deprecated");
      unmount();
    }
  });
});

describe("Prompt Registry: the versions of one prompt", () => {
  beforeEach(() => useWorkspaceStore.setState({ prompts: [], llmEvals: [] }));

  it("joins them on one trunk and leaves a prompt with one version off it", () => {
    useWorkspaceStore.setState({
      prompts: [
        saved("triage", "1.0.0", "production", 0.8),
        saved("alone", "1.0.0", "draft"),
        saved("triage", "1.2.0", "draft"),
        saved("triage", "1.1.0", "review"),
      ],
    });
    render(<PromptRegistryClient />, { wrapper: TooltipProvider });
    const stretches = (label: string) => {
      const row = screen.getByText(label).closest("li")!;
      return row.querySelectorAll("[data-trunk]").length;
    };
    // The newest hangs on below, the middle one both ways, the oldest above.
    expect(["triage@1.2.0", "triage@1.1.0", "triage@1.0.0", "alone@1.0.0"].map(stretches)).toEqual([
      1, 2, 1, 0,
    ]);
    const row = screen.getByText("triage@1.0.0").closest("li")!;
    expect(within(row).getByText("eval: 80%")).toBeInTheDocument();
    expect(row.querySelector<HTMLElement>(".meter-fill")!.style.width).toBe("80%");
  });
});
