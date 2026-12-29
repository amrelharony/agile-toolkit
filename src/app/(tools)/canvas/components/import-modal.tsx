"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useFocusTrap } from "@/hooks/use-focus-trap";
import { X, FileInput } from "lucide-react";
import { ToolPicture } from "@/components/ink/tool-picture";
import { getToolById } from "@/lib/constants/tools";
import { cn } from "@/lib/utils";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  importFromRisks,
  importFromStories,
  importFromOkrs,
} from "@/lib/whiteboard/cross-tool-import";
import { parseJiraCsv, issuesToCards, jiraSkippedText } from "@/lib/whiteboard/jira-import";
import { parseDiagramCsv, diagramToObjects } from "@/lib/whiteboard/smart-diagrams";
import { parseCsv, rowsToTable } from "@/lib/whiteboard/csv-to-table";
import { fitTable, PASTE_TABLE_MAX_COLS, PASTE_TABLE_MAX_ROWS } from "@/lib/whiteboard/paste-text";
import { claimPanelEscape, escapeTakenAbove } from "@/lib/whiteboard/keyboard";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { CANVAS_ACTIONS } from "@/lib/history/event-actions";
import { emitSignal } from "@/lib/signals/signal-bus";
import { signalGamification } from "@/lib/gamification/signal";
import type { Rect } from "@/lib/geometry/bbox";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { useCompactBoard } from "@/hooks/use-compact-board";
import { BoardDialogFrame } from "./board-dialog-frame";
import { canvasAuthorInPublic } from "../lib/canvas-author";
import { stampNewObjects } from "../lib/create-object";
import { placeImport } from "../lib/import-place";
import { pushBoardSnapshot } from "../use-undo-stack";

interface Props {
  boardId: string;
  onClose: () => void;
  /** The box the import covers on the board, just before the dialog closes: the canvas fits the view to it. */
  onApplied?: (rect: Rect) => void;
}

/** The drawing of the tool a source is kept in; lines without paint while it has nothing to give. */
function SourcePicture({ toolId, empty }: { toolId: string; empty: boolean }) {
  const tool = getToolById(toolId);
  return tool ? <ToolPicture tool={tool} className={empty ? "grayscale" : undefined} /> : null;
}

/** What the table box says of rows and columns past what a table on the board holds, or null. */
function tableLeftOutText(rows: number, cols: number): string | null {
  if (rows === 0 && cols === 0) return null;
  const left = [
    ...(rows > 0 ? [`${rows} row${rows === 1 ? "" : "s"}`] : []),
    ...(cols > 0 ? [`${cols} column${cols === 1 ? "" : "s"}`] : []),
  ].join(" and ");
  return `A table on the board holds ${PASTE_TABLE_MAX_ROWS} rows and ${PASTE_TABLE_MAX_COLS} columns: ${left} will be left out.`;
}

