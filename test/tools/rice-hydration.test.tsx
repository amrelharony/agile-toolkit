import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import { screen, within } from "@testing-library/react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { BacklogItem, PrioritizationItem } from "@/lib/stores/workspace-types";

/**
 * The form starts on the reach period of the last row scored, which only the
 * browser knows. Drawn in the first render, it differed from the server's
 * HTML: with "per week" remembered, the question about who comes was an
 * element the server never sent, and React threw the whole page away and
 * drew it again. The remembered period now lands right after.
 */

vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));

import { RiceScoringClient } from "@/app/(tools)/rice-scoring/rice-scoring-client";

const weeklyRow = {
  id: "r1",
  title: "Saved before",
  framework: "rice",
  score: 5200,
  status: "todo",
  updatedAt: "2026-12-20T10:00:00.000Z",
  fields: { reach: 1000, reachPeriod: "week", impact: 1, confidence: 80, effort: 2 },
} as unknown as PrioritizationItem;

let unmount: (() => void) | undefined;

beforeEach(() => {
  localStorage.clear();
  useWorkspaceStore.setState({ backlogItems: [], prioritizations: [] });
});
afterEach(() => {
  act(() => unmount?.());
  unmount = undefined;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

/** The page as the server sends it, then opened in a browser with `rows` saved. */
async function open(rows: PrioritizationItem[], items: BacklogItem[] = []) {
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  const container = document.createElement("div");
  document.body.appendChild(container);
  container.innerHTML = renderToString(<RiceScoringClient />);
  logged.mockClear();
  useWorkspaceStore.setState({ prioritizations: rows, backlogItems: items });
  const redrawn: unknown[] = [];
  await act(async () => {
    const root = hydrateRoot(container, <RiceScoringClient />, {
      onRecoverableError: (e) => redrawn.push(e),
    });
    unmount = () => root.unmount();
  });
  const mismatches = logged.mock.calls.filter((c) => /did not match|hydrat/i.test(c.join(" ")));
  return { redrawn, mismatches };
}

const checked = (group: string) =>
  within(screen.getByRole("radiogroup", { name: group })).getByRole("radio", { checked: true });

describe("RICE Scoring opened with saved rows", () => {
  it("matches the server's page, then starts on the period used last", async () => {
    const { redrawn, mismatches } = await open([weeklyRow]);
    expect(redrawn).toEqual([]);
    expect(mismatches).toEqual([]);
    expect(checked("Reach period")).toHaveTextContent("per week");
    expect(screen.getByRole("radiogroup", { name: "Who comes each week?" })).toBeInTheDocument();
  });

  it("leaves a form that a link has filled as the link filled it", async () => {
    window.history.replaceState(null, "", "/rice-scoring?backlogItem=b1");
    const item = { id: "b1", name: "Search", reach: 5000, reachPeriod: "quarter" };
    const { redrawn } = await open([weeklyRow], [item as unknown as BacklogItem]);
    window.history.replaceState(null, "", "/");
    expect(redrawn).toEqual([]);
    expect(screen.getByRole("textbox", { name: /Initiative title/ })).toHaveValue("Search");
    expect(checked("Reach period")).toHaveTextContent("per quarter");
  });

  it("starts on a quarter with nothing saved", async () => {
    const { redrawn, mismatches } = await open([]);
    expect(redrawn).toEqual([]);
    expect(mismatches).toEqual([]);
    expect(checked("Reach period")).toHaveTextContent("per quarter");
  });
});
