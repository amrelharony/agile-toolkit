import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ComponentProps, ReactNode } from "react";
import AiRunPanel from "@/components/shared/ai-run-panel";
import { registry } from "@/lib/actions/registry";
import { useLlmStore } from "@/lib/stores/llm-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Hallucination } from "@/lib/stores/workspace-types";

/**
 * AI-16: Reproduce filled Actual with the new answer even when the wrong one
 * was already pasted there, with nothing to bring it back. An incident could
 * be saved with a right answer as its evidence. The pasted answer stays now,
 * and the rerun is kept beside it.
 */

const seen = vi.hoisted(() => ({
  onResult: null as null | ((r: { text: string; prompt: string }) => void),
  prompt: "",
  panel: null as null | object,
  call: vi.fn(async () => ({ inputTokens: 1, outputTokens: 1 })),
  csv: null as null | { headers: string[]; rows: string[][] },
  toasts: [] as { message: string; undo?: () => void }[],
}));

// AiRunPanel and the charts load with next/dynamic: keep what the panel gets.
vi.mock("next/dynamic", () => ({
  default: () => (props: { prompt?: string; onResult?: typeof seen.onResult }) => {
    if (props.onResult)
      Object.assign(seen, { onResult: props.onResult, prompt: props.prompt, panel: props });
    return null;
  },
}));
vi.mock("@/lib/llm/use-active-llm", () => ({
  useActiveLlm: () => ({ isReady: true, provider: "openai", model: "gpt-4.1" }),
}));
// What a provider would get; nothing leaves the machine.
vi.mock("@/lib/llm/registry", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/llm/registry")>()),
  getAdapter: async () => ({ call: seen.call }),
}));
vi.mock("@/lib/utils/toast", () => {
  const push = (message: string, o?: { action?: { onClick: () => void } }) =>
    seen.toasts.push({ message, undo: o?.action?.onClick });
  return { toast: Object.assign(push, { success: push, error: push }) };
});
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: () => null,
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ csvData }: { csvData: NonNullable<typeof seen.csv> }) => {
    seen.csv = csvData;
    return null;
  },
}));

import "@/lib/actions/workspace";
import { HallucinationLogClient } from "@/app/(tools)/hallucination-log/hallucination-log-client";

const QUESTION = "How long do I have to return a laptop?";
const WRONG = "You can return it within 365 days.";
const RIGHT = "Our return window is 30 days.";

const field = (label: string) => screen.getByLabelText(label) as HTMLTextAreaElement;
const type = (label: string, value: string) =>
  fireEvent.change(field(label), { target: { value } });
const ACTUAL = "Actual response (the bad output)";
const INPUT = "Input (what was sent to the model)";
/** The panel's answer to `prompt`, the input as it is now unless another is given. */
const rerun = (text: string, prompt = seen.prompt) => act(() => seen.onResult!({ text, prompt }));
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const saved = () => useWorkspaceStore.getState().hallucinations ?? [];

/** The form with the question, the pasted answer and the panel open. */
function start(actual = WRONG) {
  render(<HallucinationLogClient />);
  type(INPUT, QUESTION);
  if (actual) type(ACTUAL, actual);
  press("Reproduce with BYOK");
}

beforeEach(() => {
  seen.onResult = null;
  seen.csv = null;
  seen.toasts = [];
  useWorkspaceStore.setState({ hallucinations: [] });
});

