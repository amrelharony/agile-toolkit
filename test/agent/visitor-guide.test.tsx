import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";

const h = vi.hoisted(() => ({
  pathname: "/",
  announce: vi.fn(),
  realAnnouncer: false,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => h.pathname,
}));
// The app's one announcer, unless a test asks for the real provider.
vi.mock("@/components/a11y/live-announcer", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/components/a11y/live-announcer")>();
  return {
    ...real,
    useAnnounce: () => (h.realAnnouncer ? real.useAnnounce() : h.announce),
  };
});

import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import {
  RESULTS_CAP,
  SEARCH_ANNOUNCE_MS,
  SHRUG_AFTER_MS,
  VisitorGuide,
  matchCountNote,
  summaryLead,
} from "@/components/agent/mascot/visitor-guide";
import { useMascotStore } from "@/lib/agent/mascot/store";
import { searchTools } from "@/lib/search/tool-search";
import { JOBS } from "@/lib/constants/jobs";

const search = () => screen.getByLabelText("What do you need to do?") as HTMLInputElement;
const type = (value: string) => fireEvent.change(search(), { target: { value } });
const results = () => screen.getByRole("list", { name: "Matching tools" });

describe("VisitorGuide", () => {
  beforeEach(() => {
    h.pathname = "/";
    h.announce.mockClear();
    h.realAnnouncer = false;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("the search", () => {
    it("is a labelled search form whose field says Search on a phone keyboard", () => {
      render(<VisitorGuide />);
      const form = screen.getByRole("search", { name: "Find a tool" });
      expect(form.tagName).toBe("FORM");
      expect(form).toContainElement(search());
      expect(search()).toHaveAttribute("type", "search");
      expect(search()).toHaveAttribute("enterkeyhint", "search");
      // The label is lettered: a section label, not an Amr balloon.
      const label = screen.getByText("What do you need to do?");
      expect(label.tagName).toBe("LABEL");
      expect(label).toHaveClass("font-display");
      expect(label.closest(".balloon")).toBeNull();
    });

    it("Enter moves focus to the first result", () => {
      render(<VisitorGuide />);
      search().focus();
      type("retrospective");
      const submitted = fireEvent.submit(screen.getByRole("search"));
      // The page never reloads.
      expect(submitted).toBe(false);
      const first = within(results()).getAllByRole("link")[0];
      expect(first).toHaveAttribute("href", "/retro");
      expect(first).toHaveFocus();
    });

    it("Enter with no match keeps focus in the box to try again", () => {
      render(<VisitorGuide />);
      search().focus();
      type("zzqx");
      expect(fireEvent.submit(screen.getByRole("search"))).toBe(false);
      expect(search()).toHaveFocus();
      expect(search()).toHaveValue("zzqx");
    });

    it("Enter on an empty search does nothing", () => {
      render(<VisitorGuide />);
      search().focus();
      expect(fireEvent.submit(screen.getByRole("search"))).toBe(false);
      expect(search()).toHaveFocus();
    });

    it("reads the count out once typing has stopped for 450 ms", () => {
      vi.useFakeTimers();
      render(<VisitorGuide />);
      type("effo");
      act(() => vi.advanceTimersByTime(SEARCH_ANNOUNCE_MS - 100));
      // Still typing: the wait starts again.
      type("effort");
      act(() => vi.advanceTimersByTime(SEARCH_ANNOUNCE_MS - 1));
      expect(h.announce).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(1));
      // Under the cap, so the list shows every match and the count is exact.
      const count = within(results()).getAllByRole("link").length;
      expect(searchTools("effort", 50)).toHaveLength(count);
      expect(count).toBeLessThan(RESULTS_CAP);
      expect(h.announce).toHaveBeenCalledTimes(1);
      expect(h.announce).toHaveBeenCalledWith(matchCountNote(count, "effort"));
      expect(matchCountNote(count, "effort")).toBe(`${count} tools match`);
    });

    // "sprint" matches more tools than the cap.
    it("says when the list was cut, instead of naming the cap as the count", () => {
      vi.useFakeTimers();
      expect(searchTools("sprint", 50).length).toBeGreaterThan(RESULTS_CAP);
      render(<VisitorGuide />);
      type("sprint");
      act(() => vi.advanceTimersByTime(SEARCH_ANNOUNCE_MS));
      expect(within(results()).getAllByRole("link")).toHaveLength(RESULTS_CAP);
      expect(h.announce).toHaveBeenCalledWith(matchCountNote(RESULTS_CAP, "sprint", true));
    });

    it("reads an exact count when the matches fill the list but don't overflow it", () => {
      vi.useFakeTimers();
      // A search that matches exactly as many tools as the list holds.
      const exact = "velocity";
      expect(searchTools(exact, 50)).toHaveLength(RESULTS_CAP);
      render(<VisitorGuide />);
      type(exact);
      act(() => vi.advanceTimersByTime(SEARCH_ANNOUNCE_MS));
      expect(within(results()).getAllByRole("link")).toHaveLength(RESULTS_CAP);
      expect(h.announce).toHaveBeenCalledWith(`${RESULTS_CAP} tools match`);
    });

    it("reads out a search with no match, and shows it without a live region", () => {
      vi.useFakeTimers();
      render(<VisitorGuide />);
      type("zzqx");
      act(() => vi.advanceTimersByTime(SEARCH_ANNOUNCE_MS));
      expect(h.announce).toHaveBeenCalledWith("No tools match “zzqx”");
      const shown = screen.getByText(/^No tools match/);
      expect(shown).toHaveTextContent("No tools match “zzqx”. Try a task like");
      expect(shown).not.toHaveAttribute("role");
      expect(shown).not.toHaveAttribute("aria-live");
    });

    it("says one tool and many tools in plain words", () => {
      expect(matchCountNote(1, "x")).toBe("1 tool matches");
      expect(matchCountNote(4, "x")).toBe("4 tools match");
      expect(matchCountNote(0, "okr board")).toBe("No tools match “okr board”");
      expect(matchCountNote(6, "x", true)).toBe("More than 6 tools match. The best 6 are shown");
      for (const n of [0, 1, 4]) expect(matchCountNote(n, "x")).not.toMatch(/[—–]/);
      expect(matchCountNote(6, "x", true)).not.toMatch(/[—–]/);
    });

    it("has a single live channel: the app's announcer", () => {
      vi.useFakeTimers();
      h.realAnnouncer = true;
      render(
        <LiveAnnouncerProvider>
          <VisitorGuide />
        </LiveAnnouncerProvider>
      );
      const guide = screen.getByTestId("mascot-visitor-guide");
      const live = '[role="status"], [role="alert"], [role="log"], [aria-live]';
      expect(guide.querySelectorAll(live)).toHaveLength(0);

      type("zzqx");
      expect(guide.querySelectorAll(live)).toHaveLength(0);
      // The announcer's own 50 ms clear-then-say comes after the wait.
      act(() => vi.advanceTimersByTime(SEARCH_ANNOUNCE_MS + 50));
      expect(screen.getByTestId("live-polite")).toHaveTextContent("No tools match “zzqx”");
      expect(guide.querySelectorAll(live)).toHaveLength(0);
    });
  });

  describe("Escape", () => {
    it("clears a search first and keeps the key, then lets an empty search's Escape through", () => {
      render(<VisitorGuide />);
      type("retro");
      // fireEvent returns false when the handler called preventDefault: the
      // panel's own Escape skips a key a field has used.
      expect(fireEvent.keyDown(search(), { key: "Escape" })).toBe(false);
      expect(search()).toHaveValue("");
      expect(screen.queryByRole("list", { name: "Matching tools" })).toBeNull();

      expect(fireEvent.keyDown(search(), { key: "Escape" })).toBe(true);
      expect(search()).toHaveValue("");
    });

    it("clears a search of spaces too", () => {
      render(<VisitorGuide />);
      type("   ");
      expect(fireEvent.keyDown(search(), { key: "Escape" })).toBe(false);
      expect(search()).toHaveValue("");
    });

    it("leaves an input method's Escape alone", () => {
      render(<VisitorGuide />);
      type("retro");
      expect(fireEvent.keyDown(search(), { key: "Escape", isComposing: true })).toBe(true);
      expect(search()).toHaveValue("retro");
      // Older browsers say "composing" with keyCode 229 instead.
      expect(fireEvent.keyDown(search(), { key: "Escape", keyCode: 229 })).toBe(true);
      expect(search()).toHaveValue("retro");
    });
  });

  describe("Amr's shrug", () => {
    it("answers a search that finds nothing, once the visitor stops typing", () => {
      vi.useFakeTimers();
      useMascotStore.setState({ reactionQueue: [] });
      render(<VisitorGuide />);
      type("zzq");
      act(() => vi.advanceTimersByTime(SHRUG_AFTER_MS - 100));
      type("zzqx");
      act(() => vi.advanceTimersByTime(SHRUG_AFTER_MS - 1));
      expect(useMascotStore.getState().reactionQueue).not.toContain("shrug");
      act(() => vi.advanceTimersByTime(1));
      expect(useMascotStore.getState().reactionQueue.filter((r) => r === "shrug")).toHaveLength(1);
      useMascotStore.setState({ reactionQueue: [] });
    });
  });

  describe("results", () => {
    // "sprint" matches more tools than the cap.
    it("shows at most 6 results", () => {
      expect(searchTools("sprint", 10).length).toBeGreaterThan(RESULTS_CAP);
      render(<VisitorGuide />);
      type("sprint");
      expect(within(results()).getAllByRole("link")).toHaveLength(RESULTS_CAP);
      expect(RESULTS_CAP).toBe(6);
    });

    it("gives a result's description two lines, and its text its own direction", () => {
      render(<VisitorGuide />);
      type("retrospective");
      const first = within(results()).getAllByRole("link")[0];
      const [title, subtitle] = Array.from(first.querySelectorAll("span[dir]"));
      expect(title).toHaveAttribute("dir", "auto");
      expect(subtitle).toHaveAttribute("dir", "auto");
      expect(subtitle).toHaveClass("line-clamp-2");
      // `block` sorts after the clamp in Tailwind and would undo it.
      expect(subtitle).not.toHaveClass("truncate");
      expect(subtitle).not.toHaveClass("block");
    });

    it("lets the search box take its own direction", () => {
      render(<VisitorGuide />);
      expect(search()).toHaveAttribute("dir", "auto");
    });

    it("keeps a typed search apart from the words around it", () => {
      render(<VisitorGuide />);
      type("زززز");
      expect(screen.getByText(/^No tools match/).querySelector("bdi")).toHaveTextContent("زززز");
    });
  });

  describe("layout", () => {
    it("shows the popular tasks as tiles with a touch floor and no press yet", () => {
      render(<VisitorGuide />);
      const list = screen.getByRole("list", { name: "Popular tasks" });
      expect(list).toHaveClass("grid", "grid-cols-2");
      const tiles = within(list).getAllByRole("link");
      expect(tiles).toHaveLength(JOBS.length);
      expect(tiles).toHaveLength(8);
      for (const tile of tiles) {
        expect(tile).toHaveClass("min-touch-coarse");
        expect(tile).not.toHaveClass("active-press");
        expect(tile).not.toHaveClass("card-press");
      }
      // Its heading is an Eyebrow h3, named for the list.
      const heading = screen.getByRole("heading", { name: "Popular tasks", level: 3 });
      expect(heading).toHaveAttribute("id", "mascot-popular-tasks");
    });

    it("puts the current tool in a panel card with its steps in a closed disclosure", async () => {
      h.pathname = "/wsjf";
      render(<VisitorGuide />);
      const tool = screen.getByRole("region", { name: "This tool" });
      expect(tool).toHaveClass("panel");
      expect(within(tool).getByRole("heading", { level: 3 })).toHaveClass("font-display");
      const summary = await within(tool).findByText(/^How to run it \(\d+ steps?\)$/);
      expect(summary.tagName).toBe("SUMMARY");
      expect(summary).toHaveClass("flex", "items-center", "pointer-coarse:min-h-11");
      const details = summary.closest("details");
      expect(details).not.toHaveAttribute("open");
      const steps = within(details as HTMLElement).getAllByRole("listitem");
      expect(summary).toHaveTextContent(`How to run it (${steps.length} steps)`);
    });

    it("keeps the card short: only the opening sentence of the tool's summary", async () => {
      h.pathname = "/retro";
      render(<VisitorGuide />);
      const tool = screen.getByRole("region", { name: "This tool" });
      await within(tool).findByText(/^How to run it/);
      const lead = within(tool).getByText("Run the retrospective for one sprint.");
      expect(lead.tagName).toBe("P");
      // A backstop for a long first sentence; `block` would undo the clamp.
      expect(lead).toHaveClass("line-clamp-3");
      expect(lead).not.toHaveClass("block");
      expect(within(tool).queryByText(/each with an owner/)).toBeNull();
    });

    it("takes the next sentence too after a very short opener", async () => {
      h.pathname = "/kanban";
      render(<VisitorGuide />);
      const tool = screen.getByRole("region", { name: "This tool" });
      await within(tool).findByText(/^How to run it/);
      const lead = within(tool).getByText(/^Two boards\. The Sprint board shows/);
      expect(lead.textContent).not.toMatch(/The Flow board/);
    });

    it("cuts a summary at its first full sentence", () => {
      expect(summaryLead("No full stop here")).toBe("No full stop here");
      expect(summaryLead("One sentence that is long enough.")).toBe(
        "One sentence that is long enough."
      );
      // A closing quote stays with its sentence.
      expect(
        summaryLead("A job story says “When [situation], so I can [outcome].” It focuses.")
      ).toBe("A job story says “When [situation], so I can [outcome].”");
      // A decimal point is not a sentence end.
      expect(summaryLead("Scores 1.5 points for every item kept. Then more.")).toBe(
        "Scores 1.5 points for every item kept."
      );
      // A short opener takes the next sentence.
      expect(summaryLead("Two boards. The first one is the sprint. The second is flow.")).toBe(
        "Two boards. The first one is the sprint."
      );
    });

    it("uses no uppercase lettering anywhere", async () => {
      h.pathname = "/wsjf";
      const { container } = render(<VisitorGuide />);
      await within(container).findByText(/^How to run it/);
      expect(container.querySelectorAll('[class~="uppercase"]')).toHaveLength(0);
      expect(container.innerHTML).not.toMatch(/\buppercase\b/);
    });

    it("keeps the own-key footer quiet and drops the owner sign-in", () => {
      render(<VisitorGuide />);
      const settings = screen.getByRole("button", { name: "AI settings" });
      expect(settings).toHaveAttribute("data-variant", "ghost");
      expect(settings).toHaveClass("pointer-coarse:min-h-11");
      expect(screen.queryByRole("link", { name: /sign in/i })).toBeNull();
    });

    it("keeps its scrolling to itself", () => {
      render(<VisitorGuide />);
      expect(screen.getByTestId("mascot-visitor-guide")).toHaveClass(
        "overflow-y-auto",
        "overscroll-contain"
      );
    });

    it("leaves room round what Tab scrolls to its edge, so a focus ring is never cut off", () => {
      // Without scroll padding Tab stopped a tile flush with the scroller's
      // edge, which clipped the ring drawn outside it: the only sign of focus
      // in forced colours, where the tile's focus fill is overridden.
      render(<VisitorGuide />);
      expect(screen.getByTestId("mascot-visitor-guide")).toHaveClass("scroll-py-2");
    });

    it("lets a tile's words wrap inside it, never spilling into the next tile or cut to an ellipsis", () => {
      render(<VisitorGuide />);
      const list = screen.getByRole("list", { name: "Popular tasks" });
      // Still two tiles a row.
      expect(list).toHaveClass("grid-cols-2");
      for (const tile of within(list).getAllByRole("link")) {
        const [title, subtitle] = Array.from(tile.querySelectorAll("span[dir]"));
        expect(title).toHaveClass("break-words", "hyphens-auto", "[overflow-wrap:anywhere]");
        // The tool's name is never cut: no ellipsis and no clamp (at 200% text
        // "Backlog Prioritizer" takes three lines of half the panel).
        expect(subtitle).toHaveClass("break-words", "hyphens-auto", "[overflow-wrap:anywhere]");
        expect(subtitle).not.toHaveClass("truncate");
        expect(subtitle.className).not.toMatch(/line-clamp/);
      }
    });
  });
});
