import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { LS_INVITE_AI_SENDS, LS_RUN_INVITE_AI_SENDS } from "@/lib/site/workshop-disclosure";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WorkshopRun } from "@/lib/stores/workspace-types";

/**
 * A workshop run's header (P3.8 a2), beside Ask Amr for the question: the
 * line says what the run's input really holds (the structure, the "What
 * it's about" title and the number of people), never the card's "What it's
 * for" or "About the group" boxes, which a run doesn't have.
 */

const h = vi.hoisted(() => ({ inputs: [] as unknown[] }));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn() }),
}));
vi.mock("@/lib/ai/tasks/liberating-structures.lite", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ai/tasks/liberating-structures.lite")>();
  return {
    ...actual,
    lsInviteTask: {
      ...actual.lsInviteTask,
      fallback: (input: Parameters<typeof actual.lsInviteFallback>[0]) => {
        h.inputs.push(input);
        return actual.lsInviteFallback(input);
      },
    },
  };
});

import { toast } from "@/lib/utils/toast";
import { RunHeader } from "@/app/(tools)/liberating-structures/run-header";
import type { RunHandle } from "@/app/(tools)/liberating-structures/run-handle";
import { blankRun, readWorkshopRun } from "@/lib/liberating-structures/runs";

const ws = () => useWorkspaceStore.getState();
const row = (id: string) => readWorkshopRun((ws().workshopRuns ?? []).find((r) => r.id === id));

function handleFor(run: WorkshopRun): RunHandle {
  return {
    run,
    structureName: "Force Field",
    example: false,
    done: false,
    read: () => row(run.id),
    write: (fn) => {
      const cur = row(run.id);
      const next = cur && fn(cur, new Date().toISOString());
      if (!next) return { ok: false, message: null };
      ws().upsertWorkshopRun(next);
      return { ok: true, run: next };
    },
    log: () => {},
  };
}

async function mount() {
  const run = blankRun(
    "ws-force-field",
    { title: "Trunk-based work", people: 8 },
    "2026-12-01T09:00:00.000Z",
    "wsrun_head"
  )!;
  useWorkspaceStore.setState({ workshopRuns: [run] });
  render(
    <TooltipProvider>
      <LiveAnnouncerProvider>
        <RunHeader handle={handleFor(run)} />
      </LiveAnnouncerProvider>
    </TooltipProvider>
  );
  await act(async () => {
    await Promise.resolve();
  });
}

beforeEach(() => {
  h.inputs = [];
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe("a workshop run's question", () => {
  it("pins the run's AI line for owner approval, a whole sentence", () => {
    expect(LS_RUN_INVITE_AI_SENDS).toBe(
      "Sends the structure, what it's about and the number of people to the AI service. Leave out names."
    );
  });

  it("says what Ask Amr sends from a run: its own line, never the card's", async () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "1");
    await mount();
    expect(screen.getAllByText(LS_RUN_INVITE_AI_SENDS)).toHaveLength(1);
    expect(screen.queryByText(LS_INVITE_AI_SENDS)).toBeNull();
  });

  it("sends only the structure, the title and the number of people", async () => {
    await mount();
    // AI is off here: no line, and the button answers without it.
    expect(screen.queryByText(LS_RUN_INVITE_AI_SENDS)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Use the card's question" }));
    expect(h.inputs).toEqual([
      { structureId: "ws-force-field", goal: "Trunk-based work", context: "", people: 8 },
    ]);
  });

  it("keeps a question written over the suggestion since, on Undo", async () => {
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "Use the card's question" }));
    fireEvent.click((await screen.findAllByRole("button", { name: /^Use: / }))[0]);
    const last = vi.mocked(toast).mock.calls.at(-1) as unknown as [
      string,
      { action: { onClick: () => void } },
    ];
    expect(last[0]).toBe("Replaced the run's question");
    const field = document.getElementById(
      screen.getByLabelText("The question").id
    ) as HTMLInputElement;
    fireEvent.change(field, { target: { value: "What stops us merging daily?" } });
    fireEvent.blur(field);
    expect(row("wsrun_head")?.invite).toBe("What stops us merging daily?");
    act(() => last[1].action.onClick());
    expect(row("wsrun_head")?.invite).toBe("What stops us merging daily?");
    expect(toast).toHaveBeenLastCalledWith("Not undone: the run's question changed again since.", {
      kind: "warning",
    });
  });

  it("says nothing on Undo when the question it filled in was emptied again", async () => {
    await mount();
    expect(row("wsrun_head")?.invite).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: "Use the card's question" }));
    fireEvent.click((await screen.findAllByRole("button", { name: /^Use: / }))[0]);
    const last = vi.mocked(toast).mock.calls.at(-1) as unknown as [
      string,
      { action: { onClick: () => void } },
    ];
    expect(last[0]).toBe("Replaced the run's question");
    // Emptied by hand: as it was before.
    act(() =>
      useWorkspaceStore.setState((st) => ({
        workshopRuns: (st.workshopRuns ?? []).map((r) => ({ ...r, invite: undefined })),
      }))
    );
    vi.mocked(toast).mockClear();
    act(() => last[1].action.onClick());
    expect(row("wsrun_head")?.invite).toBeUndefined();
    expect(toast).not.toHaveBeenCalled();
  });
});

describe("a box whose words a run can't keep", () => {
  const type = (label: string, value: string) => {
    const box = screen.getByLabelText(label);
    fireEvent.change(box, { target: { value } });
    fireEvent.blur(box);
  };
  const shows = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value;

  it("says why and shows what is saved again", async () => {
    await mount();
    type("People", "99999");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "People: a whole number from 2 to 10,000. “99999” wasn't saved."
    );
    expect(shows("People")).toBe("8");
    type("What it's about", " ");
    expect(screen.getByRole("alert")).toHaveTextContent("the title can't be empty");
    expect(shows("What it's about")).toBe("Trunk-based work");
    // A year left half typed.
    type("Day", "0202-12-30");
    expect(screen.getByRole("alert")).toHaveTextContent("Day: check the year. It wasn't saved.");
    expect(shows("Day")).toBe("");
    expect(row("wsrun_head")).toMatchObject({ people: 8, title: "Trunk-based work" });
    expect(row("wsrun_head")?.date).toBeUndefined();
  });
});