describe("Hallucination Log: a rerun is kept beside the pasted answer (AI-16)", () => {
  it("saves both answers, with what the person said about the rerun", () => {
    start();
    rerun(`  ${RIGHT}\n`);
    expect(field(ACTUAL).value).toBe(WRONG);
    const block = screen.getByRole("group", { name: "Rerun" });
    expect(block).toHaveTextContent(`Rerun with gpt-4.1: “${RIGHT}”`);
    expect(block).toHaveTextContent("a right answer here doesn't show that the problem is fixed");
    // Said beside the button, not in a toast.
    expect(screen.getByRole("status")).toHaveTextContent(
      "Your answer stays. The rerun is under it."
    );
    expect(seen.toasts).toEqual([]);
    fireEvent.click(within(block).getByRole("radio", { name: "Right this time" }));
    press("Log incident");

    expect(saved()).toHaveLength(1);
    expect(saved()[0]).toMatchObject({
      input: QUESTION,
      actual: WRONG,
      rerun: { text: RIGHT, model: "gpt-4.1", result: "right-this-time" },
    });
    expect(Object.keys(saved()[0].rerun!).sort()).toEqual(["at", "model", "result", "text"]);

    // The log and the CSV show both, and the next incident starts without it.
    expect(screen.getByText(/gpt-4\.1 \(right this time\):/).parentElement).toHaveTextContent(
      RIGHT
    );
    expect(screen.getByText("Out:").parentElement).toHaveTextContent(WRONG);
    const at = (name: string) => seen.csv!.rows[0][seen.csv!.headers.indexOf(name)];
    expect([at("Actual"), at("Rerun"), at("Rerun result")]).toEqual([
      WRONG,
      RIGHT,
      "Right this time",
    ]);
    expect(screen.queryByRole("group", { name: "Rerun" })).toBeNull();
  });

  it("asks the model the input and nothing else, as the card says", async () => {
    start();
    rerun(RIGHT);
    expect(screen.getByRole("group", { name: "Rerun" })).toHaveTextContent(
      "The rerun had only your input, without your assistant's own instructions and sources"
    );
    cleanup();
    useLlmStore.setState({
      providers: { openai: { apiKey: "placeholder-not-a-key", model: "gpt-4.1" } },
    });
    render(<AiRunPanel {...(seen.panel as ComponentProps<typeof AiRunPanel>)} />);
    press("Run");
    await waitFor(() =>
      expect(seen.call).toHaveBeenCalledWith(
        expect.objectContaining({ prompt: QUESTION, system: undefined }),
        expect.anything(),
        expect.anything()
      )
    );
    useLlmStore.setState({ providers: {} });
  });

  it("fills an empty Actual, as before", () => {
    start("");
    rerun(WRONG);
    expect(field(ACTUAL).value).toBe(WRONG);
    expect(screen.queryByRole("group", { name: "Rerun" })).toBeNull();
    press("Log incident");
    expect(saved()[0].actual).toBe(WRONG);
    expect(saved()[0].rerun).toBeUndefined();
  });

  it("an empty reply changes nothing", () => {
    start();
    rerun("  \n ");
    expect(field(ACTUAL).value).toBe(WRONG);
    expect(screen.queryByRole("group", { name: "Rerun" })).toBeNull();
    expect(seen.toasts.map((t) => t.message)).toEqual(["Provider returned an empty response"]);
  });

  it("Use this answer instead can be undone, but not over text typed since", () => {
    start();
    rerun(RIGHT);
    press("Use this answer instead");
    expect(field(ACTUAL).value).toBe(RIGHT);
    expect(screen.queryByRole("group", { name: "Rerun" })).toBeNull();
    act(() => seen.toasts[seen.toasts.length - 1].undo!());
    expect(field(ACTUAL).value).toBe(WRONG);
    expect(screen.getByRole("group", { name: "Rerun" })).toHaveTextContent(RIGHT);

    press("Use this answer instead");
    type(ACTUAL, "Something else");
    act(() => seen.toasts[seen.toasts.length - 1].undo!());
    expect(field(ACTUAL).value).toBe("Something else");
  });

  it.each([
    ["a key leaves the keyboard on the answer it filled in, at its start", true],
    ["a tap doesn't, as that would open a phone's keyboard", false],
  ])("Use this answer instead: %s", async (_, byKeyboard) => {
    // jsdom can't tell whether the browser shows the focus ring.
    const matches = Element.prototype.matches;
    const ring = vi.spyOn(Element.prototype, "matches").mockImplementation(function (
      this: Element,
      s: string
    ) {
      return s === ":focus-visible" ? byKeyboard : matches.call(this, s);
    });
    start();
    rerun(RIGHT);
    screen.getByRole("button", { name: "Use this answer instead" }).focus();
    press("Use this answer instead");
    await act(() => new Promise((done) => requestAnimationFrame(() => done(undefined))));
    ring.mockRestore();
    expect(document.activeElement === field(ACTUAL)).toBe(byKeyboard);
    if (byKeyboard) expect(field(ACTUAL)).toHaveProperty("selectionStart", 0);
  });

  it("a rerun of an input that changed since is neither shown nor saved", () => {
    start();
    rerun(RIGHT);
    type(INPUT, "How long do I have to return a phone?");
    expect(screen.queryByRole("group", { name: "Rerun" })).toBeNull();
    type(INPUT, QUESTION);
    expect(screen.getByRole("group", { name: "Rerun" })).toBeInTheDocument();
    type(INPUT, "How long do I have to return a phone?");
    press("Log incident");
    expect(saved()[0].rerun).toBeUndefined();
  });

  it("doesn't use the answer to an input that was edited while it came in", () => {
    start();
    expect(screen.getByRole("status")).toHaveTextContent("Fills “Actual” if it’s empty.");
    const asked = seen.prompt;
    type(INPUT, "How long do I have to return a phone?");
    rerun(RIGHT, asked);
    expect(screen.queryByRole("group", { name: "Rerun" })).toBeNull();
    expect(field(ACTUAL).value).toBe(WRONG);
    expect(screen.getByRole("status")).toHaveTextContent(
      "The last rerun was for another input, so it isn’t used here."
    );
    // Nor does it fill an empty Actual.
    type(ACTUAL, "");
    rerun(RIGHT, asked);
    expect(field(ACTUAL).value).toBe("");
    // Back at the question it answers, it shows.
    type(INPUT, QUESTION);
    expect(screen.getByRole("group", { name: "Rerun" })).toHaveTextContent(RIGHT);
  });

  it("an older incident without a rerun loads as it was", () => {
    const old: Hallucination = {
      id: "h1",
      input: QUESTION,
      actual: WRONG,
      severity: "high",
      loggedAt: "2026-12-01T10:00:00.000Z",
    };
    useWorkspaceStore.setState({ hallucinations: [old] });
    render(<HallucinationLogClient />);
    expect(screen.queryByText(/^Rerun/)).toBeNull();
    expect(saved()).toEqual([old]);
  });

  it("an agent's edit keeps the rerun on the incident", async () => {
    const row: Hallucination = {
      id: "h1",
      input: QUESTION,
      actual: WRONG,
      rerun: { text: RIGHT, at: "2026-12-22T10:00:00.000Z", result: "still-wrong" },
      severity: "high",
      loggedAt: "2026-12-01T10:00:00.000Z",
    };
    useWorkspaceStore.setState({ hallucinations: [row] });
    await registry
      .get("workspace.hallucination.update")!
      .handler(
        { id: "h1", patch: { severity: "low" } } as never,
        { userId: "u", source: "agent", squadProfileIds: [] } as never
      );
    expect(saved()[0].severity).toBe("low");
    expect(saved()[0].rerun).toEqual(row.rerun);
  });
});
