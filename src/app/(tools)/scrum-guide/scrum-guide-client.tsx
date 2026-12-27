"use client";

/**
 * Scrum Guide & Patterns, in two tabs:
 * - Read the Guide: the 2020 Scrum Guide, rendered on the server and passed
 *   in as `reader` (its text never rides in this page's JavaScript), with
 *   Find in the Guide, the reading place and the switch for the toolkit's
 *   notes above it. The tab stays mounted when Patterns shows.
 * - Patterns: Scrum patterns for what the team is stuck on, and the ones it
 *   uses, is trying or set aside (loaded the first time it shows, so the
 *   Reader never loads the catalog or the matcher).
 *
 * The pattern marks are the team's one log in the workspace
 * (`scrumPatternLogs`, read through lib/scrum-patterns/model); the reading
 * place is this viewer's tool store (./reading-store). `?tab=patterns` and
 * `?pattern=<id>` open Patterns (and a card), then leave the address; a
 * `#sg-<id>` hash opens the Reader at that part, on load and on every hash
 * change.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { BookOpen, Puzzle } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { OnSearchParams, dropSearchParams } from "@/components/shared/on-search-params";
import { part } from "@/components/shared/page-part";
import { ExampleNotice } from "@/components/tool-frame/example-data";
import { focusAfterClearingExample } from "@/components/tool-frame/after-clear-example";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useClientToday } from "@/hooks/use-client-today";
import { useOwnerState } from "@/lib/auth/use-is-owner";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { GUIDE_TOP_SECTIONS, isGuideSectionId } from "@/lib/scrum-guide/ids";
import { isPatternId } from "@/lib/scrum-patterns/ids";
import { findPatternLog, hasExampleMarks } from "@/lib/scrum-patterns/model";
import { SCRUM_GUIDE_SAVED_LINE } from "@/lib/site/learning-disclosure";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { ScrumPatternMark } from "@/lib/stores/workspace-types";
import { useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { isExampleId } from "@/lib/utils/example-id";
import { undoable } from "@/lib/utils/undoable";
import { ReaderTools } from "./reader-tools";
import { readReadingPlace, useGuideReading } from "./reading-store";

const TOOL_ID = "scrum-guide";

export const SCRUM_GUIDE_TABS = ["reader", "patterns"] as const;
export type ScrumGuideTab = (typeof SCRUM_GUIDE_TABS)[number];

/** The Patterns tab loads the first time it shows. */
const PatternsPanelLazy = dynamic(
  part(() => import("./patterns-panel").then((m) => m.PatternsPanel)),
  {
    ssr: false,
    loading: () => (
      <p role="status" className="text-sm text-sub">
        Loading the patterns…
      </p>
    ),
  }
);

/**
 * One of the two tabs: 44 px on touch, the selected one outlined in the
 * accent and bold, which a high-contrast theme still shows.
 */
const TAB =
  "min-w-0 gap-1.5 border border-transparent px-2 text-sub pointer-coarse:min-h-11 data-[state=active]:border-accent data-[state=active]:bg-surface data-[state=active]:font-semibold data-[state=active]:text-text";

const ws = () => useWorkspaceStore.getState();

