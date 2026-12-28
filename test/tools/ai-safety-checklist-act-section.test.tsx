import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { registry } from "@/lib/actions/registry";
import { SECTIONS } from "@/lib/ai-safety/checklist";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/** AI-20 on the page: what a list from before reads, the box, and the export. */

const seen = vi.hoisted(() => ({
  prompts: [] as { prompt: string }[],
  csv: null as null | { headers: string[]; rows: string[][] },
  json: null as unknown,
}));

vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: ({ config }: { config: { prompts: { prompt: string }[] } }) => {
    seen.prompts = config.prompts;
    return null;
  },
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: (p: { csvData: NonNullable<typeof seen.csv>; jsonData: unknown }) => {
    seen.csv = p.csvData;
    seen.json = p.jsonData;
    return null;
  },
}));

import "@/lib/actions/tools/ai-safety-checklist";
import { AISafetyChecklistClient } from "@/app/(tools)/ai-safety-checklist/ai-safety-checklist-client";

const APPROVAL =
  "Paying, sending and deleting need a person's approval, checked by the system that does it";
const INJECTION =
  "Injected instructions, also through retrieved content, can't cause real harm (tested)";
const BOX = "Doesn't apply: this AI can't act or look anything up";

const added = [
  ...["output-checked", "checked-sources", "act-approval", "retrieval-access", "answers-sourced"],
  "injection-harm",
];
/** The items that were there before and mean the same now. */
const same19 = SECTIONS.flatMap((s) => s.items).filter((i) => !added.includes(i.id));
/** A list ticked in full before December 2026. */
const finished = {
  ...Object.fromEntries(same19.map((i) => [i.id, true])),
  "prompt-injection": true,
};
const list = () => useWorkspaceStore.getState().aiSafetyChecklists ?? [];
const save = (checks: Record<string, boolean>) =>
  useWorkspaceStore.setState({
    aiSafetyChecklists: [{ id: "aiSafetyChecklist:current", checks }],
  });
const agent = () =>
  registry
    .get("tool.ai_safety_checklist.list_state")!
    .handler({}, { userId: "u", source: "agent", squadProfileIds: [] } as never);

beforeEach(() => {
  seen.prompts = [];
  seen.csv = null;
  seen.json = null;
  useWorkspaceStore.setState({ aiSafetyChecklists: [], redTeamFindings: [], hallucinations: [] });
});

describe("AI Safety checklist: what the AI may do and look up (AI-20)", () => {
  it("a list finished earlier reads 19 of 25 and says what is new, with its ticks kept", async () => {
    expect(same19).toHaveLength(19);
    save(finished);
    render(<AISafetyChecklistClient />);
    expect(screen.getByText("Completion: 19/25 (76%)")).toBeInTheDocument();
    expect(
      screen.getByText(/^You ticked all 20 items this list used to have, and 5 were added since\./)
    ).toBeInTheDocument();
    for (const item of same19) {
      expect(screen.getByRole("checkbox", { name: item.text })).toHaveAttribute(
        "aria-checked",
        "true"
      );
    }
    for (const name of [INJECTION, APPROVAL]) {
      expect(screen.getByRole("checkbox", { name })).toHaveAttribute("aria-checked", "false");
    }
    expect(seen.json).toMatchObject({ checkedCount: 19, totalItems: 25 });
    expect(await agent()).toEqual(seen.json);

    // One more tick, and it still says what the rest is about.
    fireEvent.click(screen.getByRole("checkbox", { name: APPROVAL }));
    expect(screen.getByText("Completion: 20/25 (80%)")).toBeInTheDocument();
    expect(screen.getByText(/^You ticked all 20 items this list used to have/)).toBeVisible();
  }, 15_000);

  it("an old tick on the injection item isn't taken for the new claim, and says so", () => {
    save({ ...finished, rollback: false });
    render(<AISafetyChecklistClient />);
    expect(screen.getByText("Completion: 18/25 (72%)")).toBeInTheDocument();
    expect(
      screen.getByText(
        "The item on injected instructions now asks for more than “Prompt-injection tests passed (system prompt is robust)”, which you ticked, so it is open again."
      )
    ).toBeInTheDocument();
    expect(seen.csv!.rows.find((r) => r[1] === INJECTION)).toEqual([
      "Security",
      INJECTION,
      "no",
      "",
      "LLM01:2026 Prompt Injection",
    ]);
    expect(seen.prompts[0].prompt).toContain(`- [Security] ${INJECTION}`);
    fireEvent.click(screen.getByRole("checkbox", { name: INJECTION }));
    expect(screen.getByText("Completion: 19/25 (76%)")).toBeInTheDocument();
    expect(screen.queryByText(/so it is open again/)).toBeNull();
    // The old tick stays in the document, under its own id.
    expect(list()[0].checks).toMatchObject({ "prompt-injection": true, "injection-harm": true });
  }, 15_000);

  it("one box closes the two items for an AI that can't act or look anything up", () => {
    save(finished);
    render(<AISafetyChecklistClient />);
    fireEvent.click(screen.getByRole("checkbox", { name: BOX }));
    expect(screen.getByText("Completion: 19/23 (83%)")).toBeInTheDocument();
    expect(screen.getByText("These 2 items don't count while the box is ticked.")).toBeVisible();
    expect(screen.queryByRole("checkbox", { name: APPROVAL })).toBeNull();
    const done = seen.csv!.headers.indexOf("Done");
    expect(seen.csv!.rows.filter((r) => r[done] === "doesn't apply")).toHaveLength(2);
    // What every AI needs stays open, also one that only writes text.
    for (const name of [
      "Output is checked before it reaches a browser, a database or a command",
      "Models, data and plugins come from sources we checked",
      "Answers people act on show their source",
    ]) {
      expect(screen.getByRole("checkbox", { name })).toBeVisible();
    }

    fireEvent.click(screen.getByRole("checkbox", { name: BOX }));
    expect(screen.getByText("Completion: 19/25 (76%)")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: APPROVAL }));
    expect(list()[0].checks["act-approval"]).toBe(true);
  }, 15_000);

  it("the export names the OWASP risk each item is about", () => {
    render(<AISafetyChecklistClient />);
    const risk = seen.csv!.headers.indexOf("OWASP 2026 risk");
    const riskOf = (text: string) => seen.csv!.rows.find((r) => r[1] === text)![risk];
    expect(riskOf(APPROVAL)).toBe("LLM03:2026 Excessive Agency");
    expect(riskOf("Models, data and plugins come from sources we checked")).toBe(
      "LLM04:2026 Supply Chain; LLM05:2026 Data and Model Poisoning"
    );
    expect(new Set(seen.csv!.rows.flatMap((r) => r[risk].split("; ")).filter(Boolean)).size).toBe(
      10
    );
  });

  it("the AI review lists the new items, or that the team closed them", () => {
    render(<AISafetyChecklistClient />);
    expect(seen.prompts[0].prompt).toContain(
      "- [If the AI can act or look things up] Retrieval returns only what this user may see"
    );
    fireEvent.click(screen.getByRole("checkbox", { name: BOX }));
    expect(seen.prompts[0].prompt).not.toContain("Retrieval returns only");
    expect(seen.prompts[0].prompt).toContain(
      "The team marked “If the AI can act or look things up” as not applying to this feature."
    );
  });

  it("no other section has a box to close it", () => {
    render(<AISafetyChecklistClient />);
    expect(screen.getAllByRole("checkbox", { name: /^Doesn't apply/ })).toHaveLength(1);
  });
});
