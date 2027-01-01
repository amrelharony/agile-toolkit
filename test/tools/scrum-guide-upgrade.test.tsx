import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Impediment, ScrumPatternLog, ScrumPatternMark } from "@/lib/stores/workspace-types";

/**
 * Scrum Guide & Patterns (P3.5a): the server Reader with its credit and the
 * toolkit's notes; the notes switch (data-notes, no re-render); Copy link
 * and Copy this part (the Guide's text only on the click); the hash opening
 * the Reader; the reading place; Find in the Guide over the rendered parts;
 * the trouble chips; Describe it without AI (nothing written until a
 * suggestion is marked, with Undo); the data panel (an example row fires
 * nothing); marks with unique names, Undo, a real mark replacing an example
 * one; the adopt cheer and its log in one tick; Look back; notes; the retro
 * send with its sourceRef, and an example mark's send off with its line;
 * ?pattern=; the saving line for a visitor, the owner and before settled;
 * the AI line; the export; Clear example with Undo.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), success: vi.fn(), info: vi.fn(), error: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
const logs = vi.hoisted(() => [] as { action: string; payload?: Record<string, unknown> }[]);
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({
    log: (action: string, payload?: Record<string, unknown>) => logs.push({ action, payload }),
    toolRunId: "t",
  }),
}));
const cheers = vi.hoisted(() => [] as unknown[][]);
vi.mock("@/lib/celebrate/cheer", () => ({ cheer: (...args: unknown[]) => cheers.push(args) }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/scrum-guide",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => null,
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
const exported = vi.hoisted(() => ({ markdown: "", filename: "", context: "" }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: (p: { markdown: string; filename: string; context?: string }) => {
    exported.markdown = p.markdown;
    exported.filename = p.filename;
    exported.context = p.context ?? "";
    return null;
  },
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: () => null,
}));
const owner = vi.hoisted(() => ({ isOwner: false, settled: true }));
vi.mock("@/lib/auth/use-is-owner", () => ({
  useIsOwner: () => owner.isOwner,
  useOwnerState: () => ({
    isOwner: owner.isOwner,
    settled: owner.settled,
    unverified: false,
    visitor: owner.settled && !owner.isOwner,
  }),
}));
const clock = vi.hoisted(() => ({ today: "2026-12-01" }));
vi.mock("@/hooks/use-client-today", () => ({ useClientToday: () => clock.today }));

import { GuideReader, NOTES_LABEL } from "@/app/(tools)/scrum-guide/guide-reader";
import { ScrumGuideClient } from "@/app/(tools)/scrum-guide/scrum-guide-client";
import { readReadingPlace, useGuideReading } from "@/app/(tools)/scrum-guide/reading-store";
import { NO_GUIDE_MATCH, SHOW_NOTES_LABEL } from "@/app/(tools)/scrum-guide/reader-tools";
import {
  DESCRIBE_FIRST,
  NO_PATTERN_MATCH,
  PATTERNS_EMPTY,
} from "@/app/(tools)/scrum-guide/patterns-panel";
import { EXAMPLE_PATTERN_NOT_SENT } from "@/app/(tools)/scrum-guide/pattern-card";
import { loadSendToMenuItems } from "@/components/handoff/send-to-menu";
import { SCRUM_GUIDE_ACTIONS } from "@/lib/history/event-actions";
import { GUIDE_ATTRIBUTION } from "@/lib/scrum-guide/credit";
import { GUIDE_2020 } from "@/lib/scrum-guide/guide-2020";
import type { GuideText } from "@/lib/scrum-guide/ids";
import { GUIDE_SEARCH_MAX, guideSearchSections, searchGuide } from "@/lib/scrum-guide/search";
import { findPatternLog } from "@/lib/scrum-patterns/model";
import { PATTERN_MATCH_AI_SENDS, SCRUM_GUIDE_SAVED_LINE } from "@/lib/site/learning-disclosure";
import { SCRUM_PATTERN_LOG_ID } from "@/lib/stores/workspace-types";
import { exampleId, isExampleId } from "@/lib/utils/example-id";

beforeAll(async () => {
  await loadSendToMenuItems();
});

/** A small Guide-shaped fixture (our own words), on real part ids. */
const FIXTURE: GuideText = {
  title: "The 2020 Scrum Guide™",
  sections: [
    {
      id: "theory",
      level: 2,
      title: "Scrum Theory",
      blocks: [
        {
          kind: "p",
          runs: [{ text: "Fixture words on inspection and " }, { text: "learning", em: true }],
        },
      ],
    },
    {
      id: "transparency",
      level: 3,
      title: "Transparency",
      blocks: [{ kind: "p", runs: [{ text: "Fixture words on seeing the work." }] }],
    },
    {
      id: "values",
      level: 2,
      title: "Scrum Values",
      blocks: [
        { kind: "ul", items: [[{ text: "Fixture item one" }], [{ text: "Fixture item two" }]] },
      ],
    },
    {
      id: "team",
      level: 2,
      title: "Scrum Team",
      blocks: [{ kind: "p", runs: [{ text: "Fixture words on a small team." }] }],
    },
  ],
};

