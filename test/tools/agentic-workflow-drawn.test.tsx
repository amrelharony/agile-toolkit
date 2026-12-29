/**
 * The line that joins a workflow's steps (agentic-workflow/flow-line.tsx): an
 * arrow only where one step leads to the next, a fallback beside the line and
 * not on it, and, once an agent has stored links, no arrow those don't back.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { AgenticWorkflowClient } from "@/app/(tools)/agentic-workflow/agentic-workflow-client";
import { flowOf } from "@/app/(tools)/agentic-workflow/flow-line";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { AgentNode } from "@/lib/stores/workspace-types";

const step = (id: string, kind: AgentNode["kind"] = "agent", next?: string[]) => ({
  id,
  kind,
  next,
});
/** Each row as "side? caught? down/tip", short enough to read as a picture. */
const drawn = (steps: Parameters<typeof flowOf>[0]) =>
  flowOf(steps).map(
    (p) =>
      `${p.side ? "beside " : ""}${p.caught ? "caught " : ""}${p.down ?? "end"}${p.tip ? ` > ${p.tip}` : ""}`
  );

describe("the line between the steps", () => {
  it("has nothing to join in an empty workflow or one step", () => {
    expect(drawn([])).toEqual([]);
    expect(drawn([step("1")])).toEqual(["end"]);
    expect(drawn([step("1", "fallback")])).toEqual(["beside end"]);
  });

  it("follows the list, and passes a fallback by", () => {
    expect(
      drawn([step("1"), step("2", "tool"), step("3", "fallback"), step("4", "branch")])
    ).toEqual(["flow > next", "flow", "beside caught flow > next", "end"]);
  });

  it("ends in dashes when only fallbacks are left, and starts at the first step that isn't one", () => {
    expect(
      drawn([step("1", "fallback"), step("2"), step("3", "fallback"), step("4", "fallback")])
    ).toEqual(["beside end", "spare", "beside caught spare", "beside caught end"]);
  });

  it("keeps to the stored links: forwards, backwards, and none between two rows", () => {
    expect(
      drawn([
        step("1", "agent", ["2", "3"]),
        step("2", "fallback"),
        step("3", "tool"),
        step("4", "human"),
        step("5", "agent", ["4"]),
        step("6", "fallback"),
      ])
    ).toEqual([
      "flow",
      "beside caught flow > next",
      "loose",
      "back > here",
      "end",
      // Nothing leads to it, so no dashed line does either.
      "beside end",
    ]);
  });

  it("reads links that have all been removed as no links", () => {
    expect(drawn([step("1", "agent", []), step("2", "agent", [])])).toEqual(["flow > next", "end"]);
  });

  it("keeps up with a long workflow", () => {
    const places = flowOf(Array.from({ length: 200 }, (_, i) => step(`${i}`)));
    expect(places).toHaveLength(200);
    expect(places.filter((p) => p.tip === "next")).toHaveLength(199);
  });
});

describe("the steps on the page", () => {
  beforeEach(() =>
    useWorkspaceStore.setState({
      agentWorkflows: [{ id: "w", name: "Refunds" }],
      agentNodes: (["agent", "tool", "human", "branch", "fallback"] as const).map((kind, i) => ({
        id: `${i}`,
        workflowId: "w",
        kind,
        label: `Step ${kind}`,
      })),
    })
  );

  it("each carry their own kind's picture beside its word", () => {
    render(<AgenticWorkflowClient />, { wrapper: TooltipProvider });
    const rows = screen.getAllByRole("listitem").filter((li) => li.closest("ol"));
    expect(rows.map((li) => li.querySelector("[data-ink]")?.getAttribute("data-ink"))).toEqual([
      "step-agent",
      "step-tool",
      "step-human",
      "step-branch",
      "step-fallback",
    ]);
    rows.forEach((li, i) =>
      expect(li.textContent).toContain(["agent", "tool", "human", "branch", "fallback"][i])
    );
    // The pictures say nothing of their own.
    rows.forEach((li) =>
      li.querySelectorAll("svg").forEach((svg) => expect(svg.closest("[aria-hidden]")).toBeTruthy())
    );
  });

  it("the kind is still chosen from a menu called Step kind", () => {
    render(<AgenticWorkflowClient />, { wrapper: TooltipProvider });
    expect(screen.getByRole("combobox", { name: "Step kind" })).toHaveTextContent(/^agent$/);
  });
});
