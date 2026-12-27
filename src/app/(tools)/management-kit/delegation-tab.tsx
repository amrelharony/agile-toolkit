"use client";

/**
 * The Delegation tab: boards of the decisions a team and its leader settle,
 * and the level of say each is agreed at (1, the leader decides alone, to
 * 7, entirely the team's call).
 *
 *   - Boards: a picker (off while a live round runs on the board), New
 *     board, Edit board and Delete board (with Undo; focus back on the
 *     picker). Deleting the live round's board asks first.
 *   - Areas: "Decision area" and Add area (Enter adds too), 40 at most; Edit
 *     and Delete (with Undo; focus on the next area's Edit, else the one
 *     before, else the input). Deleting an area the live round asks about
 *     asks first. Ask Amr for decision areas, or Suggest
 *     without AI, offers more: nothing is added until it's accepted, each
 *     accept with Undo. Its line shows only while the button will send.
 *   - Agree a level: Agreed level (with Undo; the level before goes into the
 *     area's history; changes in quick succession, as arrow keys make, are
 *     one agreement, logged once at the level it settles on), Check again
 *     by, Clear the level (with Undo), and Send
 *     to… Working Agreement rule. The first time every area has a level,
 *     the page logs the board agreed and Amr cheers.
 *
 * Every write reads the board clean, changes it, checks its size and stores
 * it, stamping updatedAt (the store stamps nothing). Example boards are
 * never sent, and nothing done to them is logged. History holds ids,
 * counts, levels, sources and routes, never what anyone typed.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "@/components/motion/transition-link";
import { nanoid } from "nanoid";
import { ArrowRight, ListPlus, Pencil, Plus, Scale, Trash2 } from "lucide-react";
import { AiButton, AiSuggestions } from "@/components/ai";
import { ActionRow } from "@/components/shared/action-row";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { AmrBeside } from "@/components/shared/amr-still";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { SectionCard } from "@/components/shared/section-card";
import { LoadExampleButton } from "@/components/tool-frame/example-data";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import {
  managementKitAreasInput,
  managementKitAreasTask,
  type ManagementKitAreasAiOutput,
} from "@/lib/ai/tasks/management-kit.lite";
import type { AiSource } from "@/lib/ai/task-types";
import { useToolAi } from "@/lib/ai/use-tool-ai";
import { generateManagementKitPrompts } from "@/lib/ai-prompts/management-kit";
import { cheer } from "@/lib/celebrate/cheer";
import { getToolById } from "@/lib/constants/tools";
import { MANAGEMENT_KIT_ACTIONS } from "@/lib/history/event-actions";
import {
  BOARD_DEFAULTS,
  BOARD_FULL,
  BOARD_TOO_BIG,
  addAreas,
  agreedCount,
  allAgreed,
  areaKey,
  areaTextProblem,
  areasText,
  fitsBoardRow,
  newAreaId,
  newBoard,
  newBoardId,
  readDelegationBoards,
  talkFirst,
  withAreaEdit,
  withBoardDetails,
  withLevel,
  withLevelFrom,
  withoutArea,
  type BoardDraft,
} from "@/lib/management-kit/model";
import { levelDef } from "@/lib/management-kit/decks";
import type { HandoffLink } from "@/lib/handoffs/types";
import { AMR_DELEGATION } from "@/lib/mascot/pictures/delegation";
import { AMR_FAR_APART } from "@/lib/mascot/pictures/far-apart";
import { AREAS_AI_LINE } from "@/lib/site/management-kit-disclosure";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  MANAGEMENT_KIT_MAX,
  TOOL_TEXT_MAX,
  type DelegationArea,
  type DelegationBoard,
  type DelegationLevel,
} from "@/lib/stores/workspace-types";
import { isExampleId } from "@/lib/utils/example-id";
import { undoable } from "@/lib/utils/undoable";
import { AreaEditForm, AreaRow, LevelHeader, liveSentTo } from "./area-row";
import { BoardForm } from "./board-form";
import { LIVE_PICKER_REASON, SELECT_CLASS } from "./fields";
import { delegationMarkdown } from "./delegation-markdown";
import { slug } from "./markdown-parts";

const KIT_TOOL = "management-kit";
const NO_AREAS: readonly string[] = [];

/** How long, after the last change, changes to one area's level still count as one agreement: the Undo toast's time. */
const LEVEL_RUN_MS = 8000;

