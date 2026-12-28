import { describe, expect, it, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

const nav = vi.hoisted(() => ({
  router: { push: (() => {}) as (...args: unknown[]) => void } as {
    push: (...args: unknown[]) => void;
    prefetch?: (...args: unknown[]) => void;
  },
  /** The visitor's "Show all tools" switch. */
  showAll: false,
}));
vi.mock("next/navigation", () => ({ useRouter: () => nav.router }));
vi.mock("@/lib/tools/tool-prefs", () => ({
  useToolPrefs: () => ({ favorites: [], recent: [], showAllTools: nav.showAll }),
}));

import { CommandPalette } from "@/components/layout/command-palette";
import { getToolById } from "@/lib/constants/tools";
import { notifyRouteCommitted, registerNavigator } from "@/lib/motion/page-transition";
import { skipViewTransition } from "@/lib/motion/view-transition";
import {
  flush,
  installViewTransitions,
  removeViewTransitions,
} from "../motion/fake-view-transitions";

beforeAll(() => {
  // cmdk measures and scrolls items; jsdom implements neither.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => {};
});

beforeEach(() => {
  nav.router = { push: vi.fn(), prefetch: vi.fn() };
  nav.showAll = false;
});

afterEach(async () => {
  skipViewTransition();
  notifyRouteCommitted("/__test-end");
  await flush();
  cleanup();
  removeViewTransitions();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** The tool path of the highlighted option. */
function highlightedPath(): string {
  const option = screen
    .getAllByRole("option")
    .find((o) => o.getAttribute("aria-selected") === "true");
  expect(option, "an option is highlighted").toBeDefined();
  const id = option!.getAttribute("data-value")!.replace(/^pinned-/, "");
  return getToolById(id)!.path;
}

describe("CommandPalette", () => {
  it("has an accessible name", () => {
    render(<CommandPalette open onOpenChange={() => {}} />);
    expect(screen.getByRole("dialog", { name: "Search tools" })).toBeInTheDocument();
  });

  it("does not list categories that have no visible tools", () => {
    render(<CommandPalette open onOpenChange={() => {}} />);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).queryByText("Experimentation & A/B")).toBeNull();
    // Reteaming makes "Change Management" visible; no tool uses this one yet.
    expect(within(dialog).queryByText("GTM, Marketing & Sales")).toBeNull();
    expect(within(dialog).getByText("Ceremonies")).toBeInTheDocument();
  });

  it("starts each new query at its first match, at the top of the list", () => {
    const scrolledTo: string[] = [];
    vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(function (this: Element) {
      if (this.getAttribute("role") === "option") scrolledTo.push(this.getAttribute("data-value")!);
    });
    render(<CommandPalette open onOpenChange={() => {}} />);
    const input = screen.getByRole("combobox");
    const list = screen.getByRole("listbox");
    act(() => input.focus());
    // "re" puts Reteaming first, "ret" the Retro Board: the highlight follows, not the scroll.
    // A space changes no match, but cmdk highlights the first row again all the same.
    for (const query of ["re", "ret", "retr", "retro", "retro ", "ret", "re"]) {
      list.scrollTop = 200;
      scrolledTo.length = 0;
      fireEvent.change(input, { target: { value: query } });
      const first = screen.getAllByRole("option")[0];
      expect(first.getAttribute("aria-selected"), query).toBe("true");
      expect(list.scrollTop, query).toBe(0);
      expect(new Set([...scrolledTo, first.getAttribute("data-value")]).size, query).toBe(1);
    }
  });

  it("ranks tools for task-style queries", () => {
    render(<CommandPalette open onOpenChange={() => {}} />);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "daily scrum" } });
    const options = screen.getAllByRole("option").map((o) => o.textContent ?? "");
    expect(options[0]).toMatch(/Standup/);
  });
});

