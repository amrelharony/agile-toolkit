import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { AdkarInitiative } from "@/lib/stores/workspace-types";
import { ENTITY_ROW_MAX_BYTES } from "@/lib/stores/workspace-types";
import { ADKAR_DOC_ID, ADKAR_LEGACY_KEY, ADKAR_MOVED_KEY, ADKAR_TOO_BIG } from "@/lib/adkar/model";
import { CHANGE_CURVE_STAGES, CURVE_LABEL, WHAT_HELPS } from "@/lib/adkar/curve";
import { LEAN_TEMPLATES } from "@/lib/adkar/lean-templates";

/**
 * ADKAR's lenses (the tools plan's phase 3, P3.10) on the page: each card's
 * tab row (ADKAR first, then Kotter check, Lean Change and Change curve,
 * each loaded when opened); the Kotter steps; Lean Change's stages with
 * Undo; the curve's "Where are they now?"; Ask the group's one round card
 * above the initiatives, saved from counted slips to the stored document
 * (never the example), held whatever tab shows, refused when its group has
 * gone; the example, which no round asks; and Ask Amr's answer without AI.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/lib/data/use-legacy-migration-mode", () => ({ useLegacyMigrationMode: () => "off" }));
const logs = vi.hoisted(() => [] as { action: string; payload?: Record<string, unknown> }[]);
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({
    log: (action: string, payload?: Record<string, unknown>) => logs.push({ action, payload }),
  }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown }: { markdown?: string }) => (
    <pre data-testid="export-markdown">{markdown}</pre>
  ),
}));
vi.mock("@/app/(tools)/adkar/charts", () => ({ AdkarStageFunnelChart: () => null }));

import { AdkarTool } from "@/app/(tools)/adkar/adkar-client";
import { buildExample } from "@/app/(tools)/adkar/example";
import { adkarToMarkdown } from "@/app/(tools)/adkar/markdown";

const TODAY = "2026-11-30";
const NAME = "Trunk-based development";
/** The round card and the vote kit load on first use: a cold load can pass the default second. */
const CARD_LOAD = { timeout: 5000 };

const initiative = (extra: Partial<AdkarInitiative> = {}): AdkarInitiative => ({
  id: "i1",
  name: NAME,
  startDate: "2026-09-01",
  currentStage: "desire",
  stageHistory: [
    { stage: "awareness", enteredAt: "2026-09-01" },
    { stage: "desire", enteredAt: "2026-09-21" },
  ],
  groups: [{ id: "g1", name: "Support", scores: { awareness: 4, desire: 2 } }],
  ...extra,
});

const ws = () => useWorkspaceStore.getState();
const stored = () => ws().adkarDocs?.find((d) => d.id === ADKAR_DOC_ID);
const first = () => stored()?.initiatives[0];
const seed = (initiatives: AdkarInitiative[]) =>
  useWorkspaceStore.setState({
    adkarDocs: [{ id: ADKAR_DOC_ID, initiatives }],
    teamMembers: [],
  });

const renderPage = () =>
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <AdkarTool />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );

const openTab = async (label: string, name = NAME) => {
  fireEvent.mouseDown(screen.getByRole("tab", { name: `${label} for ${name}` }), { button: 0 });
  fireEvent.click(screen.getByRole("tab", { name: `${label} for ${name}` }));
};

/** Click Undo on the newest toast. */
const undoLast = () => {
  const call = toastSpy.mock.calls.at(-1);
  const opts = call?.[1] as { action?: { onClick: () => void } } | undefined;
  expect(opts?.action).toBeTruthy();
  act(() => opts?.action?.onClick());
};

/** Type the slips' counts, in stage order, and save. */
const countSlips = async (totals: number[]) => {
  const form = await screen.findByRole("form", { name: /Count the slips/ }, CARD_LOAD);
  CHANGE_CURVE_STAGES.forEach((s, k) => {
    fireEvent.change(within(form).getByLabelText(`People who picked it: ${CURVE_LABEL[s]}`), {
      target: { value: String(totals[k]) },
    });
  });
  fireEvent.click(within(form).getByRole("button", { name: "Save round" }));
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 30, 9, 0, 0));
  toastSpy.mockReset();
  logs.length = 0;
  window.localStorage.removeItem(ADKAR_LEGACY_KEY);
  window.localStorage.removeItem(ADKAR_MOVED_KEY);
  seed([initiative()]);
});