/** One area's level changes, in quick succession, that count as one agreement. */
interface LevelRun {
  areaId: string;
  /** The area as it was before the first change: what its history keeps and Undo puts back. */
  old: DelegationArea;
  /** The level it is at now. */
  level: DelegationLevel;
  timer: ReturnType<typeof setTimeout>;
}

const ws = () => useWorkspaceStore.getState();
const nowIso = () => new Date().toISOString();

/** The board as stored now, read clean; null when it's gone. */
const readBoard = (id: string) =>
  readDelegationBoards(ws().delegationBoards).find((b) => b.id === id) ?? null;

/** The links tools named by the registry (hidden when a tool isn't there). */
const LINKS = [
  { id: "raci", text: (name: string) => `Map roles in the ${name}` },
  { id: "decision-log", text: (name: string) => `Record a decision in the ${name}` },
] as const;

export function DelegationTab({
  boards,
  shown,
  onShow,
  liveBoardId,
  liveAreaIds,
  guard,
  onLoadExample,
  today,
  onLog,
}: {
  boards: readonly DelegationBoard[];
  /** The board shown (the live round's while one is open). */
  shown: DelegationBoard | null;
  onShow: (id: string) => void;
  /** The board a live round is open on, or null. */
  liveBoardId: string | null;
  /** The areas the live round asks about (none while no round is open). */
  liveAreaIds: readonly string[];
  /** Run `go`, asking first while a live round is open (it ends the round). */
  guard: (what: string, go: () => void) => void;
  onLoadExample: () => void;
  /** Today (YYYY-MM-DD), "" while prerendering. */
  today: string;
  onLog: (action: string, payload?: Record<string, unknown>) => void;
}) {
  // A rule deleted in the Working Agreement un-marks its area as sent.
  useWorkspaceStore((s) => s.workingAgreements);
  const [form, setForm] = useState<"new" | "edit" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const tabRef = useRef<HTMLDivElement>(null);
  const live = liveBoardId !== null;

  // Edit board closes once its board has gone (deleted, or cleared with the example).
  useEffect(() => {
    if (form === "edit" && !shown) setForm(null);
  }, [form, shown]);

  /** Log for a real board only: nothing done to the example is history. */
  const logFor = (boardId: string, action: string, payload: Record<string, unknown>) => {
    if (!isExampleId(boardId)) onLog(action, payload);
  };

  /** Read clean, change, check the size, store. The board as stored after; null when nothing was. */
  const write = (
    id: string,
    fn: (b: DelegationBoard, now: string) => DelegationBoard
  ): DelegationBoard | null => {
    const cur = readBoard(id);
    if (!cur) return null;
    const next = fn(cur, nowIso());
    if (next === cur) return cur;
    if (!fitsBoardRow(next)) {
      setProblem(BOARD_TOO_BIG);
      return null;
    }
    setProblem(null);
    ws().upsertDelegationBoard(next);
    return next;
  };

  const focusLater = (selector: string, fallback?: string) =>
    setTimeout(() => {
      const root = tabRef.current;
      const el =
        root?.querySelector<HTMLElement>(selector) ??
        (fallback ? root?.querySelector<HTMLElement>(fallback) : null);
      el?.focus();
    }, 0);

  const createBoard = (v: BoardDraft) => {
    const b = newBoard(v, newBoardId(), nowIso());
    ws().upsertDelegationBoard(b);
    onLog(MANAGEMENT_KIT_ACTIONS.BOARD_CREATED, { boardId: b.id });
    setForm(null);
    onShow(b.id);
    focusLater("[data-area-add] input");
  };

  const saveDetails = (b: DelegationBoard, v: BoardDraft) => {
    write(b.id, (cur, now) => withBoardDetails(cur, v, now));
    setForm(null);
    focusLater("[data-board-edit]");
  };

  const deleteBoard = (b: DelegationBoard) => {
    const go = () => {
      const saved = (ws().delegationBoards ?? []).find((x) => x?.id === b.id) ?? b;
      undoable({
        id: `mk-board-remove-${b.id}`,
        label: `Deleted “${b.title}”`,
        apply: () => {
          ws().removeDelegationBoard(b.id);
          logFor(b.id, MANAGEMENT_KIT_ACTIONS.BOARD_REMOVED, { boardId: b.id });
        },
        revert: () => {
          if (!(ws().delegationBoards ?? []).some((x) => x?.id === b.id)) {
            ws().upsertDelegationBoard(saved);
          }
        },
      });
      const next = boards.find((x) => x.id !== b.id);
      if (next) onShow(next.id);
      setForm(null);
      focusLater("[data-board-picker]", "[data-new-board]");
    };
    if (b.id === liveBoardId) guard("Deleting this board", go);
    else go();
  };

  const startNew = () => guard("Starting a new board", () => setForm("new"));

  const boardsCard = (
    <SectionCard title="Delegation boards" icon={Scale} contentClassName="space-y-3">
      {boards.length === 0 ? (
        <EmptyState
          picture={AMR_DELEGATION}
          icon={Scale}
          padding="md"
          action={
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {form !== "new" && (
                <Button type="button" variant="outline" data-new-board onClick={startNew}>
                  <Plus aria-hidden="true" />
                  New board
                </Button>
              )}
              <LoadExampleButton onLoad={onLoadExample} />
            </div>
          }
        >
          No delegation board yet. Start one, or load an example.
        </EmptyState>
      ) : (
        <div className="flex min-w-0 flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1 basis-56 space-y-1">
            <label htmlFor="mk-board-picker" className="block text-sm text-text">
              Board
            </label>
            <select
              id="mk-board-picker"
              data-board-picker
              className={SELECT_CLASS}
              value={shown?.id ?? ""}
              disabled={live}
              aria-describedby={live ? "mk-board-picker-live" : undefined}
              onChange={(e) => onShow(e.target.value)}
            >
              {boards.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title || "Untitled board"}
                  {isExampleId(b.id) ? " (example)" : ""}
                </option>
              ))}
            </select>
            {live && (
              <p id="mk-board-picker-live" className="text-xs text-sub">
                {LIVE_PICKER_REASON}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <Button type="button" variant="outline" size="sm" data-new-board onClick={startNew}>
              <Plus aria-hidden="true" />
              New board
            </Button>
            {shown && (
              <>
                <IconButton
                  label={`Edit board: ${shown.title}`}
                  icon={<Pencil className="h-4 w-4" />}
                  data-board-edit
                  onClick={() => setForm(form === "edit" ? null : "edit")}
                />
                <IconButton
                  label={`Delete board: ${shown.title}`}
                  icon={<Trash2 className="h-4 w-4" />}
                  variant="danger-ghost"
                  onClick={() => deleteBoard(shown)}
                />
              </>
            )}
          </div>
        </div>
      )}
      {form === "new" && (
        <BoardForm
          initial={{ title: "", note: "", ...BOARD_DEFAULTS }}
          submitLabel="Create board"
          onSave={createBoard}
          onCancel={() => {
            setForm(null);
            focusLater("[data-new-board]");
          }}
        />
      )}
      {form === "edit" && shown && (
        <BoardForm
          key={shown.id}
          initial={{
            title: shown.title,
            note: shown.note ?? "",
            leader: shown.leader || BOARD_DEFAULTS.leader,
            team: shown.team || BOARD_DEFAULTS.team,
          }}
          submitLabel="Save"
          onSave={(v) => saveDetails(shown, v)}
          onCancel={() => {
            setForm(null);
            focusLater("[data-board-edit]");
          }}
        />
      )}
    </SectionCard>
  );

  return (
    <div ref={tabRef} className="space-y-5">
      {boardsCard}
      {shown && (
        <BoardView
          key={shown.id}
          board={shown}
          liveAreaIds={shown.id === liveBoardId ? liveAreaIds : NO_AREAS}
          guard={guard}
          today={today}
          problem={problem}
          onProblem={setProblem}
          write={write}
          logFor={logFor}
          focusLater={focusLater}
        />
      )}
    </div>
  );
}

