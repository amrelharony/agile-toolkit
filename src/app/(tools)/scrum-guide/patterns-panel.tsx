"use client";

/**
 * The Patterns tab (loaded the first time it shows, with the catalog and
 * the matcher):
 * - What's the trouble?: a dozen troubles of our own, each pointing to
 *   the patterns worth a look, with no AI.
 * - Describe it: Ask Amr suggests patterns for the problem as typed, and
 *   Find without AI matches its words against the patterns' symptoms. The
 *   suggestions wait until the person marks one as trying (with Undo).
 * - Fits what your data shows: the workspace signals (runAntiPatternRules,
 *   on a copy without example rows) and the patterns they point to; hidden
 *   when nothing fires.
 * - The catalog, filtered by language and by the team's marks, each card
 *   with its mark (./pattern-card).
 * Then the export, the copyable prompts and the patterns' credit.
 *
 * Finding writes nothing. Every write goes through the team's one log,
 * checked against the row cap first; example marks are never counted, sent
 * or logged.
 */

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Puzzle, Search } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { AiButton, AiSuggestions } from "@/components/ai";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { AmrBeside, AmrStill } from "@/components/shared/amr-still";
import { EmptyState } from "@/components/shared/empty-state";
import { ChoicePicture } from "@/components/ink/choice-picture";
import { ExportButton } from "@/components/shared/export-button";
import { LoadExampleButton } from "@/components/tool-frame/example-data";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  MATCH_PROBLEM_MAX,
  matchPatternsFallback,
  matchPatternsInput,
  matchPatternsTask,
} from "@/lib/ai/tasks/scrum-guide.lite";
import type { AiSource } from "@/lib/ai/task-types";
import { useToolAi } from "@/lib/ai/use-tool-ai";
import { generateScrumGuidePrompts } from "@/lib/ai-prompts/scrum-guide";
import { cheer } from "@/lib/celebrate/cheer";
import { SCRUM_GUIDE_ACTIONS } from "@/lib/history/event-actions";
import { TROUBLE_ART } from "@/lib/ink/drawings/options/scrum-guide";
import { AMR_NO_MATCH_FILTER } from "@/lib/mascot/pictures/no-match-filter";
import { AMR_NO_MATCH_SEARCH } from "@/lib/mascot/pictures/no-match-search";
import { AMR_PATTERNS } from "@/lib/mascot/pictures/patterns";
import type { GuideSectionId } from "@/lib/scrum-guide/ids";
import {
  PATTERN_TROUBLES,
  SCRUM_PATTERN_CATALOG,
  patternsForSignal,
} from "@/lib/scrum-patterns/catalog";
import { SCRUM_PATTERNS_CREDIT, SCRUM_PATTERNS_SITE_URL } from "@/lib/scrum-patterns/credit";
import {
  SCRUM_PATTERNS_INDEX,
  SCRUM_PATTERN_LANGUAGES,
  type PatternId,
  type ScrumPatternLanguage,
} from "@/lib/scrum-patterns/ids";
import { cleanMatches, type PatternMatch } from "@/lib/scrum-patterns/match";
import {
  PATTERN_LOG_TOO_BIG,
  PATTERN_STATUS_LABEL,
  emptyPatternLog,
  findPatternLog,
  fitsPatternLog,
  languageLabel,
  markFor,
  patternName,
  realMarks,
  validatePatternNote,
  withMarkPatch,
  withStatus,
  withoutMark,
} from "@/lib/scrum-patterns/model";
import { PATTERN_MATCH_AI_SENDS } from "@/lib/site/learning-disclosure";
import { getWorkspaceSnapshot, useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  SCRUM_PATTERN_STATUSES,
  type HandoffLink,
  type ScrumPatternLog,
  type ScrumPatternMark,
  type ScrumPatternStatus,
  type Workspace,
} from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { isExampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";
import { undoable } from "@/lib/utils/undoable";
import { stillSaved } from "@/lib/utils/still-saved";
import { buildExample } from "./example";
import { patternsToMarkdown } from "./markdown";
import { PatternCard, patternCardId } from "./pattern-card";

type LogEvent = (action: string, payload?: Record<string, unknown>) => void;

export interface PatternsPanelProps {
  log: ScrumPatternLog | null;
  /** Today, once known ("" while prerendering). */
  today: string;
  logEvent: LogEvent;
  /** A pattern to open (from `?pattern=`), or null. */
  openPattern: string | null;
  onOpened: () => void;
  /** The part of the Guide the prompts explain. */
  partId: GuideSectionId;
  /**
   * True only the first time on this page visit: the panel mounts again on
   * each opening of its tab, and the data panel's match is logged once.
   */
  firstDataFits: () => boolean;
}

/** Said when the words match no pattern. */
export const NO_PATTERN_MATCH = "No pattern matched those words. Try a symptom above.";
/** Why Ask Amr and Find without AI can't run yet. */
export const DESCRIBE_FIRST = "Describe the problem first.";
/** The empty state's words. */
export const PATTERNS_EMPTY =
  "No patterns marked yet. Pick what the team is stuck on, or load an example.";

const STATUS_FILTERS = ["all", ...SCRUM_PATTERN_STATUSES, "unmarked"] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number];
const STATUS_FILTER_LABEL: Record<StatusFilter, string> = {
  all: "All",
  ...PATTERN_STATUS_LABEL,
  unmarked: "Not marked",
};
type LanguageFilter = "all" | ScrumPatternLanguage;

