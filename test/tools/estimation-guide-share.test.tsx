import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * Estimation Guide's share link:
 *   - opening someone's link asks before it replaces words of your own, and
 *     can be undone (it used to write over every scale without a word);
 *   - a "~", ">" or emoji in the text no longer breaks the link, links sent
 *     before that load too, and a link that can't be read says so.
 */

const h = vi.hoisted(() => ({ undo: null as null | { label: string; revert: () => void } }));
const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), success: vi.fn(), error: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { EstimationGuideClient } from "@/app/(tools)/estimation-guide/estimation-guide-client";
import { useEstimationGuideStore, initialState } from "@/app/(tools)/estimation-guide/store";
import { replacesOwnWords } from "@/app/(tools)/estimation-guide/shared-guide";
import { EXAMPLE_NOTES } from "@/app/(tools)/estimation-guide/example";

const KEY = "agile-toolkit:estimation-guide";
const writeText = vi.fn<(text: string) => Promise<void>>(() => Promise.resolve());
const guide = () => useEstimationGuideStore.getState();

/** What the visitor had saved before they opened anything. */
function savedGuide(state: Partial<typeof initialState>) {
  localStorage.setItem(KEY, JSON.stringify({ state: { ...initialState, ...state }, version: 0 }));
}

/** Write `example` on the 1 card, press Share and hand back the link. */
async function shareWith(example: string): Promise<string> {
  savedGuide({ examples: { "Fibonacci:1": example } });
  const page = render(<EstimationGuideClient />);
  await waitFor(() => expect(screen.getAllByLabelText("Example")[0]).toHaveValue(example));
  writeText.mockClear();
  fireEvent.click(screen.getByRole("button", { name: "Share" }));
  await waitFor(() => expect(writeText).toHaveBeenCalled());
  page.unmount();
  localStorage.clear();
  useEstimationGuideStore.setState({ ...initialState });
  return writeText.mock.calls[0][0];
}

/** Open a link the way a browser does: the address first, then the page. */
async function open(url: string) {
  window.history.replaceState({}, "", new URL(url).pathname + new URL(url).search);
  const page = render(<EstimationGuideClient />);
  await act(async () => {
    await Promise.resolve();
  });
  return page;
}

beforeEach(() => {
  localStorage.clear();
  h.undo = null;
  toastSpy.mockReset();
  toastSpy.mockImplementation((label: string, opts?: { action?: { onClick: () => void } }) => {
    if (opts?.action) h.undo = { label, revert: opts.action.onClick };
  });
  toastSpy.error.mockReset();
  useEstimationGuideStore.setState({ ...initialState });
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
});
afterEach(() => window.history.replaceState({}, "", "/"));