export function ImportModal({ boardId, onClose, onApplied }: Props) {
  // Stable callback ref so the keydown effect doesn't re-register on
  // every parent render (the canvas typically passes an inline
  // `onClose={() => setShowImport(false)}`).
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Esc closes the modal. Bubble phase (not capture) so form fields
  // inside the modal — Jira CSV textarea, diagram CSV textarea —
  // get first crack at Esc (IME composition, native autocomplete
  // dismissal). Capture-phase would otherwise eat in-progress input.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // A menu or popover above closed on this Escape; it wasn't ours.
      if (escapeTakenAbove(e)) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
      ) {
        return;
      }
      // Marked handled, so the board's own Escape (clear the selection)
      // stands down: closing the modal never clears the selection.
      claimPanelEscape(e);
      onCloseRef.current();
    };
    // On document, not window: document's listeners run before window's,
    // where the board's shortcuts listen, so the Escape is marked handled
    // in time whichever mounted first.
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  const stories = useWorkspaceStore((s) => s.stories);
  const risks = useWorkspaceStore((s) => s.risks);
  const okrs = useWorkspaceStore((s) => s.okrs);
  const upsertMany = useWorkspaceStore((s) => s.upsertWhiteboardObjects);
  const { log } = useHistoryLogger("canvas");

  /**
   * THIS board's objects as they are at the click, not at the last render:
   * a peer may have added some since. The importers look among them for what
   * they made the last time (an item on another board is not it), and
   * placeImport puts the import above and beside them.
   */
  const onThisBoard = () =>
    (useWorkspaceStore.getState().whiteboardObjects ?? []).filter((o) => o.boardId === boardId);

  /**
   * `seeded` on the board, where placeImport says, and in view. Each object
   * new to the board is stamped as the importer's (lib/create-object), in
   * public (an import is no one's private writing); one an import run again
   * updates keeps its maker. An undo step of its own: without one, the next
   * Undo takes back the edit before the import too, and an import onto an
   * empty board can't be undone at all. Returns how many objects it wrote.
   */
  const addToBoard = (seeded: readonly WhiteboardObject[]): number => {
    const onBoard = onThisBoard();
    const { objects, bounds } = placeImport(seeded, onBoard);
    const byId = new Map(onBoard.map((o) => [o.id, o]));
    pushBoardSnapshot(boardId);
    upsertMany(stampNewObjects(objects, canvasAuthorInPublic(), byId));
    if (bounds) onApplied?.(bounds);
    return objects.length;
  };

  const sources = [
    {
      id: "stories" as const,
      toolId: "story-mapper",
      label: "Stories → Swimlane",
      count: stories.length,
      description:
        "Drop all backlog stories onto a 5-stage swimlane (backlog · todo · in progress · review · done).",
      run: () => importFromStories(boardId, stories, onThisBoard()),
    },
    {
      id: "risks" as const,
      toolId: "risk-register",
      label: "Risks → P × I Matrix",
      count: risks.length,
      description: "Plot every risk on a 5×5 probability × impact grid, colored by score band.",
      run: () => importFromRisks(boardId, risks, onThisBoard()),
    },
    {
      id: "okrs" as const,
      toolId: "okrs",
      label: "OKRs → Tree",
      count: okrs.length,
      description:
        "Lay out each Objective with its Key Results as a downward tree, connected by orthogonal arrows.",
      run: () => importFromOkrs(boardId, okrs, onThisBoard()),
    },
  ];

  // Jira CSV paste import (Phase 30). The user pastes a Jira Cloud CSV
  // export. It is read in the browser by the one Jira reader
  // (lib/jira/csv-export.ts, which Sprint Planning's import reads too) and
  // each issue becomes a Card laid out on a Kanban frame. Each card carries
  // sourceRef = { tool: "jira", entityId: key }, so pasting the export again
  // updates those cards instead of adding copies.
  const [jiraCsv, setJiraCsv] = useState("");
  const [jiraPreview, setJiraPreview] = useState<number | null>(null);
  // The rows the paste leaves out, and why, said under the box.
  const [jiraSkipped, setJiraSkipped] = useState<string | null>(null);
  const onJiraCsvChange = (text: string) => {
    setJiraCsv(text);
    if (text.trim().length === 0) {
      setJiraPreview(null);
      setJiraSkipped(null);
      return;
    }
    try {
      const result = parseJiraCsv(text);
      setJiraPreview(result.issues.length);
      setJiraSkipped(jiraSkippedText(result));
    } catch {
      setJiraPreview(0);
      setJiraSkipped(null);
    }
  };
  // Smart Diagrams CSV paste import (Phase 33). Recognises two shapes:
  // tree / org-chart (name,parent) and flowchart (from,to). Reuses our
  // treeLayout / forceLayout primitives. No external CSV parser dep.
  const [diagramCsv, setDiagramCsv] = useState("");
  const [diagramParsed, setDiagramParsed] = useState<ReturnType<typeof parseDiagramCsv> | null>(
    null
  );
  const onDiagramCsvChange = (text: string) => {
    setDiagramCsv(text);
    if (text.trim().length === 0) {
      setDiagramParsed(null);
      return;
    }
    try {
      setDiagramParsed(parseDiagramCsv(text));
    } catch {
      setDiagramParsed({ shape: "unknown", rows: [], error: "Parse failed." });
    }
  };
  // Table-from-CSV import. Pastes a plain CSV and creates a
  // WhiteboardTable. Row 0 is treated as a header row.
  const [tableCsv, setTableCsv] = useState("");
  const [tableRows, setTableRows] = useState<string[][] | null>(null);
  // What doesn't fit: a bigger table wouldn't reach anyone on a shared board.
  const [tableLeftOut, setTableLeftOut] = useState<string | null>(null);
  const onTableCsvChange = (text: string) => {
    setTableCsv(text);
    setTableLeftOut(null);
    if (text.trim().length === 0) {
      setTableRows(null);
      return;
    }
    try {
      const { rows, droppedRows, droppedCols } = fitTable(parseCsv(text));
      setTableRows(rows.length > 0 ? rows : null);
      setTableLeftOut(tableLeftOutText(droppedRows, droppedCols));
    } catch {
      setTableRows(null);
    }
  };
  const applyTable = () => {
    if (!tableRows || tableRows.length === 0) return;
    const table = rowsToTable(tableRows, boardId, { x: 0, y: 0 }, { headerRow: true });
    if (!table) return;
    addToBoard([table]);
    log(CANVAS_ACTIONS.IMPORT_PERFORMED, {
      source: "csv-table",
      rows: tableRows.length,
      cols: tableRows[0]?.length ?? 0,
    });
    emitSignal({
      kind: "whiteboard.crossToolImport",
      at: new Date().toISOString(),
      toolId: "canvas",
      payload: { source: "csv-table", boardId, count: 1 },
    });
    onClose();
  };

  const applyDiagram = () => {
    if (!diagramParsed || diagramParsed.rows.length === 0) return;
    const seeded = diagramToObjects(boardId, diagramParsed, { x: 0, y: 0 });
    if (seeded.length === 0) return;
    const count = addToBoard(seeded);
    log(CANVAS_ACTIONS.IMPORT_PERFORMED, {
      source: "smart-diagram",
      shape: diagramParsed.shape,
      count,
    });
    emitSignal({
      kind: "whiteboard.crossToolImport",
      at: new Date().toISOString(),
      toolId: "canvas",
      payload: {
        source: "smart-diagram",
        shape: diagramParsed.shape,
        boardId,
        count,
      },
    });
    onClose();
  };

  const applyJira = () => {
    const text = jiraCsv.trim();
    if (text.length === 0) return;
    const { issues } = parseJiraCsv(text);
    if (issues.length === 0) return;
    const count = addToBoard(issuesToCards(boardId, issues, onThisBoard()));
    log(CANVAS_ACTIONS.IMPORT_PERFORMED, { source: "jira", count });
    emitSignal({
      kind: "whiteboard.crossToolImport",
      at: new Date().toISOString(),
      toolId: "canvas",
      payload: { source: "jira", boardId, count },
    });
    onClose();
  };

  const apply = (kind: "stories" | "risks" | "okrs") => {
    const src = sources.find((s) => s.id === kind);
    if (!src || src.count === 0) return;
    const seeded = src.run();
    if (seeded.length === 0) return;
    const count = addToBoard(seeded);
    log(CANVAS_ACTIONS.IMPORT_PERFORMED, { source: kind, count });
    // "Data Migrator": workspace data (stories, risks, OKRs) imported.
    signalGamification("workspace-import", { source: kind });
    emitSignal({
      kind: "whiteboard.crossToolImport",
      at: new Date().toISOString(),
      toolId: "canvas",
      payload: { source: kind, boardId, count },
    });
    onClose();
  };

  // R10-deferred: focus-trap (WCAG 2.4.3).
  const compact = useCompactBoard();
  const dialogRef = useRef<HTMLDivElement>(null);
  // On wider screens; a compact board's sheet has a trap of its own.
  useFocusTrap(dialogRef, { active: !compact });
  // Ids tying each paste box to its heading + help text.
  const uid = useId();

  return (
    <BoardDialogFrame
      label="Import from another tool"
      title="Import"
      closeLabel="Close import"
      onClose={onClose}
      dialogRef={dialogRef}
      className="relative bg-surface border border-border rounded-xl p-4 sm:p-6 w-[min(42rem,calc(100vw-1.5rem))] max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain-strict"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close import dialog"
        className="compact-board:hidden absolute top-3 right-3 text-sub hover:text-text min-touch-coarse inline-flex items-center justify-center"
      >
        <X className="w-5 h-5" />
      </button>
      <h2 className="text-lg font-semibold text-text flex items-center gap-2 mb-1">
        <FileInput className="w-5 h-5 text-accent" />
        Import from workspace
      </h2>
      <p className="text-sm text-sub mb-5">
        Pull existing toolkit data onto this board. Imports append — they don&apos;t clear the
        board.
      </p>
      <div className="space-y-2">
        {sources.map((src) => (
          <button
            key={src.id}
            type="button"
            onClick={() => apply(src.id)}
            disabled={src.count === 0}
            className={`w-full text-left border rounded-lg p-3 transition-colors ${
              src.count === 0
                ? "border-border bg-surface-deep opacity-60 cursor-not-allowed"
                : "border-border bg-surface-deep hover:border-accent/40 hover:bg-accent/5"
            }`}
          >
            <span className="flex items-center gap-3">
              <SourcePicture toolId={src.toolId} empty={src.count === 0} />
              <span className="min-w-0 flex-1">
                <span className="mb-1 flex items-center justify-between gap-2">
                  <span className="font-semibold text-sm text-text">{src.label}</span>
                  <span
                    className={cn(
                      "shrink-0 rounded-[5px_4px_6px_4px/4px_6px_4px_5px] border px-1.5 py-px text-xs font-mono",
                      src.count === 0 ? "border-border text-sub" : "border-sub bg-card text-text"
                    )}
                  >
                    {src.count} {src.count === 1 ? "item" : "items"}
                  </span>
                </span>
                <span className="block text-xs text-sub">{src.description}</span>
              </span>
            </span>
          </button>
        ))}
      </div>

      {/* ─── Phase 30: Jira CSV paste import ─────────────────────── */}
      <div className="mt-5 pt-5 border-t border-border">
        <div className="flex items-center justify-between mb-2">
          <label htmlFor={`${uid}-jira`} className="font-semibold text-sm text-text">
            Jira → Kanban
          </label>
          <span className="text-xs font-mono text-sub">
            {jiraPreview !== null
              ? `${jiraPreview} issue${jiraPreview === 1 ? "" : "s"} detected`
              : "paste CSV"}
          </span>
        </div>
        <div id={`${uid}-jira-hint`} className="text-xs text-sub mb-2">
          Paste a Jira Cloud CSV export, header row first. Each issue becomes a card on a kanban
          frame (To Do / In Progress / Done). Files from other trackers may work, untested.
        </div>
        <textarea
          id={`${uid}-jira`}
          aria-describedby={
            jiraSkipped ? `${uid}-jira-hint ${uid}-jira-skipped` : `${uid}-jira-hint`
          }
          value={jiraCsv}
          onChange={(e) => onJiraCsvChange(e.target.value)}
          placeholder="Issue key,Summary,Status,Assignee,Story Points,..."
          className="w-full h-24 bg-surface-deep border border-border rounded p-2 text-xs font-mono text-text resize-none focus:outline-none focus:border-accent"
        />
        {jiraSkipped && (
          <p id={`${uid}-jira-skipped`} className="mt-1 break-words text-xs text-warning">
            {jiraSkipped}
          </p>
        )}
        <button
          type="button"
          onClick={applyJira}
          disabled={!jiraPreview || jiraPreview === 0}
          className="mt-2 px-3 py-1.5 rounded bg-accent/15 text-accent border border-accent/30 hover:bg-accent/20 text-xs disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Import {jiraPreview ?? 0} issue{jiraPreview === 1 ? "" : "s"}
        </button>
      </div>

      {/* ─── Phase 33: Smart Diagrams from CSV ─────────────────────
       * 2-column CSV becomes a tree or flowchart. Recognises common
       * headers (name,parent / from,to / source,target) plus
       * header-less data. Cycle-detect routes ambiguous shapes to
       * flowchart so we don't infinite-loop the tree layout. */}
      <div className="mt-5 pt-5 border-t border-border">
        <div className="flex items-center justify-between mb-2">
          <label htmlFor={`${uid}-diagram`} className="font-semibold text-sm text-text">
            Smart Diagram → Cards
          </label>
          <span className="text-xs font-mono text-sub">
            {diagramParsed
              ? diagramParsed.error
                ? "parse failed"
                : `${diagramParsed.rows.length} row${diagramParsed.rows.length === 1 ? "" : "s"} · ${diagramParsed.shape}`
              : "paste CSV"}
          </span>
        </div>
        <div id={`${uid}-diagram-hint`} className="text-xs text-sub mb-2">
          Paste a 2-column CSV. Tree shapes (<code className="text-text">name,parent</code> or{" "}
          <code className="text-text">name,reports_to</code>) auto-arrange as an org-chart. Flow
          shapes (<code className="text-text">from,to</code>) untangle via force-layout.
        </div>
        <textarea
          id={`${uid}-diagram`}
          aria-describedby={`${uid}-diagram-hint`}
          value={diagramCsv}
          onChange={(e) => onDiagramCsvChange(e.target.value)}
          placeholder={"name,parent\nCEO,\nVP Eng,CEO\nVP Sales,CEO\nDev Lead,VP Eng"}
          className="w-full h-24 bg-surface-deep border border-border rounded p-2 text-xs font-mono text-text resize-none focus:outline-none focus:border-accent"
        />
        {diagramParsed?.error && <p className="text-xs text-warning mt-1">{diagramParsed.error}</p>}
        <button
          type="button"
          onClick={applyDiagram}
          disabled={!diagramParsed || diagramParsed.rows.length === 0}
          className="mt-2 px-3 py-1.5 rounded bg-accent/15 text-accent border border-accent/30 hover:bg-accent/20 text-xs disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Import {diagramParsed?.rows.length ?? 0} row
          {diagramParsed?.rows.length === 1 ? "" : "s"} as {diagramParsed?.shape ?? "diagram"}
        </button>
      </div>

      {/* ─── CSV → Table ──────────────────────────────────────────
       * Paste any CSV; row 0 becomes the table header. Quoted
       * cells with embedded commas / quotes are handled by the
       * parser in csv-to-table.ts. */}
      <div className="mt-5 pt-5 border-t border-border">
        <div className="flex items-center justify-between mb-2">
          <label htmlFor={`${uid}-table`} className="font-semibold text-sm text-text">
            CSV → Table
          </label>
          <span className="text-xs font-mono text-sub">
            {tableRows
              ? `${tableRows.length} row${tableRows.length === 1 ? "" : "s"} · ${tableRows[0]?.length ?? 0} col${tableRows[0]?.length === 1 ? "" : "s"}`
              : "paste CSV"}
          </span>
        </div>
        <div id={`${uid}-table-hint`} className="text-xs text-sub mb-2">
          Row 0 is treated as the header. Quoted cells (
          <code className="text-text">{'"embedded, comma"'}</code>) and CRLF endings are handled.
        </div>
        <textarea
          id={`${uid}-table`}
          aria-describedby={
            tableLeftOut ? `${uid}-table-hint ${uid}-table-left-out` : `${uid}-table-hint`
          }
          value={tableCsv}
          onChange={(e) => onTableCsvChange(e.target.value)}
          placeholder={
            'Name,Role,Status\nAlex,PM,Active\nSara,Eng,Active\n"Jordan, Lee",QA,On leave'
          }
          className="w-full h-24 bg-surface-deep border border-border rounded p-2 text-xs font-mono text-text resize-none focus:outline-none focus:border-accent"
        />
        {tableLeftOut && (
          <p id={`${uid}-table-left-out`} className="mt-1 break-words text-xs text-warning">
            {tableLeftOut}
          </p>
        )}
        <button
          type="button"
          onClick={applyTable}
          disabled={!tableRows || tableRows.length === 0}
          className="mt-2 px-3 py-1.5 rounded bg-accent/15 text-accent border border-accent/30 hover:bg-accent/20 text-xs disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Import as table
        </button>
      </div>
    </BoardDialogFrame>
  );
}