/** A chip in a filter: 44 px on touch, the pressed one outlined. */
const CHIP =
  "min-h-9 rounded-full border px-3 text-xs pointer-coarse:min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";
const chipPaint = (on: boolean) =>
  on
    ? "border-accent bg-accent/10 font-semibold text-text"
    : "border-border bg-card text-sub hover:border-accent hover:text-text";
const chipClass = (on: boolean) => cn(CHIP, chipPaint(on));

/** A trouble as a tile: its picture over the words. */
const TROUBLE_TILE =
  "flex min-w-0 flex-col items-center gap-1.5 rounded-lg border px-2 py-2.5 text-center text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

const ws = () => useWorkspaceStore.getState();
const ENTRY = new Map(SCRUM_PATTERNS_INDEX.map((p) => [p.id, p]));

/** The workspace without any example row the signals read (the rules keep some). */
function withoutExamples(w: Workspace): Workspace {
  const real = <T extends { id: string }>(list: readonly T[] | undefined) =>
    (list ?? []).filter((x) => !isExampleId(x.id));
  return {
    ...w,
    impediments: real(w.impediments),
    sprints: real(w.sprints),
    teamMembers: real(w.teamMembers),
    risks: real(w.risks),
    techDebt: real(w.techDebt),
  };
}

interface DataFit {
  signal: string;
  title: string;
  patterns: PatternId[];
}

/** Where focus goes once rendered: a card's name or its first status button. */
interface FocusRequest {
  /** The card's pattern ("" for the catalog's heading). */
  id: string;
  on: "name" | "status";
}