// D03 / S03 / SYS-06: a tool's own name lost first place, to a neighbour that
// tied with it or, with Show all off, to every everyday hit listed above the
// "More tools" group; Enter then opened that other tool.
describe("a tool named outright", () => {
  /** Types `text` a key at a time, as a person does. */
  async function typeQuery(text: string) {
    const box = screen.getByRole("combobox");
    for (let i = 1; i <= text.length; i++) {
      fireEvent.change(box, { target: { value: text.slice(0, i) } });
      await act(async () => {});
    }
  }

  const rows = () => screen.getAllByRole("option");

  it.each([
    ["Squad Health Check", "health-check", false],
    ["Squad Health Check", "health-check", true],
    ["Dependency Map", "dependency-map", false],
    ["Sprint Metrics", "sprint-metrics", false],
    ["Team Time", "team-time", false],
    ["A/B Calculator", "ab-calculator", true],
    ["A/B Calculator", "ab-calculator", false],
    ["Agentic Workflow Designer", "agentic-workflow", false],
    ["SLO & Error Budget Builder", "slo-builder", false],
    ["wsjf", "wsjf", false],
    // An alias: with Show all off these led with Agile at Work and opened /comics.
    ["A/B", "ab-calculator", false],
    ["a/b", "ab-calculator", false],
    ["a b", "ab-calculator", false],
    ["AB", "ab-calculator", false],
    ["A/B", "ab-calculator", true],
  ])("Enter on %j opens %s (Show all %s)", async (query, id, showAll) => {
    nav.showAll = showAll;
    const onOpenChange = vi.fn();
    render(<CommandPalette open onOpenChange={onOpenChange} />);
    await typeQuery(query);
    expect(rows()[0]).toHaveAttribute("data-value", id);
    expect(rows()[0]).toHaveAttribute("aria-selected", "true");
    // Listed once.
    expect(rows().filter((r) => r.getAttribute("data-value") === id)).toHaveLength(1);
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });
    await act(async () => {});
    expect(nav.router.push).toHaveBeenCalledWith(getToolById(id)!.path, { scroll: true });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("marks a shelved tool it lifts out of the More tools group, and only that one", async () => {
    render(<CommandPalette open onOpenChange={() => {}} />);
    await typeQuery("Agentic Workflow Designer");
    const best = screen.getByRole("group", { name: "Best matches" });
    const first = within(best).getAllByRole("option")[0];
    expect(first).toHaveAttribute("data-value", "agentic-workflow");
    expect(within(first).getByText("More tools")).toBeInTheDocument();
    for (const row of within(best).getAllByRole("option").slice(1)) {
      expect(within(row).queryByText("More tools")).toBeNull();
    }
    const shelf = screen.queryByRole("group", { name: "More tools (off the main navigation)" });
    if (shelf) {
      expect(
        within(shelf)
          .queryAllByRole("option")
          .map((o) => o.getAttribute("data-value"))
      ).not.toContain("agentic-workflow");
    }
  });

  it("adds no mark with Show all on", async () => {
    nav.showAll = true;
    render(<CommandPalette open onOpenChange={() => {}} />);
    await typeQuery("Agentic Workflow Designer");
    expect(rows()[0]).toHaveAttribute("data-value", "agentic-workflow");
    expect(screen.queryByText("More tools")).toBeNull();
  });

  it("keeps shelved hits in their own group for any other query", async () => {
    render(<CommandPalette open onOpenChange={() => {}} />);
    // Its top hit, but not its whole name ("agentic workflow" would be its id).
    await typeQuery("workflow designer");
    const best = screen.getByRole("group", { name: "Best matches" });
    const shelf = screen.getByRole("group", { name: "More tools (off the main navigation)" });
    expect(
      within(best)
        .getAllByRole("option")
        .map((o) => o.getAttribute("data-value"))
    ).not.toContain("agentic-workflow");
    expect(
      within(shelf)
        .getAllByRole("option")
        .map((o) => o.getAttribute("data-value"))
    ).toContain("agentic-workflow");
    expect(screen.queryByText("More tools")).toBeNull();
  });
});

describe("picking a tool", () => {
  it("still calls the router's push when no transition is possible, and closes", () => {
    const onOpenChange = vi.fn();
    render(<CommandPalette open onOpenChange={onOpenChange} />);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "daily scrum" } });
    fireEvent.click(screen.getAllByRole("option")[0]);
    expect(nav.router.push).toHaveBeenCalledWith(getToolById("standup")!.path, { scroll: true });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("cross-fades through the registered navigator when it can", async () => {
    const { start } = installViewTransitions();
    const navigator = { push: vi.fn(), replace: vi.fn() };
    const unregister = registerNavigator(navigator);
    try {
      render(<CommandPalette open onOpenChange={() => {}} />);
      fireEvent.change(screen.getByRole("combobox"), { target: { value: "daily scrum" } });
      fireEvent.click(screen.getAllByRole("option")[0]);
      expect(start).toHaveBeenCalledTimes(1);
      await flush();
      expect(navigator.push).toHaveBeenCalledWith(getToolById("standup")!.path, { scroll: true });
      expect(nav.router.push).not.toHaveBeenCalled();
    } finally {
      unregister();
    }
  });
});

