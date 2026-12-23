import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * Audit V3 FLOW-02, on the page where it happens: Example Mapping's "Add to
 * backlog" on a map just under the synced row cap. The map's link write
 * would grow it past the cap and is refused (patchMap), but the send used
 * to make the story anyway, report "Added to the backlog" with Undo, and
 * leave the story unlinked, so a second click made a duplicate. Now no
 * story is left, no success shows, and the button stays for a retry.
 *
 * Real page, undoable(), sendHandoff, backlog-story route and store; only
 * the toast UI is a spy. The map is legal (6 rules x 10 examples, each
 * Given/When/Then within its 1000-character cap) and sits just under the
 * row cap.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(
    vi.fn(() => "toast-id"),
    { dismiss: vi.fn(), error: vi.fn(), success: vi.fn(), info: vi.fn() }
  )
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/lib/celebrate/cheer", () => ({ cheer: () => {} }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/example-mapping",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ title, children }: { title: string; children: ReactNode }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));

import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { ENTITY_ROW_MAX_BYTES, type ExampleMap } from "@/lib/stores/workspace-types";
import { readMap } from "@/lib/example-mapping/model";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { ExampleMappingClient } from "@/app/(tools)/example-mapping/example-mapping-client";

const ws = () => useWorkspaceStore.getState();
const stored = () => (ws().exampleMaps ?? []).find((m) => m.id === "exmap_big");

// A 3-byte UTF-8 character, as a team writing in Chinese or Japanese would type.
const CJK = "水";

/** A legal map holding `total` CJK characters, filled field by field (each <= 1000). */
function bigMap(total: number): ExampleMap {
  const rules = Array.from({ length: 6 }, (_, r) => ({ id: `r${r}`, text: `Rule ${r}` }));
  const examples = [] as ExampleMap["examples"];
  let left = total;
  const take = () => {
    const n = Math.max(1, Math.min(1000, left));
    left -= n;
    return CJK.repeat(n);
  };
  for (let r = 0; r < 6; r++) {
    for (let e = 0; e < 10; e++) {
      examples.push({
        id: `e${r}_${e}`,
        ruleId: `r${r}`,
        text: `Example ${r}.${e}`,
        given: take(),
        when: take(),
        then: take(),
      });
    }
  }
  return {
    id: "exmap_big",
    title: "Pay with a saved card",
    rules,
    examples,
    questions: [],
    timeboxMinutes: 25,
    createdAt: "2026-11-20T09:00:00.000Z",
    updatedAt: "2026-11-20T09:00:00.000Z",
  };
}

/** A map whose stored (readMap) form sits 30-60 bytes under the row cap. */
function nearCapMap(): ExampleMap {
  let lo = 0;
  let hi = 180_000;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (jsonBytes(readMap(bigMap(mid))) <= ENTITY_ROW_MAX_BYTES - 30) lo = mid;
    else hi = mid - 1;
  }
  const m = bigMap(lo);
  const room = ENTITY_ROW_MAX_BYTES - jsonBytes(readMap(m));
  if (room < 30 || room > 60) throw new Error(`could not tune the map to the cap (room ${room})`);
  return m;
}

const renderPage = () =>
  render(
    <TooltipProvider>
      <LiveAnnouncerProvider>
        <ExampleMappingClient />
      </LiveAnnouncerProvider>
    </TooltipProvider>
  );

beforeEach(() => {
  toastSpy.mockClear();
  toastSpy.error.mockClear();
  window.history.replaceState(null, "", "/example-mapping");
  vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "");
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  useWorkspaceStore.setState({ exampleMaps: [], stories: [] });
});

describe("Example Mapping: Add to backlog at the row cap (FLOW-02)", () => {
  it("(control) a small map: Add to backlog makes one story and links the map", () => {
    useWorkspaceStore.setState({
      exampleMaps: [{ ...bigMap(10), examples: [], rules: [{ id: "r0", text: "Rule 0" }] }],
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Add to backlog" }));
    expect(ws().stories).toHaveLength(1);
    expect(stored()?.storyId).toBe(ws().stories[0].id);
    expect(toastSpy).toHaveBeenCalledTimes(1);
    expect(toastSpy.error).not.toHaveBeenCalled();
  });

  it("leaves no unlinked story and claims no success when the map can't hold the link", () => {
    useWorkspaceStore.setState({ exampleMaps: [nearCapMap()] });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Add to backlog" }));

    expect(ws().stories).toHaveLength(0);
    expect(stored()?.storyId).toBeUndefined();
    expect(toastSpy).not.toHaveBeenCalled();
    expect(toastSpy.error).toHaveBeenCalledWith(
      "Couldn't send “Pay with a saved card”",
      expect.objectContaining({ description: expect.stringMatching(/nothing was made/) })
    );
    expect(screen.queryByText(/Added .* to the backlog/)).toBeNull();
    expect(screen.queryByText(/is already in the backlog/)).toBeNull();

    // The button stays; a second click still makes no story.
    fireEvent.click(screen.getByRole("button", { name: "Add to backlog" }));
    expect(ws().stories).toHaveLength(0);
  });
});