afterEach(() => {
  vi.useRealTimers();
  useWorkspaceStore.setState({ adkarDocs: [], teamMembers: [] });
});

describe("the tabs", () => {
  it("open on ADKAR, as before, with the three lenses beside it", () => {
    renderPage();
    const tabs = screen.getAllByRole("tab").map((t) => t.getAttribute("aria-label"));
    expect(tabs).toEqual([
      `ADKAR for ${NAME}`,
      `Kotter check for ${NAME}`,
      `Lean Change for ${NAME}`,
      `Change curve for ${NAME}`,
    ]);
    expect(screen.getByRole("tab", { name: `ADKAR for ${NAME}` })).toHaveAttribute(
      "aria-selected",
      "true"
    );
    expect(screen.getByText(/Stage 2 of 5:/)).toBeInTheDocument();
  });
});

describe("Kotter check", () => {
  it("sets a step, says the first gap and logs the step and status only", async () => {
    renderPage();
    await openTab("Kotter check");
    const group = await screen.findByRole("radiogroup", {
      name: `People see why it can't wait (${NAME})`,
    });
    expect(
      screen.getByText("0 of 8 done. First gap: People see why it can't wait")
    ).toBeInTheDocument();
    fireEvent.click(within(group).getByRole("radio", { name: "Done" }));
    expect(first()?.kotter?.urgency).toEqual({ status: "done", on: TODAY });
    expect(
      screen.getByText("1 of 8 done. First gap: A group with enough pull leads it")
    ).toBeInTheDocument();
    expect(logs).toEqual([
      { action: "kotter_step_set", payload: { step: "urgency", status: "done" } },
    ]);
    // A note saves when the field is left.
    const note = screen.getByLabelText(`Note on “People see why it can't wait” for ${NAME}`);
    fireEvent.change(note, { target: { value: "Shown at the review" } });
    fireEvent.blur(note);
    expect(first()?.kotter?.urgency?.note).toBe("Shown at the review");
    expect(screen.getByRole("link", { name: "About the 8 steps" })).toHaveAttribute(
      "href",
      "https://www.kotterinc.com/methodology/8-steps/"
    );
  });
});