describe("loading the highlighted tool ahead", () => {
  it("prefetches it once, with kind auto, after it stays highlighted", async () => {
    vi.useFakeTimers();
    render(<CommandPalette open onOpenChange={() => {}} />);
    await act(async () => {});
    const first = highlightedPath();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(149);
    });
    expect(nav.router.prefetch).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(nav.router.prefetch).toHaveBeenCalledTimes(1);
    expect(nav.router.prefetch).toHaveBeenCalledWith(first, { kind: "auto" });

    // Arrowing on and back: the next tool once, the first not again.
    const box = screen.getByRole("combobox");
    fireEvent.keyDown(box, { key: "ArrowDown" });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    const second = highlightedPath();
    expect(second).not.toBe(first);
    fireEvent.keyDown(box, { key: "ArrowUp" });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(highlightedPath()).toBe(first);
    const calls = vi.mocked(nav.router.prefetch!).mock.calls;
    expect(calls.map((c) => c[0])).toEqual([first, second]);
    // Never a bare call (Next defaults that to full) and never full.
    for (const call of calls) expect(call[1]).toEqual({ kind: "auto" });
  });

  it("skips rows passed over quickly", async () => {
    vi.useFakeTimers();
    render(<CommandPalette open onOpenChange={() => {}} />);
    await act(async () => {});
    const box = screen.getByRole("combobox");
    for (let i = 0; i < 4; i++) {
      fireEvent.keyDown(box, { key: "ArrowDown" });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(50);
      });
    }
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(vi.mocked(nav.router.prefetch!).mock.calls.map((c) => c[0])).toEqual([
      highlightedPath(),
    ]);
  });

  it("throws nothing and logs nothing with a router that has no prefetch", async () => {
    vi.useFakeTimers();
    nav.router = { push: vi.fn() };
    const errors = vi.spyOn(console, "error");
    render(<CommandPalette open onOpenChange={() => {}} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(errors).not.toHaveBeenCalled();
  });

  it("prefetches nothing once closed, even for a row highlighted just before", async () => {
    vi.useFakeTimers();
    const { rerender } = render(<CommandPalette open onOpenChange={() => {}} />);
    await act(async () => {});
    // Highlighted, then closed before the delay is up.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    rerender(<CommandPalette open={false} onOpenChange={() => {}} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(nav.router.prefetch).not.toHaveBeenCalled();
  });
});

describe("reopening the finder", () => {
  it("highlights the first row again, not the one left highlighted", async () => {
    vi.useFakeTimers();
    const { rerender } = render(<CommandPalette open onOpenChange={() => {}} />);
    await act(async () => {});
    const options = () => screen.getAllByRole("option");
    expect(options()[0]).toHaveAttribute("aria-selected", "true");
    const first = highlightedPath();
    const box = screen.getByRole("combobox");
    for (let i = 0; i < 3; i++) fireEvent.keyDown(box, { key: "ArrowDown" });
    const left = highlightedPath();
    expect(left).not.toBe(first);

    rerender(<CommandPalette open={false} onOpenChange={() => {}} />);
    await act(async () => {});
    vi.mocked(nav.router.prefetch!).mockClear();
    rerender(<CommandPalette open onOpenChange={() => {}} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });

    expect(options()[0]).toHaveAttribute("aria-selected", "true");
    expect(highlightedPath()).toBe(first);
    // Only the first row loads ahead; the old row is not fetched again.
    expect(vi.mocked(nav.router.prefetch!).mock.calls).toEqual([[first, { kind: "auto" }]]);
  });

  it("clears the query too", async () => {
    const { rerender } = render(<CommandPalette open onOpenChange={() => {}} />);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "daily scrum" } });
    rerender(<CommandPalette open={false} onOpenChange={() => {}} />);
    rerender(<CommandPalette open onOpenChange={() => {}} />);
    await act(async () => {});
    expect(screen.getByRole("combobox")).toHaveValue("");
    expect(screen.getAllByRole("option")[0]).toHaveAttribute("aria-selected", "true");
  });
});