describe("opening someone's estimation guide", () => {
  it("asks before it replaces your own words, and Undo brings them back", async () => {
    const link = await shareWith("Their example for 1");
    savedGuide({
      descriptions: { ...initialState.descriptions, "Fibonacci:8": "My own meaning of 8" },
      examples: { "Fibonacci:5": "My own example for 5" },
      referenceStoryIds: { "Fibonacci:3": ["mine"] },
    });
    await open(link);

    // Nothing changes until the visitor says so.
    expect(await screen.findByText("Replace your Estimation Guide?")).toBeInTheDocument();
    expect(guide().examples).toEqual({ "Fibonacci:5": "My own example for 5" });

    fireEvent.click(screen.getByRole("button", { name: "Replace" }));
    expect(guide().examples).toEqual({ "Fibonacci:1": "Their example for 1" });
    expect(guide().descriptions["Fibonacci:8"]).toBe(initialState.descriptions["Fibonacci:8"]);
    expect(window.location.search).toBe("");

    // A story pinned since is not part of the load, so Undo leaves it.
    act(() => useEstimationGuideStore.setState({ referenceStoryIds: { "Fibonacci:3": ["new"] } }));
    expect(h.undo?.label).toBe("Loaded shared estimation guide");
    act(() => h.undo!.revert());
    expect(guide().examples).toEqual({ "Fibonacci:5": "My own example for 5" });
    expect(guide().descriptions["Fibonacci:8"]).toBe("My own meaning of 8");
    expect(guide().referenceStoryIds).toEqual({ "Fibonacci:3": ["new"] });
  });

  it("keeps an example written since the guide was loaded, on Undo", async () => {
    const link = await shareWith("Their example for 1");
    savedGuide({ examples: { "Fibonacci:5": "My own example for 5" } });
    await open(link);
    fireEvent.click(await screen.findByRole("button", { name: "Replace" }));
    act(() =>
      useEstimationGuideStore.setState((s) => ({
        examples: { ...s.examples, "Fibonacci:3": "Written since" },
      }))
    );
    act(() => h.undo!.revert());
    expect(guide().examples).toEqual({
      "Fibonacci:3": "Written since",
      "Fibonacci:5": "My own example for 5",
    });
    expect(toastSpy).not.toHaveBeenCalledWith(expect.stringMatching(/^(Kept|Not undone)/), {
      kind: "warning",
    });
  });

  it("says so when a card the guide replaced was written again before its Undo", async () => {
    const link = await shareWith("Their example for 1");
    savedGuide({ examples: { "Fibonacci:1": "Mine for 1", "Fibonacci:5": "Mine for 5" } });
    await open(link);
    fireEvent.click(await screen.findByRole("button", { name: "Replace" }));
    act(() =>
      useEstimationGuideStore.setState((s) => ({
        examples: { ...s.examples, "Fibonacci:1": "Written since" },
      }))
    );
    act(() => h.undo!.revert());
    expect(guide().examples).toEqual({
      "Fibonacci:1": "Written since",
      "Fibonacci:5": "Mine for 5",
    });
    expect(toastSpy).toHaveBeenLastCalledWith("Kept what was changed on the guide since.", {
      kind: "warning",
    });
  });

  it("keeps your guide on Cancel, and a refresh doesn't ask again", async () => {
    const link = await shareWith("Their example for 1");
    savedGuide({ examples: { "Linear:5": "Mine, on a scale that isn't on screen" } });
    await open(link);
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(guide().examples).toEqual({ "Linear:5": "Mine, on a scale that isn't on screen" });
    expect(window.location.search).toBe("");
    expect(h.undo).toBeNull();
  });

  it("loads straight away, still with Undo, when there is nothing of yours to lose", async () => {
    const link = await shareWith("Their example for 1");
    await open(link);
    await waitFor(() => expect(guide().examples).toEqual({ "Fibonacci:1": "Their example for 1" }));
    expect(screen.queryByText("Replace your Estimation Guide?")).toBeNull();
    act(() => h.undo!.revert());
    expect(guide().examples).toEqual({});
  });

  it("counts only the visitor's own words as something to lose", () => {
    const shared = { descriptions: initialState.descriptions, examples: { "Fibonacci:1": "Hi" } };
    expect(replacesOwnWords(initialState, shared)).toBe(false);
    // The page's own example data, and words the link already holds.
    expect(
      replacesOwnWords(
        { ...initialState, examples: { "Fibonacci:1": "Hi", "Fibonacci:2": EXAMPLE_NOTES["2"] } },
        shared
      )
    ).toBe(false);
    // The same card, edited since the link was made.
    expect(
      replacesOwnWords({ ...initialState, examples: { "Fibonacci:1": "Hi, edited" } }, shared)
    ).toBe(true);
    // A link without meanings leaves yours alone.
    const ownMeaning = { descriptions: { "Fibonacci:8": "Mine" }, examples: {} };
    expect(replacesOwnWords(ownMeaning, shared)).toBe(true);
    expect(replacesOwnWords(ownMeaning, { examples: {} })).toBe(false);
  });
});

describe("what a share link can carry", () => {
  // Each of these puts a "+" in the base64, which an address reads as a space.
  const BREAKERS = ["~3 days", "About ~3 days", "Login > logout", "Split if > 5 days"];

  it.each([...BREAKERS, "Took us ~3 days", "تسجيل الدخول", "Login 🎉"])(
    "loads “%s” for the person who opens the link",
    async (text) => {
      await open(await shareWith(text));
      await waitFor(() => expect(guide().examples).toEqual({ "Fibonacci:1": text }));
      expect(toastSpy.error).not.toHaveBeenCalled();
    }
  );

  it("loads links that were sent before the fix", async () => {
    const link = (await shareWith("~3 days")).replace(/%2B/g, "+").replace(/%3D/g, "=");
    expect(link).toContain("+");
    await open(link);
    await waitFor(() => expect(guide().examples).toEqual({ "Fibonacci:1": "~3 days" }));
  });

  it.each([
    ["is cut short", "eyJzZWxl"],
    ["is far too long", "A".repeat(100_001)],
    ["holds something else", btoa("[1,2]")],
  ])("says so when the link %s, and leaves your guide alone", async (_what, state) => {
    savedGuide({ examples: { "Fibonacci:5": "Mine" } });
    await open(`http://localhost:3000/estimation-guide?state=${state}`);
    await waitFor(() =>
      expect(toastSpy.error).toHaveBeenCalledWith("Can't open this shared guide", expect.anything())
    );
    expect(guide().examples).toEqual({ "Fibonacci:5": "Mine" });
    expect(window.location.search).toBe("");
  });
});