const AT = "2026-11-01T09:00:00.000Z";
const ws = () => useWorkspaceStore.getState();
const patternLog = () => findPatternLog(ws().scrumPatternLogs);
const markOf = (id: string) => patternLog()?.marks.find((m) => m.patternId === id);
const logged = (action: string) => logs.filter((l) => l.action === action);
const mark = (over: Partial<ScrumPatternMark> = {}): ScrumPatternMark => ({
  id: "smark_1",
  patternId: "kaizen-pulse",
  status: "trying",
  since: "2026-10-01",
  updatedAt: AT,
  ...over,
});
const seed = (...marks: ScrumPatternMark[]) => {
  const log: ScrumPatternLog = { id: SCRUM_PATTERN_LOG_ID, marks, createdAt: AT, updatedAt: AT };
  useWorkspaceStore.setState({ scrumPatternLogs: [log] });
};

/** The Undo of the newest toast with this label. */
function undo(label: string | RegExp) {
  const call = [...toastSpy.mock.calls, ...toastSpy.success.mock.calls]
    .reverse()
    .find((c) => (typeof label === "string" ? c[0] === label : label.test(String(c[0]))));
  const opts = call?.[1] as { action?: { onClick: () => void } } | undefined;
  if (!opts?.action) throw new Error(`no Undo toast "${String(label)}"`);
  act(() => opts.action!.onClick());
}

function stubResizeObserver() {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
}

const writeText = vi.fn(async (text: string) => {
  void text;
});

const renderPage = () =>
  render(
    <TooltipProvider>
      <LiveAnnouncerProvider>
        <ScrumGuideClient reader={<GuideReader guide={FIXTURE} />} />
      </LiveAnnouncerProvider>
    </TooltipProvider>
  );
const openTab = (name: string) =>
  fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });
/** Open Patterns and wait for its panel. */
async function openPatterns() {
  openTab("Patterns");
  await screen.findByRole("heading", { name: "Scrum patterns" });
}