describe("Lean Change", () => {
  it("never cuts an emoji in half in the words for a long insight", async () => {
    const text = `${"a".repeat(58)}🎉 and more`;
    seed([
      initiative({
        leanChange: { insights: [{ id: "x1", text }], options: [], experiments: [] },
      }),
    ]);
    renderPage();
    await openTab("Lean Change");
    fireEvent.click(await screen.findByRole("button", { name: /^Delete the insight/ }));
    expect(toastSpy.mock.calls.at(-1)?.[0]).toBe(`Deleted the insight “${"a".repeat(58)}…”`);
  });

  it("adds an experiment, moves it through the stages and deletes it with Undo", async () => {
    renderPage();
    await openTab("Lean Change");
    fireEvent.change(await screen.findByRole("textbox", { name: /^Experiment/ }), {
      target: { value: "Flags on billing" },
    });
    fireEvent.change(screen.getByLabelText(/^What we expect/), {
      target: { value: "Rollbacks take minutes" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add experiment" }));
    const e = first()?.leanChange?.experiments[0];
    expect(e).toMatchObject({
      text: "Flags on billing",
      expect: "Rollbacks take minutes",
      stage: "prepare",
    });
    const stages = screen.getByRole("radiogroup", { name: "Stage of “Flags on billing”" });
    fireEvent.click(within(stages).getByRole("radio", { name: "Trying it" }));
    expect(first()?.leanChange?.experiments[0]).toMatchObject({
      stage: "introduce",
      startedOn: TODAY,
    });
    fireEvent.click(within(stages).getByRole("radio", { name: "Looking back" }));
    fireEvent.click(
      within(screen.getByRole("radiogroup", { name: "Decision on “Flags on billing”" })).getByRole(
        "radio",
        { name: "Keep" }
      )
    );
    expect(first()?.leanChange?.experiments[0].decision).toBe("keep");
    fireEvent.click(
      screen.getByRole("button", { name: "Delete the experiment “Flags on billing”" })
    );
    expect(first()?.leanChange?.experiments).toEqual([]);
    undoLast();
    expect(first()?.leanChange?.experiments.map((x) => x.text)).toEqual(["Flags on billing"]);
    expect(logs.map((l) => [l.action, l.payload])).toEqual([
      ["lean_item_added", { kind: "experiment" }],
      ["experiment_moved", { stage: "introduce" }],
      ["experiment_moved", { stage: "review" }],
      ["lean_item_removed", { kind: "experiment" }],
    ]);
  });

  it("refuses a repeated option inline, nothing saved", async () => {
    seed([
      initiative({
        leanChange: {
          insights: [],
          options: [{ id: "o1", text: "One service first" }],
          experiments: [],
        },
      }),
    ]);
    renderPage();
    await openTab("Lean Change");
    fireEvent.change(await screen.findByRole("textbox", { name: /^Option/ }), {
      target: { value: "one SERVICE first" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add option" }));
    expect(screen.getByText("That option is already on the list.")).toBeInTheDocument();
    expect(first()?.leanChange?.options).toHaveLength(1);
  });

  it("suggests without AI from our templates, and adds what is kept with Undo", async () => {
    renderPage();
    await openTab("Lean Change");
    fireEvent.click(await screen.findByRole("button", { name: /Suggest without AI/ }));
    expect(await screen.findByText("Options and experiments to try")).toBeInTheDocument();
    // Desire is Support's barrier: its option comes first.
    const option = LEAN_TEMPLATES.barrier.desire[0].text;
    expect(screen.getByText(`Option: ${option}`)).toBeInTheDocument();
    expect(screen.getByText("Suggested without AI. Check before you add.")).toBeInTheDocument();
    // The AI line shows only while the button would send.
    expect(screen.queryByText(/Ask Amr sends the change's name/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: `Add: Option: ${option}` }));
    expect(first()?.leanChange?.options.map((o) => o.text)).toEqual([option]);
    expect(logs).toContainEqual({
      action: "lean_items_drafted",
      payload: { source: "fallback", count: 1 },
    });
    undoLast();
    expect(first()?.leanChange?.options ?? []).toEqual([]);
  });

  describe("on a document too big to grow", () => {
    // A second change whose description alone passes what a row holds.
    const filler = (): AdkarInitiative => ({
      id: "i2",
      name: "Filler",
      startDate: "2026-09-01",
      currentStage: "awareness",
      stageHistory: [{ stage: "awareness", enteredAt: "2026-09-01" }],
      description: "界".repeat(Math.ceil(ENTITY_ROW_MAX_BYTES / 3)),
    });

    it("keeps the typed insight when the add is refused", async () => {
      seed([initiative(), filler()]);
      renderPage();
      await openTab("Lean Change");
      const field = await screen.findByRole("textbox", { name: /^Insight/ });
      fireEvent.change(field, { target: { value: "Support worries about incidents" } });
      fireEvent.click(screen.getByRole("button", { name: "Add insight" }));
      expect(first()?.leanChange).toBeUndefined();
      expect(screen.getByRole("alert")).toHaveTextContent(ADKAR_TOO_BIG);
      expect(field).toHaveValue("Support worries about incidents");
      expect(logs).toEqual([]);
    });

    it("shows no Added toast and keeps the suggestion when accepting is refused", async () => {
      seed([initiative(), filler()]);
      renderPage();
      await openTab("Lean Change");
      fireEvent.click(await screen.findByRole("button", { name: /Suggest without AI/ }));
      const option = LEAN_TEMPLATES.barrier.desire[0].text;
      fireEvent.click(await screen.findByRole("button", { name: `Add: Option: ${option}` }));
      expect(first()?.leanChange).toBeUndefined();
      expect(toastSpy.mock.calls.map((c) => c[0])).not.toContain("Added the suggestion");
      expect(screen.getByRole("button", { name: `Add: Option: ${option}` })).toBeInTheDocument();
      expect(screen.getByRole("alert")).toHaveTextContent(ADKAR_TOO_BIG);
      expect(logs).toEqual([]);
    });
  });
});

describe("Change curve", () => {
  it("records where a group is now, with what helps, and logs the stage only", async () => {
    renderPage();
    await openTab("Change curve");
    const select = await screen.findByLabelText("Where are they now? (Support)");
    fireEvent.change(select, { target: { value: "low" } });
    fireEvent.click(screen.getByRole("button", { name: "Add reading for Support" }));
    expect(first()?.groups?.[0].curve).toEqual([
      expect.objectContaining({ stage: "low", on: TODAY, source: "typed" }),
    ]);
    expect(screen.getByText(WHAT_HELPS.low)).toBeInTheDocument();
    expect(screen.getByText(/Now: Low point on 30 Nov 2026/)).toBeInTheDocument();
    expect(logs).toEqual([{ action: "curve_set", payload: { stage: "low" } }]);
    // Nothing picked: it says so, nothing saved.
    fireEvent.click(screen.getByRole("button", { name: "Add reading for Support" }));
    expect(screen.getByText("Pick where they are.")).toBeInTheDocument();
    expect(first()?.groups?.[0].curve).toHaveLength(1);
  });

  it("refuses inline a back-dated reading the 24 kept ones would push out, keeping the form", async () => {
    const curve = Array.from({ length: 24 }, (_, k) => ({
      id: `r${k}`,
      stage: "trying" as const,
      on: `2025-12-${String(k + 2).padStart(2, "0")}`,
      source: "typed" as const,
    }));
    seed([initiative({ groups: [{ id: "g1", name: "Support", scores: {}, curve }] })]);
    renderPage();
    await openTab("Change curve");
    const select = await screen.findByLabelText("Where are they now? (Support)");
    fireEvent.change(select, { target: { value: "low" } });
    fireEvent.change(screen.getByLabelText("On (Support)"), { target: { value: "2025-12-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Add reading for Support" }));
    expect(
      screen.getByText(
        "This group already keeps 24 later readings, so one from that day wouldn't be kept."
      )
    ).toBeInTheDocument();
    expect(first()?.groups?.[0].curve?.map((r) => r.id)).toEqual(curve.map((r) => r.id));
    expect(logs).toEqual([]);
    // The form keeps what was picked, so the day can be changed.
    expect(select).toHaveValue("low");
    expect(screen.getByLabelText("On (Support)")).toHaveValue("2025-12-01");
  });
});

describe("Ask the group", () => {
  it("opens one card above the initiatives and saves counted slips to the stored group", async () => {
    renderPage();
    await openTab("Change curve");
    fireEvent.click(await screen.findByRole("button", { name: "Ask the group: Support" }));
    expect(
      await screen.findByRole("heading", { name: "Ask the group: Support" }, CARD_LOAD)
    ).toBeInTheDocument();
    // Live rooms are off here: the card offers the slips only, and never
    // says that people answer on their phones.
    expect(
      screen.getByText(
        "Collect paper slips, so nobody's answer is seen, count them, then type the totals here."
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/on their own phone\./)).toBeNull();
    // The snapshot holds after the card's tab goes back to ADKAR.
    await openTab("ADKAR");
    expect(screen.queryByLabelText("Where are they now? (Support)")).toBeNull();
    await countSlips([0, 1, 3, 1, 0, 0, 0]);
    expect(first()?.groups?.[0].curve).toEqual([
      expect.objectContaining({
        stage: "frustrated",
        source: "room",
        counts: [0, 1, 3, 1, 0, 0, 0],
        answers: 5,
        on: TODAY,
      }),
    ]);
    expect(logs).toContainEqual({
      action: "curve_collected",
      payload: { stage: "frustrated", answers: 5 },
    });
    undoLast();
    expect(first()?.groups?.[0].curve ?? []).toEqual([]);
  });

  it("holds the round back once the asked group is deleted, and offers it again after Undo", async () => {
    renderPage();
    await openTab("Change curve");
    fireEvent.click(await screen.findByRole("button", { name: "Ask the group: Support" }));
    await screen.findByRole("heading", { name: "Ask the group: Support" }, CARD_LOAD);
    await screen.findByRole("form", { name: /^Count the slips/ }, CARD_LOAD);
    await openTab("ADKAR");
    fireEvent.click(screen.getByRole("button", { name: `Delete the group Support from ${NAME}` }));
    expect(first()?.groups).toEqual([]);
    // No way to collect answers for a group that's gone: the card says why.
    expect(
      screen.getByText("That group was removed. Close this and ask another group.")
    ).toBeInTheDocument();
    expect(screen.queryByRole("form", { name: /^Count the slips/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Save round" })).toBeNull();
    expect(screen.queryByText(/^Collect paper slips/)).toBeNull();
    undoLast();
    expect(first()?.groups?.map((g) => g.id)).toEqual(["g1"]);
    await countSlips([0, 0, 0, 5, 0, 0, 0]);
    expect(first()?.groups?.[0].curve).toEqual([
      expect.objectContaining({ stage: "low", source: "room" }),
    ]);
  });

  it("holds the round back once the asked group's initiative is deleted", async () => {
    renderPage();
    await openTab("Change curve");
    fireEvent.click(await screen.findByRole("button", { name: "Ask the group: Support" }));
    await screen.findByRole("form", { name: /^Count the slips/ }, CARD_LOAD);
    fireEvent.click(screen.getByRole("button", { name: `Delete ${NAME}` }));
    expect(
      screen.getByText("That initiative was removed. Close this and ask another group.")
    ).toBeInTheDocument();
    expect(screen.queryByRole("form", { name: /^Count the slips/ })).toBeNull();
  });

  it("saves to the stored document, never the example, while the example shows", async () => {
    renderPage();
    await openTab("Change curve");
    fireEvent.click(await screen.findByRole("button", { name: "Ask the group: Support" }));
    await screen.findByRole("heading", { name: "Ask the group: Support" }, CARD_LOAD);
    // The list empties (the card stays), the example comes in, and Undo puts the change back.
    fireEvent.click(screen.getByRole("button", { name: `Delete ${NAME}` }));
    const deleteToast = toastSpy.mock.calls.length - 1;
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    expect(screen.getByText(/^Example: three changes/)).toBeInTheDocument();
    const opts = toastSpy.mock.calls[deleteToast]?.[1] as { action?: { onClick: () => void } };
    act(() => opts.action?.onClick());
    expect(first()?.id).toBe("i1");
    await countSlips([0, 0, 0, 0, 5, 0, 0]);
    expect(first()?.groups?.[0].curve).toEqual([
      expect.objectContaining({ stage: "trying", source: "room" }),
    ]);
    expect(stored()?.initiatives.map((i) => i.id)).toEqual(["i1"]);
  });

  it("can't ask a group from the example", async () => {
    useWorkspaceStore.setState({ adkarDocs: [] });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    await openTab("Change curve", "Trunk-based development");
    expect(await screen.findByText("Clear the example to ask a real group.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ask the group: Support" })).toBeDisabled();
  });
});

describe("the example and the export", () => {
  it("shows a Kotter check, Lean Change and a curve, all example ids, nothing saved or logged", async () => {
    const ex = buildExample(new Date(2026, 10, 30));
    const trunk = ex.doc.initiatives[0];
    const ids = [
      ...(trunk.leanChange?.insights ?? []),
      ...(trunk.leanChange?.options ?? []),
      ...(trunk.leanChange?.experiments ?? []),
      ...(trunk.groups ?? []).flatMap((g) => g.curve ?? []),
    ].map((x) => x.id);
    expect(ids.length).toBe(10);
    for (const id of ids) expect(id.startsWith("example-")).toBe(true);
    useWorkspaceStore.setState({ adkarDocs: [] });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    await openTab("Kotter check");
    expect(
      await screen.findByText("3 of 8 done. First gap: Many people want to help")
    ).toBeInTheDocument();
    await openTab("Lean Change");
    expect(await screen.findByText(/Past its look-back day/)).toBeInTheDocument();
    expect(ws().adkarDocs).toEqual([]);
    expect(logs).toEqual([]);
  });

  it("exports each lens under its initiative, today's lines unchanged", () => {
    const ex = buildExample(new Date(2026, 10, 30));
    const md = adkarToMarkdown(ex.doc.initiatives, TODAY);
    expect(md).toContain("### Kotter check");
    expect(md).toContain("3 of 8 done. First gap: Many people want to help");
    expect(md).toContain("- Many people want to help: Partly (Two teams said yes, Support hasn't)");
    expect(md).toContain("### Lean Change");
    expect(md).toContain(
      "| Experiment | What we expect | Stage | Look back on | What we learned | Decision |"
    );
    expect(md).toMatch(
      /\| Feature flags on the billing service for two weeks \| [^|]+ \| Looking back \|/
    );
    expect(md).toContain("### Change curve: Support");
    expect(md).toContain(": Frustrated (6 answers)");
    expect(md).toContain("# ADKAR change initiatives");
  });
});

describe("the card's own words", () => {
  it("names no raw stage key on the page", async () => {
    seed([
      initiative({
        groups: [
          {
            id: "g1",
            name: "Support",
            scores: {},
            curve: [{ id: "c1", stage: "resisting", on: "2026-11-01", source: "typed" }],
          },
        ],
      }),
    ]);
    renderPage();
    await openTab("Change curve");
    await screen.findByText(/Now: Pushing back/);
    await waitFor(() => expect(document.body.textContent).not.toMatch(/\bresisting\b/));
  });
});