export function ScrumGuideClient({ reader }: { reader: ReactNode }) {
  const hydrated = useWorkspaceHydrated();
  const rawLogs = useWorkspaceStore((s) => s.scrumPatternLogs);
  const log = useMemo(() => findPatternLog(rawLogs), [rawLogs]);
  const today = useClientToday();
  const owner = useOwnerState();
  const { log: logEvent } = useHistoryLogger(TOOL_ID);
  const [tab, setTab] = useState<ScrumGuideTab>("reader");
  const [openPattern, setOpenPattern] = useState<string | null>(null);
  const readerRef = useRef<HTMLDivElement>(null);
  /**
   * A part to scroll to once the Reader shows (from the address's hash).
   * State, not a ref, so a hash followed while the Reader already shows
   * renders too, and the jump runs then, once, never on a later render.
   */
  const [jump, setJump] = useState<{ id: string } | null>(null);
  /**
   * Patterns mounts again on each opening of its tab, and its data panel
   * reads the workspace each time: its match is logged once a page visit.
   */
  const dataFitsLogged = useRef(false);
  const firstDataFits = useCallback(() => {
    if (dataFitsLogged.current) return false;
    dataFitsLogged.current = true;
    return true;
  }, []);

  // The reading place loads after mount: the server rendered the notes on.
  const [placeReady, setPlaceReady] = useState(false);
  useEffect(() => {
    let live = true;
    void Promise.resolve(useGuideReading.persist.rehydrate()).finally(() => {
      if (live) setPlaceReady(true);
    });
    return () => {
      live = false;
    };
  }, []);
  const showNotes = useGuideReading((s) => readReadingPlace(s).showNotes);

  // A #sg-<id> hash opens the Reader at that part.
  useEffect(() => {
    const open = () => {
      const hash = decodeURIComponent(window.location.hash.replace(/^#/, ""));
      if (!hash.startsWith("sg-") || !isGuideSectionId(hash.slice(3))) return;
      // A new object each time, so the same part followed again jumps again.
      setJump({ id: hash });
      setTab("reader");
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);
  useEffect(() => {
    if (!jump || tab !== "reader") return;
    setJump(null);
    document.getElementById(jump.id)?.scrollIntoView?.({ block: "start" });
    document.getElementById(`${jump.id}-heading`)?.focus({ preventScroll: true });
  }, [jump, tab]);

  const openFromUrl = useCallback((params: URLSearchParams) => {
    const names = ["tab", "pattern"].filter((n) => params.has(n));
    if (names.length === 0) return;
    const pattern = params.get("pattern");
    const t = params.get("tab");
    dropSearchParams(names);
    if (pattern && isPatternId(pattern)) {
      setTab("patterns");
      setOpenPattern(pattern);
    } else if (t === "patterns" || t === "reader") {
      setTab(t);
    }
  }, []);

  const hasExample = hasExampleMarks(log);

  const clearExample = () => {
    let removed: ScrumPatternMark[] = [];
    undoable({
      id: "scrum-guide-example-cleared",
      label: "Cleared the example",
      apply: () => {
        const current = findPatternLog(ws().scrumPatternLogs);
        if (!current) return;
        removed = current.marks.filter((m) => isExampleId(m.id));
        if (removed.length === 0) return;
        ws().upsertScrumPatternLog({
          ...current,
          marks: current.marks.filter((m) => !isExampleId(m.id)),
          updatedAt: new Date().toISOString(),
        });
      },
      revert: () => {
        const current = findPatternLog(ws().scrumPatternLogs);
        if (!current || removed.length === 0) return;
        // A pattern the team marked since keeps its real mark.
        const back = removed.filter((m) => !current.marks.some((x) => x.patternId === m.patternId));
        ws().upsertScrumPatternLog({ ...current, marks: [...current.marks, ...back] });
      },
    });
    focusAfterClearingExample();
  };

  const partForPrompts =
    useGuideReading((s) => readReadingPlace(s).last) ?? GUIDE_TOP_SECTIONS[0].id;

  return (
    <ToolPageWrapper
      toolId={TOOL_ID}
      title="Scrum Guide & Patterns"
      description="The 2020 Scrum Guide to read, and Scrum patterns to try."
      nextStep={{ preview: hydrated && hasExample }}
    >
      <OnSearchParams onChange={openFromUrl} />
      <div className="min-w-0 space-y-4">
        {hydrated && hasExample && <ExampleNotice onClear={clearExample} />}
        <Tabs value={tab} onValueChange={(v) => (v === "reader" || v === "patterns") && setTab(v)}>
          <TabsList className="grid h-auto w-full grid-cols-2 gap-1 border border-border bg-surface-deep sm:w-auto sm:inline-grid">
            <TabsTrigger value="reader" className={TAB}>
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              Read the Guide
            </TabsTrigger>
            <TabsTrigger value="patterns" className={TAB}>
              <Puzzle className="h-4 w-4" aria-hidden="true" />
              Patterns
            </TabsTrigger>
          </TabsList>
          {owner.settled && (
            <p className="mt-3 text-xs text-sub" data-testid="sg-saved-line">
              {owner.visitor ? SCRUM_GUIDE_SAVED_LINE.visitor : SCRUM_GUIDE_SAVED_LINE.owner}
            </p>
          )}

          {/* Kept mounted (and hidden) while Patterns shows: the Guide is server HTML. */}
          <TabsContent
            value="reader"
            forceMount
            className="mt-4 space-y-4 data-[state=inactive]:hidden"
          >
            <ReaderTools readerRef={readerRef} />
            <div
              ref={readerRef}
              className="group/sg min-w-0"
              data-notes={placeReady && !showNotes ? "off" : undefined}
            >
              {reader}
            </div>
          </TabsContent>

          <TabsContent value="patterns" className="mt-4">
            {!hydrated ? (
              <p role="status" className="text-sm text-sub">
                Loading your patterns…
              </p>
            ) : (
              <PatternsPanelLazy
                log={log}
                today={today}
                logEvent={logEvent}
                openPattern={openPattern}
                onOpened={() => setOpenPattern(null)}
                partId={partForPrompts}
                firstDataFits={firstDataFits}
              />
            )}
          </TabsContent>
        </Tabs>
      </div>
    </ToolPageWrapper>
  );
}