beforeEach(() => {
  stubResizeObserver();
  logs.length = 0;
  cheers.length = 0;
  exported.markdown = "";
  clock.today = "2026-12-01";
  owner.isOwner = false;
  owner.settled = true;
  toastSpy.mockClear();
  toastSpy.success.mockClear();
  writeText.mockClear();
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  window.history.replaceState(null, "", "/scrum-guide");
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  useWorkspaceStore.setState({
    scrumPatternLogs: [],
    retroBoards: [],
    impediments: [],
    sprints: [],
    risks: [],
    techDebt: [],
    teamMembers: [],
  });
  useGuideReading.setState({ read: [], last: null, showNotes: true });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("the Reader", () => {
  it("renders each part with its anchor, the credit box, and the notes in their own boxes", () => {
    renderPage();
    const theory = document.getElementById("sg-theory")!;
    expect(theory).toHaveAttribute("data-sg-section", "theory");
    expect(within(theory).getByRole("heading", { name: "Scrum Theory" })).toBeInTheDocument();
    const credit = screen.getByRole("complementary", { name: "The Guide's credit" });
    const text = Array.from(credit.querySelectorAll("p"))
      .map((p) => p.textContent!.replace(/\s+/g, " ").trim())
      .join(" ");
    expect(text).toBe(GUIDE_ATTRIBUTION.text);
    expect(within(credit).getByRole("link", { name: GUIDE_ATTRIBUTION.licence })).toHaveAttribute(
      "href",
      GUIDE_ATTRIBUTION.licenceUrl
    );
    expect(
      screen.getByRole("complementary", { name: "The Guide's credit, at its end" })
    ).toBeInTheDocument();
    const note = theory.querySelector("[data-sg-note]")!;
    expect(note.textContent).toContain(NOTES_LABEL);
    // The note follows the text, never inside it.
    expect(theory.querySelector("[data-sg-text] [data-sg-note]")).toBeNull();
    const team = document.getElementById("sg-team")!;
    expect(within(team).getAllByRole("link", { name: /What changed in 2020/ })[0]).toHaveAttribute(
      "href",
      "https://scrumguides.org/revisions.html"
    );
  });

  it("switches the notes off on the wrapper without re-rendering the Reader", async () => {
    renderPage();
    const section = document.getElementById("sg-theory");
    const wrapper = section!.closest("[class*='group/sg']")!;
    await waitFor(() => expect(wrapper).not.toHaveAttribute("data-notes"));
    fireEvent.click(screen.getByRole("switch", { name: SHOW_NOTES_LABEL }));
    await waitFor(() => expect(wrapper).toHaveAttribute("data-notes", "off"));
    expect(document.getElementById("sg-theory")).toBe(section);
    expect(readReadingPlace(useGuideReading.getState()).showNotes).toBe(false);
    fireEvent.click(screen.getByRole("switch", { name: SHOW_NOTES_LABEL }));
    await waitFor(() => expect(wrapper).not.toHaveAttribute("data-notes"));
  });

  it("copies a part's link and says so in place", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Copy link to Scrum Theory" }));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/scrum-guide#sg-theory`)
    );
    expect(await screen.findByRole("button", { name: "Link copied." })).toBeInTheDocument();
  });

  it("copies a part with its sub-parts and its full credit", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Copy this part: Scrum Theory" }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    const copied = String(writeText.mock.calls[0][0]);
    expect(copied.startsWith("# Scrum Theory")).toBe(true);
    expect(copied).toContain("## Transparency");
    expect(copied).toContain(GUIDE_ATTRIBUTION.copyright);
    expect(copied).toContain(GUIDE_ATTRIBUTION.licenceUrl);
    expect(
      await screen.findByRole("button", { name: "Part copied with its credit." })
    ).toBeInTheDocument();
  });

  it("keeps the Guide's text out of the page's own modules (loaded only on Copy this part)", () => {
    const dir = path.join(process.cwd(), "src/app/(tools)/scrum-guide");
    const STATIC = /from\s+["']@\/lib\/scrum-guide\/guide-2020["']/;
    for (const file of readdirSync(dir).filter((f) => /\.tsx?$/.test(f))) {
      const text = readFileSync(path.join(dir, file), "utf8");
      if (file === "guide-reader.tsx") {
        expect(text, file).not.toMatch(/^"use client"/);
        continue;
      }
      expect(text, file).not.toMatch(STATIC);
    }
    const copyPart = readFileSync(path.join(dir, "copy-part.tsx"), "utf8");
    expect(copyPart).toContain('import("@/lib/scrum-guide/guide-2020")');
    const client = readFileSync(path.join(dir, "scrum-guide-client.tsx"), "utf8");
    expect(client).not.toMatch(/from\s+["']\.\/patterns-panel["']/);
    expect(client).not.toMatch(/scrum-patterns\/catalog/);
  });

  it("opens the Reader at a part from the address's hash", async () => {
    renderPage();
    await openPatterns();
    expect(screen.getByRole("tab", { name: "Patterns" })).toHaveAttribute("aria-selected", "true");
    act(() => {
      window.location.hash = "#sg-values";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: "Read the Guide" })).toHaveAttribute(
        "aria-selected",
        "true"
      )
    );
    expect(document.activeElement).toBe(document.getElementById("sg-values-heading"));
  });

  it("jumps to a hash followed on the Reader at once, and never again on a later render", async () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    try {
      renderPage();
      // One hashchange (setting location.hash would queue a second one).
      act(() => {
        window.history.replaceState(null, "", "/scrum-guide#sg-theory");
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      });
      await waitFor(() =>
        expect(document.activeElement).toBe(document.getElementById("sg-theory-heading"))
      );
      expect(scrolled).toHaveBeenCalledTimes(1);
      // Reading on: marking a part read re-renders the page, and nothing jumps back.
      const mark = screen.getByRole("button", { name: "Mark this part read: Scrum Team" });
      mark.focus();
      fireEvent.click(mark);
      fireEvent.click(screen.getByRole("switch", { name: SHOW_NOTES_LABEL }));
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20));
      });
      expect(document.activeElement).not.toBe(document.getElementById("sg-theory-heading"));
      expect(scrolled).toHaveBeenCalledTimes(1);
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });

  it("marks parts read, counts them and picks up at the next", async () => {
    renderPage();
    expect(screen.getByTestId("sg-read-count")).toHaveTextContent("0 of 8 parts read");
    const theory = screen.getByRole("button", { name: "Mark this part read: Scrum Theory" });
    fireEvent.click(theory);
    expect(theory).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("sg-read-count")).toHaveTextContent("1 of 8 parts read");
    expect(screen.getByRole("link", { name: "Pick up at Scrum Values" })).toHaveAttribute(
      "href",
      "#sg-values"
    );
    // A sub-part has no mark of its own.
    expect(screen.queryByRole("button", { name: "Mark this part read: Transparency" })).toBeNull();
    fireEvent.click(theory);
    expect(screen.getByTestId("sg-read-count")).toHaveTextContent("0 of 8 parts read");
    expect(screen.getByRole("link", { name: "Pick up at Scrum Theory" })).toBeInTheDocument();
  });

  it("finds words in the rendered parts", () => {
    renderPage();
    expect(screen.getByRole("search", { name: "Find in the Guide" })).toBeInTheDocument();
    const field = screen.getByRole("searchbox", { name: "Find in the Guide" });
    expect(field).toHaveAttribute("placeholder", "e.g. Sprint Goal");
    fireEvent.change(field, { target: { value: "inspection" } });
    fireEvent.click(screen.getByRole("button", { name: "Find" }));
    const results = screen.getByRole("list", { name: "Parts that match" });
    expect(within(results).getByRole("link", { name: "Scrum Theory" })).toHaveAttribute(
      "href",
      "#sg-theory"
    );
    expect(screen.getByText("1 part matches “inspection”.")).toBeInTheDocument();
    fireEvent.change(field, { target: { value: "zzz" } });
    fireEvent.click(screen.getByRole("button", { name: "Find" }));
    expect(screen.getByText(NO_GUIDE_MATCH)).toBeInTheDocument();
  });

  it("says how many parts match in all when more match than the list holds", () => {
    // Each part searched on its own: how many match "Sprint Goal" in all.
    const sections = guideSearchSections(GUIDE_2020);
    const all = sections.filter((s) => searchGuide([s], "Sprint Goal").length > 0).length;
    expect(all).toBeGreaterThan(GUIDE_SEARCH_MAX);
    // The whole Guide this time, not the small fixture.
    render(
      <TooltipProvider>
        <LiveAnnouncerProvider>
          <ScrumGuideClient reader={<GuideReader guide={GUIDE_2020} />} />
        </LiveAnnouncerProvider>
      </TooltipProvider>
    );
    const field = screen.getByRole("searchbox", { name: "Find in the Guide" });
    fireEvent.change(field, { target: { value: "Sprint Goal" } });
    fireEvent.click(screen.getByRole("button", { name: "Find" }));
    const results = screen.getByRole("list", { name: "Parts that match" });
    expect(within(results).getAllByRole("listitem")).toHaveLength(GUIDE_SEARCH_MAX);
    expect(
      screen.getByText(`${all} parts match “Sprint Goal”; the best ${GUIDE_SEARCH_MAX} are listed.`)
    ).toBeInTheDocument();
  });
});