function BoardView({
  board,
  liveAreaIds,
  guard,
  today,
  problem,
  onProblem,
  write,
  logFor,
  focusLater,
}: {
  board: DelegationBoard;
  /** The areas of this board the live round asks about (none when it runs elsewhere or not at all). */
  liveAreaIds: readonly string[];
  /** Run `go`, asking first while a live round is open (it ends the round). */
  guard: (what: string, go: () => void) => void;
  today: string;
  problem: string | null;
  /** Say why a write was refused, above the areas (null clears it). */
  onProblem: (problem: string | null) => void;
  write: (
    id: string,
    fn: (b: DelegationBoard, now: string) => DelegationBoard
  ) => DelegationBoard | null;
  logFor: (boardId: string, action: string, payload: Record<string, unknown>) => void;
  focusLater: (selector: string, fallback?: string) => void;
}) {
  const ai = useToolAi(managementKitAreasTask);
  const [openId, setOpenId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [found, setFound] = useState<{
    items: ManagementKitAreasAiOutput["areas"];
    source: AiSource;
  } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const askRef = useRef<HTMLDivElement>(null);
  const full = board.areas.length >= MANAGEMENT_KIT_MAX.areas;
  const agreed = agreedCount(board);
  const talk = talkFirst(board);
  const markdown = useMemo(() => delegationMarkdown(board, { today }), [board, today]);
  const promptConfig = useMemo(
    () => ({ toolName: "Management Kit", prompts: generateManagementKitPrompts(board) }),
    [board]
  );

  const add = useItemForm<{ text: string }, { text: string }, "text">({
    initial: { text: "" },
    validate: (d) => {
      const p = full ? BOARD_FULL : areaTextProblem(board, d.text);
      return p ? { ok: false, errors: { text: p } } : { ok: true, values: d };
    },
    onSave: ({ text }) => {
      const next = write(board.id, (b, now) => addAreas(b, [{ text }], newAreaId, now).board);
      if (next) {
        logFor(board.id, MANAGEMENT_KIT_ACTIONS.AREA_ADDED, {
          boardId: board.id,
          count: next.areas.length,
        });
      }
    },
  });

  /** Accept suggestions: those that fit go in, with one Undo; returns the indexes that didn't. */
  const accept = (items: readonly { text: string; situation?: string }[], source: AiSource) => {
    const cur = readBoard(board.id);
    if (!cur) return items.map((_, i) => i);
    const result = addAreas(cur, items, newAreaId, nowIso());
    const ids = new Set(result.added.map((a) => a.id));
    if (result.added.length > 0) {
      if (!fitsBoardRow(result.board)) {
        setNote(BOARD_TOO_BIG);
        return items.map((_, i) => i);
      }
      undoable({
        id: `mk-areas-accept-${board.id}`,
        label:
          result.added.length === 1
            ? `Added “${result.added[0].text}”`
            : `Added ${areasText(result.added.length)}`,
        apply: () => write(board.id, () => result.board),
        revert: () =>
          write(board.id, (b, now) =>
            b.areas.some((a) => ids.has(a.id))
              ? { ...b, areas: b.areas.filter((a) => !ids.has(a.id)), updatedAt: now }
              : b
          ),
      });
      logFor(board.id, MANAGEMENT_KIT_ACTIONS.AREAS_DRAFTED, {
        boardId: board.id,
        source: source === "ai" ? "ai" : "starter",
        count: result.added.length,
      });
    }
    const addedKeys = new Set(result.added.map((a) => areaKey(a.text)));
    const left = items.map((_, i) => i).filter((i) => !addedKeys.has(areaKey(items[i].text)));
    setNote(
      left.length > 0
        ? `${areasText(left.length)} didn't fit: ${result.full > 0 ? `${BOARD_FULL} ` : ""}Remove some to add more.`
        : null
    );
    return left;
  };

  const shownSuggestions = found
    ? found.items.filter(
        (i) => i.text.trim() && !board.areas.some((a) => areaKey(a.text) === areaKey(i.text))
      )
    : [];

  // Changes to one area's level in quick succession are one agreement: the
  // picker's arrow keys pick every level they pass on the way. The level
  // from before the first change is the one the history keeps and Undo puts
  // back, and the agreement is logged once, at the level it settled on,
  // when the run ends: the level panel closes or moves on, the Undo window
  // passes with no change, the level is cleared, or the board goes.
  const levelRun = useRef<LevelRun | null>(null);

  /** End the open run of changes, logging its agreement unless `log` is false (Undo took it back). */
  const endRun = (log: boolean) => {
    const run = levelRun.current;
    if (!run) return;
    levelRun.current = null;
    clearTimeout(run.timer);
    if (log && run.level !== run.old.level) {
      logFor(board.id, MANAGEMENT_KIT_ACTIONS.LEVEL_AGREED, {
        boardId: board.id,
        level: run.level,
      });
    }
  };
  // Timers, effects and the unmount reach the latest endRun through here.
  const endRunRef = useRef(endRun);
  endRunRef.current = endRun;

  useEffect(() => {
    if (levelRun.current && levelRun.current.areaId !== openId) endRunRef.current(true);
  }, [openId]);
  useEffect(() => () => endRunRef.current(true), []);

  /** Agree a level, with Undo; the board agreed (once every area has a level) is logged with a cheer. */
  const agree = (a: DelegationArea, level: DelegationLevel) => {
    const before = readBoard(board.id);
    const now = before?.areas.find((x) => x.id === a.id);
    if (!before || !now || now.level === level) return;
    if (levelRun.current && levelRun.current.areaId !== a.id) endRun(true);
    const run = levelRun.current;
    // The area as it was before this run of changes began.
    const old = run?.old ?? now;
    const after = withLevel(withLevelFrom(before, old), a.id, level, nowIso());
    if (!fitsBoardRow(after)) {
      onProblem(BOARD_TOO_BIG);
      return;
    }
    if (run) clearTimeout(run.timer);
    levelRun.current = {
      areaId: a.id,
      old,
      level,
      timer: setTimeout(() => endRunRef.current(true), LEVEL_RUN_MS),
    };
    undoable({
      id: `mk-level-${a.id}`,
      label: `Agreed “${a.text}” at ${levelDef(level).short}`,
      apply: () => write(board.id, (b, t) => withLevel(withLevelFrom(b, old), a.id, level, t)),
      revert: () => {
        if (levelRun.current?.areaId === a.id) endRun(false);
        restoreLevel(old, level);
      },
    });
    // The first time every area has a level: the milestone, and Amr's cheer in the same tick.
    if (!allAgreed(before) && allAgreed(after) && !isExampleId(board.id)) {
      onLogMilestone(after);
    }
  };

  const onLogMilestone = (after: DelegationBoard) => {
    logFor(board.id, MANAGEMENT_KIT_ACTIONS.BOARD_AGREED, {
      boardId: board.id,
      areas: after.areas.length,
    });
    cheer(KIT_TOOL, "agreed");
  };

  /**
   * Put an area's level back as it was (if the area is still on the board),
   * its note, rounds and where it was sent as they are now. `since` is the
   * level the change being undone left: a level agreed or cleared after it stays.
   */
  const restoreLevel = (old: DelegationArea, since: DelegationLevel | undefined) =>
    write(board.id, (b, now) => {
      const cur = b.areas.find((x) => x.id === old.id);
      if (!cur || cur.level !== since) return b;
      // Clearing took the check-again day with the level; without a level there is none.
      const day =
        old.level === undefined ? undefined : since === undefined ? old.reviewBy : cur.reviewBy;
      const back = withLevelFrom(b, old);
      return {
        ...back,
        areas: back.areas.map((x) => {
          if (x.id !== old.id) return x;
          const { reviewBy: _r, ...rest } = x;
          void _r;
          return day ? { ...rest, reviewBy: day } : rest;
        }),
        updatedAt: now,
      };
    });

  const clearLevel = (a: DelegationArea) => {
    // A run of changes on this area settles first: its level was agreed.
    if (levelRun.current?.areaId === a.id) endRun(true);
    const old = readBoard(board.id)?.areas.find((x) => x.id === a.id);
    if (!old || old.level === undefined) return;
    undoable({
      id: `mk-level-clear-${a.id}`,
      label: `Cleared the level of “${a.text}”`,
      apply: () => write(board.id, (b, now) => withLevel(b, a.id, null, now)),
      revert: () => restoreLevel(old, undefined),
    });
    focusLater(`[data-area-level="${a.id}"]`);
  };

  const removeArea = (a: DelegationArea, at: number) => {
    // The live round asks about it: deleting it would drop its answers, so ask first and end the round.
    if (liveAreaIds.includes(a.id)) guard("Deleting this area", () => deleteArea(a, at));
    else deleteArea(a, at);
  };

  const deleteArea = (a: DelegationArea, at: number) => {
    let index = at;
    let saved: DelegationArea = a;
    undoable({
      id: `mk-area-remove-${a.id}-${nanoid(6)}`,
      label: `Deleted “${a.text}”`,
      apply: () =>
        write(board.id, (b, now) => {
          const i = b.areas.findIndex((x) => x.id === a.id);
          if (i < 0) return b;
          index = i;
          saved = b.areas[i];
          return withoutArea(b, a.id, now);
        }),
      revert: () =>
        write(board.id, (b, now) => {
          if (b.areas.some((x) => x.id === a.id)) return b;
          if (b.areas.length >= MANAGEMENT_KIT_MAX.areas) return b;
          const areas = [...b.areas];
          areas.splice(Math.min(index, areas.length), 0, saved);
          return { ...b, areas, updatedAt: now };
        }),
    });
    if (openId === a.id) setOpenId(null);
    // On to the area that took its place, the one before, or the input (read
    // after the delete: after an ask, the board may have changed meanwhile).
    const left = readBoard(board.id)?.areas ?? [];
    const next = left[index] ?? left[index - 1];
    focusLater(next ? `[data-area-edit="${next.id}"]` : "[data-area-add] input");
  };

  const setReviewBy = (a: DelegationArea, day: string | null) =>
    write(board.id, (b, now) => withLevel(b, a.id, a.level ?? null, now, day));

  const linksChange =
    (a: DelegationArea) =>
    (update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]) => {
      const before = liveSentTo(readBoard(board.id)?.areas.find((x) => x.id === a.id)?.sentTo);
      const next = write(board.id, (b, now) => ({
        ...b,
        areas: b.areas.map((x) => {
          if (x.id !== a.id) return x;
          const links = update(x.sentTo);
          const { sentTo: _s, ...rest } = x;
          void _s;
          return links.length > 0 ? { ...rest, sentTo: links } : rest;
        }),
        updatedAt: now,
      }));
      const after = next?.areas.find((x) => x.id === a.id)?.sentTo ?? [];
      const sent = after.find(
        (l) => l.route === "agreement-rule" && !before.some((b) => b.targetId === l.targetId)
      );
      if (sent) {
        logFor(board.id, MANAGEMENT_KIT_ACTIONS.AREA_SENT, {
          boardId: board.id,
          route: sent.route,
        });
      }
    };

  return (
    <SectionCard
      title={board.title || "Untitled board"}
      titleSuffix={`${agreed} of ${areasText(board.areas.length)} agreed`}
      icon={ListPlus}
      contentClassName="space-y-4"
    >
      {board.note && <p className="break-words text-sm text-text">{board.note}</p>}
      <p className="break-words text-xs text-sub">
        Leader: {board.leader || BOARD_DEFAULTS.leader} · Team: {board.team || BOARD_DEFAULTS.team}
      </p>
      <ActionRow>
        <AiPromptGenerator config={promptConfig} />
        <ExportButton filename={`delegation-${slug(board.title)}`} markdown={markdown} />
      </ActionRow>
      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}

      {talk.length > 0 && (
        <div className="min-w-0 rounded-md border border-border bg-surface-deep p-3">
          <AmrBeside picture={AMR_FAR_APART} className="items-start">
            <p className="text-sm font-semibold text-text">Talk about this first</p>
            <p className="mt-1 text-xs text-sub">
              Picks spanned three levels or more, the widest first.
            </p>
            <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-sm text-text">
              {talk.map((a) => (
                <li key={a.id} className="break-words">
                  {a.text}
                </li>
              ))}
            </ol>
          </AmrBeside>
        </div>
      )}

      {board.areas.length === 0 ? (
        <AmrBeside picture={AMR_DELEGATION}>
          <p className="text-sm text-sub">
            No decision areas yet. Add the decisions that matter below.
          </p>
        </AmrBeside>
      ) : (
        <div className="min-w-0 space-y-2">
          <LevelHeader />
          <ol aria-label="Decision areas" className="space-y-2">
            {board.areas.map((a, at) =>
              editId === a.id ? (
                <AreaEditForm
                  key={a.id}
                  board={board}
                  area={a}
                  onDone={(edit) => {
                    if (edit) write(board.id, (b, now) => withAreaEdit(b, a.id, edit, now));
                    setEditId(null);
                    focusLater(`[data-area-edit="${a.id}"]`);
                  }}
                />
              ) : (
                <AreaRow
                  key={a.id}
                  board={board}
                  area={a}
                  open={openId === a.id}
                  today={today}
                  handlers={{
                    onToggleLevel: () => setOpenId(openId === a.id ? null : a.id),
                    onEdit: () => setEditId(a.id),
                    onDelete: () => removeArea(a, at),
                    onAgree: (level) => agree(a, level),
                    onClearLevel: () => clearLevel(a),
                    onReviewBy: (day) => setReviewBy(a, day),
                    getLinks: () => readBoard(board.id)?.areas.find((x) => x.id === a.id)?.sentTo,
                    onLinksChange: linksChange(a),
                  }}
                />
              )
            )}
          </ol>
        </div>
      )}

      <div data-area-add className="min-w-0">
        {full && <p className="mb-2 text-sm text-sub">{BOARD_FULL}</p>}
        <ItemForm form={add} submitLabel="Add area">
          <Field label="Decision area" error={add.errors.text} className="min-w-0">
            {(props) => (
              <Input
                {...props}
                value={add.draft.text}
                maxLength={TOOL_TEXT_MAX.short}
                disabled={full}
                placeholder="e.g. the release date"
                onChange={(e) => add.update({ text: e.target.value })}
              />
            )}
          </Field>
        </ItemForm>
      </div>

      <div className="min-w-0 space-y-2 border-t border-border pt-3">
        <div ref={askRef}>
          <AiButton
            task={managementKitAreasTask}
            input={() => managementKitAreasInput(readBoard(board.id) ?? board)}
            onResult={(data, meta) => {
              setNote(null);
              setFound({ items: data.areas, source: meta.source });
            }}
            label="Ask Amr for decision areas"
            fallbackLabel="Suggest without AI"
            disabledReason={full ? BOARD_FULL : null}
          />
        </div>
        {/* Said only while the button sends to the AI service (or may, while that's
            still being worked out): without AI nothing leaves this browser. */}
        {(ai.available || ai.reason === "loading") && (
          <p className="text-xs text-sub">{AREAS_AI_LINE}</p>
        )}
        {found &&
          (shownSuggestions.length > 0 ? (
            <AiSuggestions
              items={shownSuggestions}
              itemKey={(i) => areaKey(i.text)}
              source={found.source}
              title="Suggested decision areas"
              render={(i) => ({ title: i.text, ...(i.situation ? { detail: i.situation } : {}) })}
              onAccept={(i) => accept([i], found.source).length === 0}
              onAcceptAll={(items) => accept(items, found.source)}
              onDismiss={() => {
                setFound(null);
                setNote(null);
              }}
              returnFocus={() => askRef.current?.querySelector<HTMLButtonElement>("button")}
            />
          ) : (
            <p className="text-sm text-sub">Nothing new to suggest: the board already has these.</p>
          ))}
        {note && (
          <p role="status" className="text-sm text-sub">
            {note}
          </p>
        )}
      </div>

      <ToolLinks />
    </SectionCard>
  );
}

/** The RACI Matrix Builder and the Decision Log, by their registry names; hidden if one isn't there. */
function ToolLinks() {
  const links = LINKS.flatMap((l) => {
    const tool = getToolById(l.id);
    return tool ? [{ href: tool.path, text: l.text(tool.name) }] : [];
  });
  if (links.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {links.map((l) => (
        <li key={l.href}>
          <Link
            href={l.href}
            className="min-touch-coarse inline-flex items-center gap-1 text-accent underline-offset-2 hover:underline"
          >
            {l.text}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