export function PatternsPanel({
  log,
  today,
  logEvent,
  openPattern,
  onOpened,
  partId,
  firstDataFits,
}: PatternsPanelProps) {
  const announce = useAnnounce();
  const describeId = useId();
  const ai = useToolAi(matchPatternsTask);
  const [problem, setProblem] = useState<string | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [describe, setDescribe] = useState("");
  const [describeNote, setDescribeNote] = useState<string | null>(null);
  const [found, setFound] = useState<{ items: PatternMatch[]; source: AiSource } | null>(null);
  const [language, setLanguage] = useState<LanguageFilter>("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [dataFits, setDataFits] = useState<DataFit[]>([]);
  const askRef = useRef<HTMLDivElement>(null);
  const catalogHeading = useRef<HTMLHeadingElement>(null);
  /**
   * A card to scroll to and focus once rendered ("" for the catalog's
   * heading). State, not a ref, so a request renders even when nothing else
   * changes (the filters already at All), and runs once: a new object each
   * time, so the same card asked for twice runs twice.
   */
  const [focusReq, setFocusReq] = useState<FocusRequest | null>(null);

  const realCount = realMarks(log).length;
  const marked = useMemo(() => realMarks(log).map((m) => m.patternId), [log]);
  const dayNow = () => today || todayLocalISO();

  /** Whether the Status filter keeps a card whose mark is `next` (undefined: no mark). */
  const keptByStatus = (next: ScrumPatternStatus | undefined) =>
    status === "all" || (status === "unmarked" ? next === undefined : next === status);

  /** The catalog's cards the filters keep, in the catalog's order. */
  const shown = SCRUM_PATTERN_CATALOG.filter((card) => {
    const entry = ENTRY.get(card.id);
    if (!entry) return false;
    if (language !== "all" && entry.language !== language) return false;
    return keptByStatus(markFor(log, card.id)?.status);
  });

  useEffect(() => {
    if (!focusReq) return;
    const card = focusReq.id ? document.getElementById(patternCardId(focusReq.id)) : null;
    if (!card) {
      catalogHeading.current?.focus();
      return;
    }
    card.scrollIntoView?.({ block: "start" });
    const target =
      focusReq.on === "status"
        ? card.querySelector<HTMLElement>("[data-status-button]")
        : card.querySelector<HTMLElement>("h4");
    target?.focus({ preventScroll: true });
  }, [focusReq]);

  /** Show a pattern's card: the filters cleared so it is there. */
  const showCard = useCallback((id: string) => {
    setLanguage("all");
    setStatus("all");
    setFocusReq({ id, on: "name" });
  }, []);

  useEffect(() => {
    if (!openPattern) return;
    showCard(openPattern);
    onOpened();
  }, [openPattern, showCard, onOpened]);

  // The workspace's signals, read once the tab opens, on a copy without examples.
  useEffect(() => {
    let live = true;
    void import("@/lib/analytics/anti-patterns")
      .then(({ runAntiPatternRules }) => {
        if (!live) return;
        const fits = runAntiPatternRules(withoutExamples(getWorkspaceSnapshot()))
          .map((s) => ({ signal: s.id, title: s.title, patterns: patternsForSignal(s.id) }))
          .filter((f) => f.patterns.length > 0);
        setDataFits(fits);
        // Once a page visit, not on every opening of the tab.
        if (fits.length > 0 && firstDataFits()) {
          logEvent(SCRUM_GUIDE_ACTIONS.PATTERNS_MATCHED, {
            source: "data",
            count: new Set(fits.flatMap((f) => f.patterns)).size,
          });
        }
      })
      .catch(() => {
        /* no signals this time: the section stays hidden */
      });
    return () => {
      live = false;
    };
    // Once per opening of the tab.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * Change the log; null when nothing changed or it wouldn't fit (said in
   * `problem`, unless `quiet`: the caller says it where it was asked).
   */
  const write = (
    fn: (current: ScrumPatternLog, now: string) => ScrumPatternLog,
    { quiet = false }: { quiet?: boolean } = {}
  ): ScrumPatternLog | null => {
    const now = new Date().toISOString();
    const current = findPatternLog(ws().scrumPatternLogs) ?? emptyPatternLog(now);
    const next = fn(current, now);
    if (next === current) return null;
    if (!fitsPatternLog(next)) {
      if (!quiet) setProblem(PATTERN_LOG_TOO_BIG);
      return null;
    }
    setProblem(null);
    ws().upsertScrumPatternLog(next);
    return next;
  };

  const currentMark = (id: string) => markFor(findPatternLog(ws().scrumPatternLogs), id);

  /** "Marked Kaizen Pulse as trying": said once, by the live region or an Undo toast. */
  const markedLine = (id: string, next: ScrumPatternStatus) =>
    `Marked ${patternName(id)} as ${PATTERN_STATUS_LABEL[next].toLowerCase()}`;

  /**
   * Set a status; true when it changed. Logs, and cheers a Trying → Using.
   * Announces the change unless `quiet` (the caller's Undo toast says it).
   */
  const applyStatus = (
    id: PatternId,
    next: ScrumPatternStatus,
    { quiet = false }: { quiet?: boolean } = {}
  ): boolean => {
    const before = currentMark(id);
    const done = write((l, now) => withStatus(l, id, next, { today: dayNow(), now }));
    if (!done) return false;
    logEvent(SCRUM_GUIDE_ACTIONS.PATTERN_MARKED, { patternId: id, status: next });
    if (before && !isExampleId(before.id) && before.status === "trying" && next === "using") {
      logEvent(SCRUM_GUIDE_ACTIONS.PATTERN_ADOPTED, { patternId: id });
      cheer("scrum-guide", "milestone");
    }
    if (!quiet) announce(`${markedLine(id, next)}.`);
    return true;
  };

  /** Put a pattern's mark back as it was (none: no mark). */
  const restoreMark = (id: string, saved: ScrumPatternMark | undefined) => {
    write((l, now) => {
      const rest = withoutMark(l, id, now);
      return saved ? { ...rest, marks: [...rest.marks, saved], updatedAt: now } : rest;
    });
  };

  /**
   * Where focus goes once a card's mark is `next` (undefined: removed).
   * When the Status filter now hides the card (with the focused button in
   * it), the next card's status buttons, or the one before, else the
   * catalog's heading, so focus never falls to the page. When it stays,
   * its own status buttons if `stay` (the pressed button went), else
   * nothing (focus is still on it).
   */
  const focusAfterMarkChange = (
    id: PatternId,
    next: ScrumPatternStatus | undefined,
    { stay }: { stay: boolean }
  ) => {
    if (keptByStatus(next)) {
      if (stay) setFocusReq({ id, on: "status" });
      return;
    }
    const at = shown.findIndex((c) => c.id === id);
    const neighbour = at < 0 ? undefined : (shown[at + 1] ?? shown[at - 1]);
    setFocusReq({ id: neighbour?.id ?? "", on: "status" });
  };

  /**
   * A card's status button. A real mark's change starts a new since day
   * (dropping the old one and its look back), so it comes with Undo, whose
   * toast says it; a first mark, or one over an example, is announced.
   */
  const onCardStatus = (id: PatternId, next: ScrumPatternStatus) => {
    const before = currentMark(id);
    const saved = before && !isExampleId(before.id) ? before : undefined;
    if (!applyStatus(id, next, { quiet: Boolean(saved) })) return;
    focusAfterMarkChange(id, next, { stay: false });
    if (!saved) return;
    undoable({
      id: `scrum-pattern-status-${id}`,
      label: markedLine(id, next),
      apply: () => {},
      revert: () => {
        // Only while the mark is as this change left it (a quick second
        // change shares the toast, and its Undo runs first).
        const now = currentMark(id);
        if (now?.id === saved.id && now.status === next) restoreMark(id, saved);
      },
    });
  };

  const removeMark = (id: PatternId) => {
    const saved = currentMark(id);
    if (!saved) return;
    undoable({
      id: `scrum-pattern-removed-${id}`,
      label: `Removed the mark on ${patternName(id)}`,
      apply: () => {
        if (write((l, now) => withoutMark(l, id, now)) && !isExampleId(saved.id)) {
          logEvent(SCRUM_GUIDE_ACTIONS.PATTERN_REMOVED, { patternId: id });
        }
      },
      revert: () => {
        if (!currentMark(id)) restoreMark(id, saved);
      },
    });
    focusAfterMarkChange(id, undefined, { stay: true });
  };

  const saveNote = (id: PatternId, text: string): string | null => {
    const error = validatePatternNote(text);
    if (error) return error;
    const mark = currentMark(id);
    const done = write((l, now) => withMarkPatch(l, id, { note: text }, now), { quiet: true });
    if (!done) return PATTERN_LOG_TOO_BIG;
    if (mark && !isExampleId(mark.id)) {
      logEvent(SCRUM_GUIDE_ACTIONS.PATTERN_NOTE_SAVED, { patternId: id });
    }
    announce(text.trim() ? "Note saved." : "Note cleared.");
    return null;
  };

  const lookBack = (id: PatternId) => {
    const mark = currentMark(id);
    const day = dayNow();
    if (!mark || mark.reviewedAt === day) {
      announce(`Already looked back at ${patternName(id)} today.`);
      return;
    }
    if (!write((l, now) => withMarkPatch(l, id, { reviewedAt: day }, now))) return;
    if (!isExampleId(mark.id)) logEvent(SCRUM_GUIDE_ACTIONS.PATTERN_REVIEWED, { patternId: id });
    announce(`Looked back at ${patternName(id)}.`);
  };

  const linksChange =
    (id: PatternId) => (update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]) => {
      const before = currentMark(id)?.sentTo ?? [];
      const nextLinks = update(before);
      const done = write((l, now) => withMarkPatch(l, id, { sentTo: nextLinks }, now));
      if (done && nextLinks.length > before.length) {
        logEvent(SCRUM_GUIDE_ACTIONS.PATTERN_SENT, { patternId: id, route: "retro-action" });
      }
    };

  const loadExample = () => {
    const done = write((l, now) => {
      const fresh = buildExample(new Date(now)).filter((m) => !markFor(l, m.patternId));
      return fresh.length > 0 ? { ...l, marks: [...l.marks, ...fresh], updatedAt: now } : l;
    });
    if (!done) return;
    announce("Loaded the example.");
    // "Load an example" goes with the empty state: focus the catalog's heading.
    setFocusReq({ id: "", on: "name" });
  };

  /* ── Describe it ───────────────────────────────────────────────── */

  const describeInput = () => matchPatternsInput(describe, marked);
  const showFound = (items: PatternMatch[], source: AiSource) => {
    setDescribeNote(null);
    setFound({ items, source });
    logEvent(SCRUM_GUIDE_ACTIONS.PATTERNS_MATCHED, {
      source: source === "ai" ? "ai" : "words",
      count: items.length,
    });
  };
  const findWithoutAi = () => {
    if (!describe.trim()) {
      setDescribeNote(DESCRIBE_FIRST);
      return;
    }
    showFound(cleanMatches(matchPatternsFallback(describeInput()).matches, marked), "fallback");
  };

  /**
   * Mark a suggestion as trying, with Undo, whose toast says it (nothing else
   * is announced). A pattern already marked Trying (on its card, or by Amr,
   * since the list showed) leaves the list with a word saying so. False (the
   * suggestion stays) only when the log is too big, said in the catalog's alert.
   */
  const acceptSuggestion = (m: PatternMatch): boolean => {
    const saved = currentMark(m.patternId);
    if (saved && !isExampleId(saved.id) && saved.status === "trying") {
      announce(`${patternName(m.patternId)} is already marked as trying.`);
      return true;
    }
    if (!applyStatus(m.patternId, "trying", { quiet: true })) return false;
    const put = currentMark(m.patternId);
    undoable({
      id: `scrum-pattern-tried-${m.patternId}`,
      kind: "success",
      label: markedLine(m.patternId, "trying"),
      // Already marked above, so a refusal could keep the suggestion.
      apply: () => {},
      // Its status or its look back changed since: that stays.
      revert: () => {
        if (!stillSaved(currentMark(m.patternId), put, patternName(m.patternId))) return;
        restoreMark(m.patternId, saved);
      },
    });
    return true;
  };

  const describeMessage =
    describeNote ?? (found && found.items.length === 0 ? NO_PATTERN_MATCH : "");

  const pickTrouble = (id: string) => {
    const next = trouble === id ? null : id;
    setTrouble(next);
    const picked = PATTERN_TROUBLES.find((t) => t.id === next);
    if (picked) {
      logEvent(SCRUM_GUIDE_ACTIONS.PATTERNS_MATCHED, {
        source: "symptom",
        count: picked.patterns.length,
      });
    }
  };
  const troublePicked = PATTERN_TROUBLES.find((t) => t.id === trouble);

  /* ── The catalog ───────────────────────────────────────────────── */

  const prompts = useMemo(() => {
    const pair: [PatternId, PatternId] = troublePicked
      ? [troublePicked.patterns[0], troublePicked.patterns[1]]
      : ["yesterdays-weather", "swarming-one-piece-continuous-flow"];
    return {
      toolName: "Scrum Guide & Patterns",
      prompts: generateScrumGuidePrompts({ partId, patternIds: pair }),
    };
  }, [partId, troublePicked]);

  const markdown = patternsToMarkdown(log, { today: today || undefined });

  /** A short list of patterns, each opening its card. */
  const patternList = (ids: readonly PatternId[], label: string) => (
    <ul aria-label={label} className="flex min-w-0 flex-wrap gap-1.5">
      {ids.map((id) => (
        <li key={id} className="min-w-0">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-auto md-fine:h-auto min-w-0 whitespace-normal text-left text-accent underline underline-offset-2"
            onClick={() => showCard(id)}
            aria-label={`Show ${patternName(id)}`}
          >
            {patternName(id)}
            {markFor(log, id)
              ? ` (${PATTERN_STATUS_LABEL[markFor(log, id)!.status].toLowerCase()})`
              : ""}
          </Button>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="min-w-0 space-y-6">
      {(log?.marks.length ?? 0) === 0 && (
        <EmptyState
          picture={AMR_PATTERNS}
          icon={Puzzle}
          action={<LoadExampleButton onLoad={loadExample} className="mt-4" />}
        >
          {PATTERNS_EMPTY}
        </EmptyState>
      )}

      <section aria-labelledby={`${describeId}-trouble`} className="min-w-0 space-y-2">
        <fieldset className="min-w-0">
          <legend id={`${describeId}-trouble`} className="mb-2 text-base font-semibold text-text">
            What&apos;s the trouble?
          </legend>
          <div className="min-w-0 @container">
            <div className="grid grid-cols-2 gap-2 @md:grid-cols-3 @xl:grid-cols-4 @3xl:grid-cols-6">
              {PATTERN_TROUBLES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={trouble === t.id}
                  onClick={() => pickTrouble(t.id)}
                  className={cn(TROUBLE_TILE, chipPaint(trouble === t.id))}
                >
                  <ChoicePicture drawing={TROUBLE_ART[t.id]} chosen={trouble === t.id} />
                  <span className="min-w-0 max-w-full break-words">{t.label}</span>
                </button>
              ))}
            </div>
          </div>
        </fieldset>
        {troublePicked && (
          <div className="min-w-0 rounded-lg border border-border bg-surface p-3">
            <p className="mb-1 text-sm text-text">Patterns for “{troublePicked.label}”:</p>
            {patternList(troublePicked.patterns, `Patterns for ${troublePicked.label}`)}
          </div>
        )}
      </section>

      <section aria-labelledby={`${describeId}-describe`} className="min-w-0 space-y-2">
        <h3 id={`${describeId}-describe`} className="text-base font-semibold text-text">
          Describe it
        </h3>
        <Label htmlFor={describeId} className="text-sm">
          What keeps happening?
        </Label>
        <Textarea
          id={describeId}
          value={describe}
          rows={3}
          maxLength={MATCH_PROBLEM_MAX}
          placeholder="e.g. urgent requests break our sprint"
          onChange={(e) => {
            setDescribe(e.target.value);
            if (describeNote) setDescribeNote(null);
          }}
        />
        <div ref={askRef} className="flex min-w-0 flex-wrap items-start gap-2">
          <AiButton
            task={matchPatternsTask}
            input={describeInput}
            label="Ask Amr"
            fallbackLabel="Find without AI"
            disabledReason={describe.trim() ? null : DESCRIBE_FIRST}
            onResult={(data, meta) => showFound(cleanMatches(data.matches, marked), meta.source)}
          />
          {ai.available && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={findWithoutAi}
            >
              <Search aria-hidden="true" />
              Find without AI
            </Button>
          )}
        </div>
        {(ai.available || ai.reason === "loading") && (
          <p className="text-xs text-sub">{PATTERN_MATCH_AI_SENDS}</p>
        )}
        <div className={describeMessage ? "flex items-center gap-3" : "contents"}>
          {describeMessage === NO_PATTERN_MATCH && (
            <AmrStill picture={AMR_NO_MATCH_SEARCH} size="xs" decorative />
          )}
          <p
            role="status"
            className={describeMessage ? "min-w-0 flex-1 text-xs text-sub" : "sr-only"}
          >
            {describeMessage}
          </p>
        </div>
        {found && found.items.length > 0 && (
          <AiSuggestions
            items={found.items}
            source={found.source}
            title="Patterns that may fit"
            acceptLabel="Mark as trying"
            pickOne
            itemKey={(m) => m.patternId}
            render={(m) => ({ title: patternName(m.patternId), detail: m.why })}
            onAccept={(m) => acceptSuggestion(m)}
            onDismiss={() => setFound(null)}
            returnFocus={() => askRef.current?.querySelector<HTMLElement>("button")}
          />
        )}
      </section>

      {dataFits.length > 0 && (
        <section aria-labelledby={`${describeId}-data`} className="min-w-0 space-y-2">
          <h3 id={`${describeId}-data`} className="text-base font-semibold text-text">
            Fits what your data shows
          </h3>
          <ul className="space-y-2">
            {dataFits.map((f) => (
              <li key={f.signal} className="min-w-0 rounded-lg border border-border bg-surface p-3">
                <p className="mb-1 text-sm text-text">{f.title}</p>
                {patternList(f.patterns, `Patterns for ${f.title}`)}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby={`${describeId}-catalog`} className="min-w-0 space-y-3">
        <h3
          id={`${describeId}-catalog`}
          ref={catalogHeading}
          tabIndex={-1}
          className="rounded-sm text-base font-semibold text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Scrum patterns
        </h3>
        <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:flex-wrap">
          <fieldset className="min-w-0">
            <legend className="mb-1 text-xs font-medium text-sub">Language</legend>
            <div className="flex min-w-0 flex-wrap gap-1.5">
              {(["all", ...SCRUM_PATTERN_LANGUAGES] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  aria-pressed={language === l}
                  onClick={() => setLanguage(l)}
                  className={chipClass(language === l)}
                >
                  {l === "all" ? "All" : languageLabel(l)}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="min-w-0">
            <legend className="mb-1 text-xs font-medium text-sub">Status</legend>
            <div className="flex min-w-0 flex-wrap gap-1.5">
              {STATUS_FILTERS.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={status === s}
                  onClick={() => setStatus(s)}
                  className={chipClass(status === s)}
                >
                  {STATUS_FILTER_LABEL[s]}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
        <p className="text-xs text-sub">
          {shown.length === SCRUM_PATTERN_CATALOG.length
            ? `All ${shown.length} patterns.`
            : `${shown.length} of ${SCRUM_PATTERN_CATALOG.length} patterns.`}{" "}
          {realCount > 0 && `The team marked ${realCount}.`}
        </p>
        {problem && (
          <p role="alert" className="text-sm text-danger">
            {problem}
          </p>
        )}
        {shown.length === 0 ? (
          <AmrBeside picture={AMR_NO_MATCH_FILTER}>
            <p className="text-sm text-sub">No pattern has that mark yet.</p>
          </AmrBeside>
        ) : (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2">
            {shown.map((card) => {
              const entry = ENTRY.get(card.id)!;
              return (
                <PatternCard
                  key={card.id}
                  entry={entry}
                  card={card}
                  mark={markFor(log, card.id)}
                  onStatus={(s) => onCardStatus(card.id, s)}
                  onSaveNote={(text) => saveNote(card.id, text)}
                  onLookBack={() => lookBack(card.id)}
                  onRemove={() => removeMark(card.id)}
                  onLinksChange={linksChange(card.id)}
                  getLinks={() => currentMark(card.id)?.sentTo}
                />
              );
            })}
          </div>
        )}
      </section>

      <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
        <AiPromptGenerator config={prompts} />
        <ExportButton
          filename="scrum-patterns"
          markdown={markdown}
          clipboardText={markdown}
          context="patterns"
        />
      </div>
      <p className="text-xs text-sub">
        {SCRUM_PATTERNS_CREDIT.replace(/ on the Scrum Patterns site\.$/, " on the ")}
        <a
          href={SCRUM_PATTERNS_SITE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-sm text-accent underline underline-offset-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Scrum Patterns site
        </a>
        .
      </p>
    </div>
  );
}