describe("Patterns", () => {
  it("shows the empty state, and a trouble chip's patterns without writing anything", async () => {
    renderPage();
    await openPatterns();
    expect(screen.getByText(PATTERNS_EMPTY)).toBeInTheDocument();
    const chip = screen.getByRole("button", { name: "We plan more than we finish" });
    fireEvent.click(chip);
    expect(chip).toHaveAttribute("aria-pressed", "true");
    const list = screen.getByRole("list", { name: "Patterns for We plan more than we finish" });
    expect(
      within(list).getByRole("button", { name: "Show Yesterday's Weather" })
    ).toBeInTheDocument();
    expect(logged(SCRUM_GUIDE_ACTIONS.PATTERNS_MATCHED)[0].payload).toEqual({
      source: "symptom",
      count: 3,
    });
    expect(patternLog()).toBeNull();
  });

  it("shows a pattern's card with the filters already at All, once, and again when asked again", async () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    try {
      renderPage();
      await openPatterns();
      fireEvent.click(screen.getByRole("button", { name: "We plan more than we finish" }));
      const show = screen.getByRole("button", { name: "Show Yesterday's Weather" });
      show.focus();
      fireEvent.click(show);
      const heading = screen.getByRole("heading", { name: "Yesterday's Weather" });
      await waitFor(() => expect(document.activeElement).toBe(heading));
      expect(scrolled).toHaveBeenCalledTimes(1);
      // Typing afterwards leaves focus (and the page) where the person is.
      const field = screen.getByLabelText("What keeps happening?");
      field.focus();
      fireEvent.change(field, { target: { value: "W" } });
      fireEvent.click(screen.getByRole("button", { name: "Retros change nothing" }));
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20));
      });
      expect(document.activeElement).toBe(field);
      expect(scrolled).toHaveBeenCalledTimes(1);
      // The same card asked for again is shown again.
      fireEvent.click(screen.getByRole("button", { name: "We plan more than we finish" }));
      fireEvent.click(screen.getByRole("button", { name: "Show Yesterday's Weather" }));
      await waitFor(() => expect(document.activeElement).toBe(heading));
      expect(scrolled).toHaveBeenCalledTimes(2);
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });

  it("finds patterns without AI, writing nothing until one is marked, with Undo", async () => {
    renderPage();
    await openPatterns();
    // A visitor without AI here: the button answers without it, and no AI line shows.
    expect(screen.queryByText(PATTERN_MATCH_AI_SENDS)).toBeNull();
    const findButton = screen.getByRole("button", { name: "Find without AI" });
    fireEvent.click(findButton);
    expect(await screen.findByText(DESCRIBE_FIRST)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("What keeps happening?"), {
      target: { value: "We plan more than we finish" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Find without AI" }));
    const found = await screen.findByRole("region", { name: "Patterns that may fit" });
    expect(logged(SCRUM_GUIDE_ACTIONS.PATTERNS_MATCHED).at(-1)!.payload).toMatchObject({
      source: "words",
    });
    expect(patternLog()).toBeNull();
    fireEvent.click(
      within(found).getByRole("button", { name: "Mark as trying: Yesterday's Weather" })
    );
    expect(markOf("yesterdays-weather")).toMatchObject({ status: "trying", since: "2026-12-01" });
    expect(logged(SCRUM_GUIDE_ACTIONS.PATTERN_MARKED).at(-1)!.payload).toEqual({
      patternId: "yesterdays-weather",
      status: "trying",
    });
    undo("Marked Yesterday's Weather as trying");
    expect(markOf("yesterdays-weather")).toBeUndefined();
  });

  it("leaves a pattern marked again since alone when the suggestion is undone", async () => {
    renderPage();
    await openPatterns();
    fireEvent.change(screen.getByLabelText("What keeps happening?"), {
      target: { value: "We plan more than we finish" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Find without AI" }));
    const found = await screen.findByRole("region", { name: "Patterns that may fit" });
    fireEvent.click(
      within(found).getByRole("button", { name: "Mark as trying: Yesterday's Weather" })
    );
    act(() => {
      const log = patternLog()!;
      useWorkspaceStore.getState().upsertScrumPatternLog({
        ...log,
        marks: log.marks.map((m) => ({ ...m, status: "using" as const })),
      });
    });
    undo("Marked Yesterday's Weather as trying");
    expect(markOf("yesterdays-weather")).toMatchObject({ status: "using" });
  });

  it("says a marked suggestion once (its Undo toast), and why one already marked leaves", async () => {
    const polite = () => screen.getByTestId("live-polite");
    const settle = () =>
      act(async () => {
        await new Promise((r) => setTimeout(r, 80));
      });
    renderPage();
    await openPatterns();
    fireEvent.change(screen.getByLabelText("What keeps happening?"), {
      target: { value: "We plan more than we finish" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Find without AI" }));
    const found = await screen.findByRole("region", { name: "Patterns that may fit" });
    fireEvent.click(
      within(found).getByRole("button", { name: "Mark as trying: Yesterday's Weather" })
    );
    await settle();
    expect(polite()).not.toHaveTextContent("Marked Yesterday's Weather as trying");
    expect(
      [...toastSpy.mock.calls, ...toastSpy.success.mock.calls].filter(
        (c) => c[0] === "Marked Yesterday's Weather as trying"
      )
    ).toHaveLength(1);
    // Marked Trying on its card after the list showed: accepting it says so, and leaves.
    const other = within(found)
      .getAllByRole("button", { name: /^Mark as trying: / })
      .map((b) => b.getAttribute("aria-label")!.replace("Mark as trying: ", ""))[0];
    fireEvent.click(screen.getByRole("button", { name: `Mark ${other} as trying` }));
    const marked = logged(SCRUM_GUIDE_ACTIONS.PATTERN_MARKED).length;
    fireEvent.click(within(found).getByRole("button", { name: `Mark as trying: ${other}` }));
    await settle();
    expect(polite()).toHaveTextContent(`${other} is already marked as trying.`);
    expect(within(found).queryByRole("button", { name: `Mark as trying: ${other}` })).toBeNull();
    expect(logged(SCRUM_GUIDE_ACTIONS.PATTERN_MARKED)).toHaveLength(marked);
  });

  it("says when no pattern matches the words", async () => {
    renderPage();
    await openPatterns();
    fireEvent.change(screen.getByLabelText("What keeps happening?"), {
      target: { value: "zzz qqq" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Find without AI" }));
    expect(await screen.findByText(NO_PATTERN_MATCH)).toBeInTheDocument();
  });

  it("shows the AI line for the owner, whose Ask Amr will send", async () => {
    owner.isOwner = true;
    renderPage();
    await openPatterns();
    expect(screen.getByText(PATTERN_MATCH_AI_SENDS)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ask Amr" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Find without AI" })).toBeInTheDocument();
  });

  it("points a signal the team's data fires to its patterns, and an example row fires nothing", async () => {
    const raised = new Date(Date.now() - 20 * 86_400_000).toISOString().slice(0, 10);
    const stale = {
      id: "imp1",
      title: "Waiting on access",
      severity: "high",
      raisedAt: raised,
    } as Impediment;
    useWorkspaceStore.setState({ impediments: [{ ...stale, id: exampleId("imp") }] });
    renderPage();
    await openPatterns();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.queryByRole("heading", { name: "Fits what your data shows" })).toBeNull();
    cleanup();
    useWorkspaceStore.setState({ impediments: [stale] });
    renderPage();
    await openPatterns();
    expect(
      await screen.findByRole("heading", { name: "Fits what your data shows" })
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show Scrumming the Scrum" })).toBeInTheDocument();
    expect(logged(SCRUM_GUIDE_ACTIONS.PATTERNS_MATCHED).at(-1)!.payload).toEqual({
      source: "data",
      count: 1,
    });
    // Opening the tab again (it mounts again) logs nothing more on this visit.
    const first = screen.getByRole("heading", { name: "Fits what your data shows" });
    openTab("Read the Guide");
    await waitFor(() => expect(first).not.toBeInTheDocument());
    await openPatterns();
    expect(
      await screen.findByRole("heading", { name: "Fits what your data shows" })
    ).toBeInTheDocument();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(
      logged(SCRUM_GUIDE_ACTIONS.PATTERNS_MATCHED).filter((l) => l.payload?.source === "data")
    ).toHaveLength(1);
  });

  it("marks a pattern with uniquely named controls, and removes the mark with Undo", async () => {
    renderPage();
    await openPatterns();
    const group = screen.getByRole("group", { name: "Status of Kaizen Pulse" });
    fireEvent.click(within(group).getByRole("button", { name: "Mark Kaizen Pulse as trying" }));
    expect(
      within(group).getByRole("button", { name: "Mark Kaizen Pulse as trying" })
    ).toHaveAttribute("aria-pressed", "true");
    expect(markOf("kaizen-pulse")).toMatchObject({ status: "trying", since: "2026-12-01" });
    expect(logged(SCRUM_GUIDE_ACTIONS.PATTERN_MARKED)).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Remove mark: Kaizen Pulse" }));
    expect(markOf("kaizen-pulse")).toBeUndefined();
    expect(logged(SCRUM_GUIDE_ACTIONS.PATTERN_REMOVED)[0].payload).toEqual({
      patternId: "kaizen-pulse",
    });
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: "Mark Kaizen Pulse as using" })
      )
    );
    undo("Removed the mark on Kaizen Pulse");
    expect(markOf("kaizen-pulse")).toMatchObject({ status: "trying" });
  });

  it("undoes just the status even after another note is saved", async () => {
    seed(
      mark({
        patternId: "yesterdays-weather",
        status: "trying",
        since: "2026-11-04",
        note: "Before",
      })
    );
    renderPage();
    await openPatterns();
    fireEvent.click(screen.getByRole("button", { name: "Mark Yesterday's Weather as using" }));
    const field = screen.getByLabelText("Note on Yesterday's Weather");
    fireEvent.change(field, { target: { value: "After" } });
    fireEvent.click(screen.getByRole("button", { name: "Save note: Yesterday's Weather" }));
    expect(markOf("yesterdays-weather")?.note).toBe("After");
    undo("Marked Yesterday's Weather as using");
    expect(markOf("yesterdays-weather")).toMatchObject({
      status: "trying",
      since: "2026-11-04",
      note: "After",
    });
    expect(field).toHaveValue("After");
  });

  it("changes a real mark's status with Undo, which brings back its since day", async () => {
    const using = mark({
      id: "smark_yw",
      patternId: "yesterdays-weather",
      status: "using",
      since: "2026-09-08",
      reviewedAt: "2026-09-20",
      note: "Plan to last sprint",
    });
    seed(using);
    renderPage();
    await openPatterns();
    fireEvent.click(screen.getByRole("button", { name: "Mark Yesterday's Weather as trying" }));
    expect(markOf("yesterdays-weather")).toMatchObject({ status: "trying", since: "2026-12-01" });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 80));
    });
    // The Undo toast says it; the live region doesn't say it again.
    expect(screen.getByTestId("live-polite")).not.toHaveTextContent("Marked Yesterday's Weather");
    undo("Marked Yesterday's Weather as trying");
    expect(markOf("yesterdays-weather")).toEqual(using);
    // Two quick changes share the toast: its Undo takes back both.
    fireEvent.click(screen.getByRole("button", { name: "Mark Yesterday's Weather as trying" }));
    fireEvent.click(screen.getByRole("button", { name: "Mark Yesterday's Weather as not now" }));
    expect(markOf("yesterdays-weather")).toMatchObject({ status: "not-now" });
    undo("Marked Yesterday's Weather as not now");
    expect(markOf("yesterdays-weather")).toEqual(using);
  });

  it("moves focus to the next card when a status change drops one from the filtered list", async () => {
    seed(
      mark({ id: "smark_kp", patternId: "kaizen-pulse" }),
      mark({ id: "smark_v", patternId: "vision" })
    );
    renderPage();
    await openPatterns();
    const filter = screen.getByRole("group", { name: "Status" });
    fireEvent.click(within(filter).getByRole("button", { name: "Trying" }));
    expect(screen.getByText(/^2 of \d+ patterns\./)).toBeInTheDocument();
    const first = screen.getByRole("button", { name: "Mark Kaizen Pulse as using" });
    first.focus();
    fireEvent.click(first);
    // The card went with the focused button: focus is on the other card's.
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: "Mark Vision as using" })
      )
    );
    // The last one going leaves the catalog's heading focused.
    fireEvent.click(screen.getByRole("button", { name: "Mark Vision as not now" }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Scrum patterns" }))
    );
    expect(screen.getByText("No pattern has that mark yet.")).toBeInTheDocument();
  });

  it("loads the example, and a real mark replaces an example one", async () => {
    renderPage();
    await openPatterns();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    expect(patternLog()!.marks.filter((m) => isExampleId(m.id))).toHaveLength(3);
    expect(screen.getByRole("button", { name: /Clear example/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mark Kaizen Pulse as using" }));
    const marks = patternLog()!.marks.filter((m) => m.patternId === "kaizen-pulse");
    expect(marks).toHaveLength(1);
    expect(isExampleId(marks[0].id)).toBe(false);
    // An example's change to using is no adoption.
    expect(cheers).toEqual([]);
  });

  it("cheers and logs an adoption in the same tick, and looks back", async () => {
    seed(mark());
    renderPage();
    await openPatterns();
    fireEvent.click(screen.getByRole("button", { name: "Look back at Kaizen Pulse" }));
    expect(markOf("kaizen-pulse")!.reviewedAt).toBe("2026-12-01");
    expect(logged(SCRUM_GUIDE_ACTIONS.PATTERN_REVIEWED)[0].payload).toEqual({
      patternId: "kaizen-pulse",
    });
    fireEvent.click(screen.getByRole("button", { name: "Mark Kaizen Pulse as using" }));
    expect(logged(SCRUM_GUIDE_ACTIONS.PATTERN_ADOPTED)).toEqual([
      { action: SCRUM_GUIDE_ACTIONS.PATTERN_ADOPTED, payload: { patternId: "kaizen-pulse" } },
    ]);
    expect(cheers).toEqual([["scrum-guide", "milestone"]]);
  });

  it("saves a note, and refuses one that's too long", async () => {
    seed(mark());
    renderPage();
    await openPatterns();
    const field = screen.getByLabelText("Note on Kaizen Pulse");
    fireEvent.change(field, { target: { value: "Change one thing a sprint" } });
    fireEvent.click(screen.getByRole("button", { name: "Save note: Kaizen Pulse" }));
    expect(markOf("kaizen-pulse")!.note).toBe("Change one thing a sprint");
    expect(logged(SCRUM_GUIDE_ACTIONS.PATTERN_NOTE_SAVED)).toHaveLength(1);
    fireEvent.change(field, { target: { value: "x".repeat(501) } });
    fireEvent.click(screen.getByRole("button", { name: "Save note: Kaizen Pulse" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/500 characters/);
    expect(markOf("kaizen-pulse")!.note).toBe("Change one thing a sprint");
  });

  it("keeps a note being typed when the saved one changes in another tab", async () => {
    const m = { ...mark(), note: "First" };
    seed(m);
    renderPage();
    await openPatterns();
    const field = screen.getByLabelText("Note on Kaizen Pulse");
    // Not being typed: the other tab's note shows.
    act(() => seed({ ...m, note: "Second" }));
    expect(field).toHaveValue("Second");
    fireEvent.change(field, { target: { value: "Half a thought" } });
    act(() => seed({ ...m, note: "Third" }));
    expect(field).toHaveValue("Half a thought");
  });

  it("takes a note saved with a space at its end as saved, and keeps the keyboard's place", async () => {
    seed(mark());
    renderPage();
    await openPatterns();
    const field = screen.getByLabelText("Note on Kaizen Pulse");
    fireEvent.change(field, { target: { value: "Mine " } });
    const save = screen.getByRole<HTMLButtonElement>("button", { name: "Save note: Kaizen Pulse" });
    save.focus();
    // What Enter does: a click would count as the mouse's here, and leave the focus.
    fireEvent.keyDown(save, { key: "Enter" });
    act(() => save.form!.requestSubmit(save));
    expect(field).toHaveValue("Mine");
    expect(field).toHaveFocus();
    act(() => seed({ ...markOf("kaizen-pulse")!, note: "Theirs" }));
    expect(field).toHaveValue("Theirs");
  });

  it("sends a mark to Retro Actions with its sourceRef, and logs it", async () => {
    seed(mark());
    renderPage();
    await openPatterns();
    fireEvent.keyDown(
      screen.getByRole("button", { name: "Send to… Try Kaizen Pulse for two sprints" }),
      { key: "Enter" }
    );
    fireEvent.click(await screen.findByRole("menuitem", { name: /Try it at the next retro/ }));
    const card = (ws().retroBoards ?? []).flatMap((b) => b.cards)[0];
    expect(card).toMatchObject({
      text: "Try Kaizen Pulse for two sprints",
      isActionItem: true,
      sourceRef: { tool: "scrum-guide", id: "kaizen-pulse", doc: SCRUM_PATTERN_LOG_ID },
    });
    expect(markOf("kaizen-pulse")!.sentTo).toEqual([
      expect.objectContaining({ route: "retro-action", targetId: card.id }),
    ]);
    expect(logged(SCRUM_GUIDE_ACTIONS.PATTERN_SENT)[0].payload).toEqual({
      patternId: "kaizen-pulse",
      route: "retro-action",
    });
  });

  it("turns an example mark's send off and says why", async () => {
    seed(mark({ id: exampleId("kp") }));
    renderPage();
    await openPatterns();
    expect(
      screen.getByRole("button", { name: "Send to… Try Kaizen Pulse for two sprints" })
    ).toBeDisabled();
    expect(screen.getByText(EXAMPLE_PATTERN_NOT_SENT)).toBeInTheDocument();
  });

  it("opens a pattern's card from ?pattern= and leaves the address", async () => {
    window.history.replaceState(null, "", "/scrum-guide?pattern=vision");
    renderPage();
    await screen.findByRole("heading", { name: "Scrum patterns" });
    expect(screen.getByRole("tab", { name: "Patterns" })).toHaveAttribute("aria-selected", "true");
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Vision" }))
    );
    expect(window.location.search).toBe("");
  });

  it("exports the real marks only, and clears the example with Undo", async () => {
    seed(mark({ status: "using", patternId: "vision", id: "real" }), mark({ id: exampleId("kp") }));
    renderPage();
    await openPatterns();
    expect(exported.filename).toBe("scrum-patterns");
    expect(exported.context).toBe("patterns");
    expect(exported.markdown).toContain("# Scrum patterns we use");
    expect(exported.markdown).toContain("**Vision**");
    expect(exported.markdown).not.toContain("Kaizen Pulse");
    fireEvent.click(screen.getByRole("button", { name: /Clear example/ }));
    expect(patternLog()!.marks.map((m) => m.id)).toEqual(["real"]);
    undo("Cleared the example");
    expect(patternLog()!.marks).toHaveLength(2);
  });
});

describe("the saving line", () => {
  it("says the visitor's line, the owner's line, and nothing before auth settles", () => {
    renderPage();
    expect(screen.getByTestId("sg-saved-line")).toHaveTextContent(SCRUM_GUIDE_SAVED_LINE.visitor);
    cleanup();
    owner.isOwner = true;
    renderPage();
    expect(screen.getByTestId("sg-saved-line")).toHaveTextContent(SCRUM_GUIDE_SAVED_LINE.owner);
    cleanup();
    owner.settled = false;
    renderPage();
    expect(screen.queryByTestId("sg-saved-line")).toBeNull();
  });
});
