"use client";

/**
 * The Values tab: what each person cares about, then the values the team
 * agrees to work by.
 *
 *   - My sort: the deck (our 24 values, the five Scrum values marked, and
 *     up to ten of the person's own) on the cell board, in three piles:
 *     Matters most, Matters some and Matters less; a value left unsorted
 *     isn't counted. "My top five" is a second board whose tray is the
 *     Matters most pile. The person is optional, under the line on saving a
 *     sort with a name. Save sort (Save changes for one opened again), New
 *     sort, and the saved sorts, each opened again or deleted with Undo.
 *   - The team's values: a set's title, note and shortlist (2 to 10, from
 *     the deck and the team's own values). "Make the shortlist" fills it
 *     from the saved sorts' top fives, only from 3 sorts up and without
 *     names; with fewer, the host picks it by hand. The vote (the slot) puts
 *     it in order live or by counted hands. "Agree these values" (1 to 7,
 *     the top three checked) logs the milestone and Amr cheers; "Back to
 *     draft" has Undo.
 *   - What it looks like: up to three lines a value, from Ask Amr what it
 *     looks like or Use the cards' lines (nothing added until accepted,
 *     each accept with Undo), or typed; each edited in place, deleted with
 *     Undo, and sent to the Working Agreement as a rule (not a line still
 *     holding [brackets], nor an example's).
 *
 * The Team Canvas in Kickoff keeps its own list (the note says so). Every
 * write reads the set clean, checks its size and stores it, stamping
 * updatedAt. History holds ids, counts, sources and routes, never what
 * anyone typed or a name. Example rows are never sent or logged.
 */

import Link from "@/components/motion/transition-link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, FolderOpen, Gem, Pencil, Plus, Trash2 } from "lucide-react";
import { AiButton, AiSuggestions } from "@/components/ai";
import { CellBoard, type BoardArt } from "@/components/boards/cell-board";
import { SendToMenu } from "@/components/handoff/send-to-menu";
import { InkArt } from "@/components/ink/ink-art";
import { Meter } from "@/components/ink/meter";
import { ActionRow } from "@/components/shared/action-row";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { SectionCard } from "@/components/shared/section-card";
import { PersonPicker } from "@/components/team/person-picker";
import { LoadExampleButton } from "@/components/tool-frame/example-data";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  behaviourLinesFor,
  managementKitBehavioursInput,
  managementKitBehavioursTask,
  type ManagementKitBehavioursAiOutput,
} from "@/lib/ai/tasks/management-kit.lite";
import type { AiSource } from "@/lib/ai/task-types";
import { useToolAi } from "@/lib/ai/use-tool-ai";
import type { BoardCard } from "@/lib/boards/model";
import { cheer } from "@/lib/celebrate/cheer";
import { getToolById } from "@/lib/constants/tools";
import type { HandoffLink } from "@/lib/handoffs/types";
import { MANAGEMENT_KIT_ACTIONS } from "@/lib/history/event-actions";
import { PENNANT_ART, PILE_ART, SCRUM_RIBBON } from "@/lib/ink/drawings/options/management-kit";
import {
  VALUES_DECK,
  VALUES_PILE_LAYOUT,
  VALUES_TOP_LAYOUT,
  valueDef,
} from "@/lib/management-kit/decks";
import { dayLabel, readTeamValueSets, readValuesSorts } from "@/lib/management-kit/model";
import {
  SET_TOO_BIG,
  SORTS_MIN,
  addLines,
  agreeProblem,
  backToDraft,
  defaultAgreed,
  fitsSetRow,
  hasPlaceholder,
  lineRuleDescription,
  lineSendProblem,
  lineTextProblem,
  newLineId,
  newValueSet,
  newValueSetId,
  newValuesSortId,
  ownValueProblem,
  personalValuesSort,
  pilesFromCards,
  rankedShortlist,
  shortlistFromSorts,
  sortedCount,
  topCards,
  topFiveSorts,
  topFromCards,
  validateValueSet,
  valueMeaning,
  valueName,
  valuesPileCards,
  withAgreed,
  withLineText,
  withOwnValue,
  valueSetDraftOf,
  withValueSetDetails,
  withoutLine,
  type ValueSetDraft,
  type ValueSetField,
} from "@/lib/management-kit/sorts";
import { AMR_HEART } from "@/lib/mascot/pictures/heart";
import {
  BEHAVIOURS_AI_LINE,
  TEAM_VALUES_KICKOFF_NOTE,
  VALUES_SORT_NOTE,
} from "@/lib/site/management-kit-disclosure";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  MANAGEMENT_KIT_MAX,
  TOOL_TEXT_MAX,
  type ManagementKitCustomValue,
  type TeamValueLine,
  type TeamValueSet,
  type ValuesSort,
  type ValuesSortPile,
} from "@/lib/stores/workspace-types";
import { findRosterMember, useTeamRoster } from "@/lib/team/use-team-roster";
import { cutText } from "@/lib/utils/cut-text";
import { editedOver } from "@/lib/utils/edited-over";
import { isExampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";
import { undoable } from "@/lib/utils/undoable";
import { stillSaved } from "@/lib/utils/still-saved";
import { RULE_TEXT_MAX } from "@/lib/working-agreement/model";
import { LIVE_PICKER_REASON, SELECT_CLASS, uniqueNames } from "./fields";
import type { DocRequest } from "./management-kit-client";
import type { MkLiveRoom, MkLiveRoomRef } from "./live-slot";
import { slug, valueSetMarkdown, valuesSortMarkdown } from "./markdown";
import { AGREEMENT_RULE_LABEL, liveSentTo } from "./send-links";
import { useShownForm } from "./use-shown-form";
import { ValuesSlot } from "./values-slot";

const KIT_TOOL = "management-kit";

const PILE_BOARD_ART: BoardArt = {
  lane: (l) => {
    const heart = PILE_ART[l.id];
    return heart && <InkArt drawing={heart} still className="h-7 w-7 shrink-0" />;
  },
};

/** An agreed value's own pennant: the same on the shortlist, the sheet and its lines. */
function Pennant({ set, id, className }: { set: TeamValueSet; id: string; className: string }) {
  const drawing = PENNANT_ART[set.agreed.indexOf(id)];
  return drawing ? <InkArt drawing={drawing} still className={className} /> : null;
}
const ws = () => useWorkspaceStore.getState();
const nowIso = () => new Date().toISOString();

/** The set as stored now, read clean; null when it's gone. */
const readSet = (id: string) =>
  readTeamValueSets(ws().teamValueSets).find((s) => s.id === id) ?? null;

/** A person's sort being made or looked at. */
interface Draft {
  id: string | null;
  piles: Record<string, ValuesSortPile>;
  top: string[];
  custom: ManagementKitCustomValue[];
  person: string;
}

const blankDraft = (): Draft => ({ id: null, piles: {}, top: [], custom: [], person: "" });

const draftOf = (s: ValuesSort): Draft => ({
  id: s.id,
  piles: { ...s.piles },
  top: [...s.top],
  custom: [...(s.custom ?? [])],
  person: s.person ?? "",
});

/** A sort's name in lists and buttons: its person ("No name" without one) and day. */
const sortName = (s: ValuesSort) => `${s.person?.trim() || "No name"}, ${dayLabel(s.date)}`;

/** "1 value", "3 values". */
const valuesText = (n: number) => `${n} ${n === 1 ? "value" : "values"}`;

export function ValuesTab({
  slotKey,
  sorts,
  sets,
  shownSetId,
  onShowSet,
  open,
  live,
  blockedReason,
  guard,
  onLoadExample,
  onLiveChange,
  endRoomRef,
  onLog,
}: {
  slotKey: number;
  sorts: readonly ValuesSort[];
  sets: readonly TeamValueSet[];
  /** The set shown (the live round's while one is open). */
  shownSetId: string | null;
  onShowSet: (id: string | null) => void;
  /** A `?doc=` link to open a person's sort. */
  open: DocRequest | null;
  /** The values' live room, while one is open. */
  live: Extract<MkLiveRoom, { practice: "values" }> | null;
  blockedReason: string | null;
  guard: (what: string, go: () => void) => void;
  onLoadExample: () => void;
  onLiveChange: (room: MkLiveRoom | null) => void;
  endRoomRef: MkLiveRoomRef;
  onLog: (action: string, payload?: Record<string, unknown>) => void;
}) {
  const tabRef = useRef<HTMLDivElement>(null);
  const shown = sets.find((s) => s.id === shownSetId) ?? null;

  const focusLater = (selector: string, fallback?: string) =>
    setTimeout(() => {
      const root = tabRef.current;
      const el =
        root?.querySelector<HTMLElement>(selector) ??
        (fallback ? root?.querySelector<HTMLElement>(fallback) : null);
      el?.focus();
    }, 0);

  return (
    <div ref={tabRef} className="space-y-5">
      {sorts.length === 0 && sets.length === 0 && (
        <EmptyState
          picture={AMR_HEART}
          icon={Gem}
          padding="md"
          action={
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <LoadExampleButton onLoad={onLoadExample} />
            </div>
          }
        >
          No values sort or team values yet. Sort the cards below, or load an example.
        </EmptyState>
      )}
      <MySort sorts={sorts} open={open} onLog={onLog} focusLater={focusLater} />
      <TeamValues
        sets={sets}
        sorts={sorts}
        shown={shown}
        onShowSet={onShowSet}
        live={live}
        guard={guard}
        onLog={onLog}
        focusLater={focusLater}
        slot={
          (shown || live) && (
            <ValuesSlot
              key={slotKey}
              set={shown}
              onLiveChange={onLiveChange}
              endRoomRef={endRoomRef}
              onLog={onLog}
              blockedReason={blockedReason}
            />
          )
        }
      />
    </div>
  );
}

/* ── A person's sort ──────────────────────────────────────────────── */

function MySort({
  sorts,
  open,
  onLog,
  focusLater,
}: {
  sorts: readonly ValuesSort[];
  open: DocRequest | null;
  onLog: (action: string, payload?: Record<string, unknown>) => void;
  focusLater: (selector: string, fallback?: string) => void;
}) {
  const roster = useTeamRoster();
  const [draft, setDraft] = useState<Draft>(blankDraft);
  /** The sort as it was when it opened here: a save writes only what was changed since. */
  const base = useRef<Draft>(blankDraft());
  const show = (d: Draft) => {
    base.current = d;
    setDraft(d);
  };
  const [status, setStatus] = useState<string | null>(null);
  const opened = draft.id ? sorts.find((s) => s.id === draft.id) : undefined;
  // Read only while an example sort is open and still here.
  const readOnly = Boolean(opened && isExampleId(opened.id));
  const pileCards = useMemo(
    () => valuesPileCards({ piles: draft.piles, custom: draft.custom }),
    [draft.piles, draft.custom]
  );
  const top = useMemo(
    () => topCards({ piles: draft.piles, custom: draft.custom, top: draft.top }),
    [draft.piles, draft.custom, draft.top]
  );
  const shownSort = useMemo(
    () =>
      personalValuesSort(
        { ...draft, teamMemberId: undefined },
        draft.id ?? "draft",
        opened?.updatedAt ?? "",
        opened?.date ?? todayLocalISO(),
        opened
      ),
    [draft, opened]
  );
  const markdown = useMemo(() => valuesSortMarkdown(shownSort), [shownSort]);
  const sorted = [...sorts].sort(
    (a, b) => b.date.localeCompare(a.date) || (b.createdAt ?? "").localeCompare(a.createdAt ?? "")
  );
  const names = uniqueNames(sorted, sortName);

  useEffect(() => {
    if (!open) return;
    const s = readValuesSorts(ws().valuesSorts).find((x) => x.id === open.id);
    if (!s) return;
    base.current = draftOf(s);
    setDraft(base.current);
  }, [open]);

  // An example sort open when Clear example takes it away: back to a new sort.
  useEffect(() => {
    if (draft.id && isExampleId(draft.id) && !opened) setDraft(blankDraft());
  }, [draft.id, opened]);

  const onPiles = (next: BoardCard[]) => {
    const piles = pilesFromCards(next);
    setStatus(null);
    setDraft((d) => ({ ...d, piles, top: d.top.filter((id) => piles[id] === "most") }));
  };

  const onTop = (next: BoardCard[]) => {
    setStatus(null);
    setDraft((d) => ({ ...d, top: topFromCards(next) }));
  };

  const addOwn = (name: string, meaning: string): string | null => {
    const problem = ownValueProblem(draft.custom, name, meaning);
    if (problem) return problem;
    const { custom } = withOwnValue(draft.custom, name, meaning);
    setDraft((d) => ({ ...d, custom }));
    setStatus(null);
    return null;
  };

  const save = () => {
    if (readOnly) return;
    const existing = draft.id
      ? readValuesSorts(ws().valuesSorts).find((s) => s.id === draft.id)
      : undefined;
    const now = existing ? editedOver(draftOf(existing), base.current, draft) : draft;
    const member = findRosterMember(roster, now.person);
    const teamMemberId = member && !isExampleId(member.id) ? member.id : undefined;
    const id = existing?.id ?? newValuesSortId();
    const row = personalValuesSort(
      { ...now, teamMemberId },
      id,
      nowIso(),
      todayLocalISO(),
      existing
    );
    ws().upsertValuesSort(row);
    onLog(MANAGEMENT_KIT_ACTIONS.SORT_SAVED, {
      practice: "values",
      kind: "personal",
      moves: sortedCount(row),
    });
    base.current = draftOf(row);
    setDraft({ ...now, id });
    setStatus(existing ? "Saved the changes." : "Saved the sort.");
  };

  const newSort = () => {
    show(blankDraft());
    setStatus(null);
    focusLater("[data-values-board] button");
  };

  const removeSort = (s: ValuesSort) => {
    const at = sorted.findIndex((x) => x.id === s.id);
    undoable({
      id: `mk-values-sort-remove-${s.id}`,
      label: "Deleted the sort",
      apply: () => {
        ws().removeValuesSort(s.id);
        if (!isExampleId(s.id)) onLog(MANAGEMENT_KIT_ACTIONS.SORT_REMOVED, { practice: "values" });
      },
      revert: () => {
        if (!(ws().valuesSorts ?? []).some((x) => x?.id === s.id)) ws().upsertValuesSort(s);
      },
    });
    if (draft.id === s.id) setDraft(blankDraft());
    const left = sorted.filter((x) => x.id !== s.id);
    const next = left[at] ?? left[at - 1];
    focusLater(
      next ? `[data-values-open="${next.id}"]` : "[data-new-values-sort]",
      "[data-new-values-sort]"
    );
  };

  return (
    <>
      <SectionCard
        title={opened ? `My values: ${sortName(opened)}` : "My values"}
        icon={Gem}
        contentClassName="space-y-4"
      >
        <ActionRow>
          <Button type="button" variant="outline" size="sm" data-new-values-sort onClick={newSort}>
            <Plus aria-hidden="true" />
            New sort
          </Button>
          <ExportButton
            filename={`values-${slug(draft.person || "sort")}`}
            markdown={markdown}
            context="my values"
          />
        </ActionRow>
        <p className="text-sm text-text">
          {readOnly
            ? "An example sort, shown read only. Use New sort to make your own."
            : "Put each value in a pile. A value left in Not sorted yet isn't counted."}
        </p>
        <div data-values-board className="min-w-0">
          <CellBoard
            layout={VALUES_PILE_LAYOUT}
            cards={pileCards}
            onChange={onPiles}
            cardLabel={(c) => c.text}
            label="My values"
            disabled={readOnly}
            renderCard={(c) => <ValueCardBody id={c.ref ?? c.id} custom={draft.custom} />}
            art={PILE_BOARD_ART}
          />
        </div>
        <div className="min-w-0 space-y-2">
          <h3 className="text-sm font-semibold text-text">My top five</h3>
          {top.length === 0 ? (
            <p className="text-sm text-sub">Put values in Matters most first, then pick five.</p>
          ) : (
            <CellBoard
              layout={VALUES_TOP_LAYOUT}
              cards={top}
              onChange={onTop}
              // The pile board names the same values: these controls say which board.
              cardLabel={(c) => `Top five: ${c.text}`}
              label="My top five"
              disabled={readOnly}
            />
          )}
        </div>
        {!readOnly && (
          <OwnValueForm
            custom={draft.custom}
            onAdd={addOwn}
            label="Add a value of your own"
            dataKey="sort"
          />
        )}
        <PersonPicker
          label="Whose sort (optional)"
          value={draft.person}
          onChange={(person) => {
            setStatus(null);
            setDraft((d) => ({ ...d, person }));
          }}
          hint={VALUES_SORT_NOTE}
          placeholder="e.g. Sam"
          hideExamples
          offerAddToRoster={!readOnly}
          className="min-w-0"
        />
        {!readOnly && (
          <Button type="button" variant="toolkit" onClick={save}>
            {draft.id ? "Save changes" : "Save sort"}
          </Button>
        )}
        {status && (
          <p role="status" className="text-sm text-sub">
            {status}
          </p>
        )}
      </SectionCard>
      <SectionCard title="Saved values sorts" icon={FolderOpen} contentClassName="space-y-2">
        {sorted.length === 0 ? (
          <p className="text-sm text-sub">No saved sorts yet.</p>
        ) : (
          <ul className="space-y-2" aria-label="Saved values sorts">
            {sorted.map((s) => (
              <li
                key={s.id}
                className="flex min-w-0 flex-wrap items-center gap-2 rounded-md border border-border bg-surface p-2"
              >
                <p className="min-w-0 flex-1 basis-40 break-words text-sm text-text">
                  {names.get(s.id)}
                  {isExampleId(s.id) ? " (example)" : ""}
                  <span className="text-sub">
                    {" "}
                    · top five: {s.top.map((id) => valueName(id, s.custom)).join(", ") || "none"}
                  </span>
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-values-open={s.id}
                  aria-label={`Open values sort: ${names.get(s.id)}`}
                  onClick={() => {
                    show(draftOf(s));
                    setStatus(null);
                    focusLater("[data-values-board] button");
                  }}
                >
                  Open
                </Button>
                <IconButton
                  label={`Delete values sort: ${names.get(s.id)}`}
                  icon={<Trash2 className="h-4 w-4" />}
                  variant="danger-ghost"
                  onClick={() => removeSort(s)}
                />
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </>
  );
}

/** A value card's meaning, and the "Scrum value" chip on the five. */
function ValueCardBody({
  id,
  custom,
}: {
  id: string;
  custom: readonly ManagementKitCustomValue[];
}) {
  const deck = valueDef(id);
  const meaning = valueMeaning(id, custom);
  return (
    <div className="mt-1 flex min-w-0 flex-wrap items-center gap-1">
      {deck?.scrum && (
        <span className="inline-flex items-center gap-1 rounded-full border border-accent/40 px-1.5 py-0.5 text-xs text-text">
          <InkArt drawing={SCRUM_RIBBON} still className="-my-1 h-5 w-5 shrink-0" />
          Scrum value
        </span>
      )}
      {!deck && (
        <span className="rounded-full border border-border px-1.5 py-0.5 text-xs text-sub">
          Our own
        </span>
      )}
      {meaning && <p className="w-full min-w-0 break-words text-xs text-sub">{meaning}</p>}
    </div>
  );
}

/** Add a value of one's own (or the team's): a name and an optional meaning, ten at most. */
function OwnValueForm({
  custom,
  onAdd,
  label,
  dataKey,
}: {
  custom: readonly ManagementKitCustomValue[];
  /** The problem, or null once it's added. */
  onAdd: (name: string, meaning: string) => string | null;
  label: string;
  dataKey: string;
}) {
  const [name, setName] = useState("");
  const [meaning, setMeaning] = useState("");
  const [error, setError] = useState<string | null>(null);
  const full = custom.length >= MANAGEMENT_KIT_MAX.customValues;
  const add = () => {
    const problem = onAdd(name, meaning);
    setError(problem);
    if (!problem) {
      setName("");
      setMeaning("");
    }
  };
  return (
    <fieldset
      data-own-value={dataKey}
      className="min-w-0 space-y-2 rounded-md border border-border p-3"
    >
      <legend className="px-1 text-sm font-semibold text-text">{label}</legend>
      {full ? (
        <p className="text-sm text-sub">
          That&apos;s ten values of your own, the most there can be.
        </p>
      ) : (
        <>
          <div className="grid min-w-0 gap-2 sm:grid-cols-2">
            <Field label="Value" error={error ?? undefined} className="min-w-0">
              {(props) => (
                <Input
                  {...props}
                  value={name}
                  maxLength={MANAGEMENT_KIT_MAX.valueName}
                  placeholder="e.g. Patience"
                  onChange={(e) => {
                    setName(e.target.value);
                    setError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      add();
                    }
                  }}
                />
              )}
            </Field>
            <Field label="What it means (optional)" className="min-w-0">
              {(props) => (
                <Input
                  {...props}
                  value={meaning}
                  maxLength={MANAGEMENT_KIT_MAX.valueMeaning}
                  placeholder="e.g. We give things time"
                  onChange={(e) => setMeaning(e.target.value)}
                />
              )}
            </Field>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={add}>
            <Plus aria-hidden="true" />
            Add value
          </Button>
        </>
      )}
    </fieldset>
  );
}

/* ── The team's values ────────────────────────────────────────────── */

function TeamValues({
  sets,
  sorts,
  shown,
  onShowSet,
  live,
  guard,
  onLog,
  focusLater,
  slot,
}: {
  sets: readonly TeamValueSet[];
  sorts: readonly ValuesSort[];
  shown: TeamValueSet | null;
  onShowSet: (id: string | null) => void;
  live: Extract<MkLiveRoom, { practice: "values" }> | null;
  guard: (what: string, go: () => void) => void;
  onLog: (action: string, payload?: Record<string, unknown>) => void;
  focusLater: (selector: string, fallback?: string) => void;
  slot: React.ReactNode;
}) {
  const [form, setForm] = useShownForm(shown, sets);
  const [problem, setProblem] = useState<string | null>(null);
  const kickoff = getToolById("kickoff");
  const liveHere = Boolean(live && shown && live.setId === shown.id);
  const ordered = [...sets].sort(
    (a, b) => b.date.localeCompare(a.date) || (b.createdAt ?? "").localeCompare(a.createdAt ?? "")
  );

  /** Read clean, change, check the size, store. The set as stored after; null when nothing was. */
  const write = (id: string, fn: (s: TeamValueSet, now: string) => TeamValueSet) => {
    const cur = readSet(id);
    if (!cur) return null;
    const next = fn(cur, nowIso());
    if (next === cur) return cur;
    if (!fitsSetRow(next)) {
      setProblem(SET_TOO_BIG);
      return null;
    }
    setProblem(null);
    ws().upsertTeamValueSet(next);
    return next;
  };

  const create = (
    v: ValueSetDraft,
    fromSorts: { sorts: number; counts: Record<string, number> } | null
  ) => {
    const set = newValueSet(v, newValueSetId(), nowIso(), todayLocalISO(), fromSorts);
    ws().upsertTeamValueSet(set);
    onLog(MANAGEMENT_KIT_ACTIONS.TEAM_VALUES_SAVED, {
      setId: set.id,
      shortlist: set.shortlist.length,
    });
    setForm(null);
    onShowSet(set.id);
    focusLater("[data-set-edit]");
  };

  const saveDetails = (
    s: TeamValueSet,
    v: ValueSetDraft,
    fromSorts: { sorts: number; counts: Record<string, number> } | null,
    was: ValueSetDraft
  ) => {
    const next = write(s.id, (cur, now) => withValueSetDetails(cur, v, now, fromSorts, was));
    if (next && !isExampleId(s.id)) {
      onLog(MANAGEMENT_KIT_ACTIONS.TEAM_VALUES_SAVED, {
        setId: s.id,
        shortlist: next.shortlist.length,
      });
    }
    setForm(null);
    focusLater("[data-set-edit]");
  };

  const deleteSet = (s: TeamValueSet) => {
    const go = () => {
      const saved = (ws().teamValueSets ?? []).find((x) => x?.id === s.id) ?? s;
      undoable({
        id: `mk-values-remove-${s.id}`,
        label: `Deleted “${s.title}”`,
        apply: () => {
          ws().removeTeamValueSet(s.id);
          if (!isExampleId(s.id)) {
            onLog(MANAGEMENT_KIT_ACTIONS.TEAM_VALUES_REMOVED, { setId: s.id });
          }
        },
        revert: () => {
          if (!(ws().teamValueSets ?? []).some((x) => x?.id === s.id)) {
            ws().upsertTeamValueSet(saved);
          }
        },
      });
      const next = ordered.find((x) => x.id !== s.id);
      onShowSet(next?.id ?? null);
      setForm(null);
      focusLater("[data-set-picker]", "[data-new-set]");
    };
    if (live && live.setId === s.id) guard("Deleting this value set", go);
    else go();
  };

  const startNew = () => guard("Starting a new value set", () => setForm("new"));

  return (
    <SectionCard title="The team's values" icon={Gem} contentClassName="space-y-4">
      <div className="min-w-0 space-y-1">
        <p className="text-sm text-sub">{TEAM_VALUES_KICKOFF_NOTE}</p>
        {kickoff && (
          <Link
            href={kickoff.path}
            className="min-touch-coarse inline-flex items-center gap-1 text-sm text-accent underline-offset-2 hover:underline"
          >
            Open {kickoff.name}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        )}
      </div>
      {sets.length === 0 ? (
        <div className="space-y-2">
          <p className="text-sm text-sub">No team values yet. Start a set to pick them together.</p>
          {form !== "new" && (
            <Button type="button" variant="outline" data-new-set onClick={startNew}>
              <Plus aria-hidden="true" />
              New value set
            </Button>
          )}
        </div>
      ) : (
        <div className="flex min-w-0 flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1 basis-56 space-y-1">
            <label htmlFor="mk-set-picker" className="block text-sm text-text">
              Value set
            </label>
            <select
              id="mk-set-picker"
              data-set-picker
              className={SELECT_CLASS}
              value={shown?.id ?? ""}
              disabled={Boolean(live)}
              aria-describedby={live ? "mk-set-picker-live" : undefined}
              onChange={(e) => onShowSet(e.target.value)}
            >
              {ordered.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title || "Untitled set"}
                  {isExampleId(s.id) ? " (example)" : ""}
                </option>
              ))}
            </select>
            {live && (
              <p id="mk-set-picker-live" className="text-xs text-sub">
                {LIVE_PICKER_REASON}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <Button type="button" variant="outline" size="sm" data-new-set onClick={startNew}>
              <Plus aria-hidden="true" />
              New value set
            </Button>
            {shown && (
              <>
                <IconButton
                  label={`Edit value set: ${shown.title}`}
                  icon={<Pencil className="h-4 w-4" />}
                  data-set-edit
                  disabled={shown.agreed.length > 0 || liveHere}
                  onClick={() => setForm(form === "edit" ? null : "edit")}
                />
                <IconButton
                  label={`Delete value set: ${shown.title}`}
                  icon={<Trash2 className="h-4 w-4" />}
                  variant="danger-ghost"
                  onClick={() => deleteSet(shown)}
                />
              </>
            )}
          </div>
        </div>
      )}
      {shown && shown.agreed.length > 0 && (
        <p className="text-xs text-sub">Use Back to draft to change the shortlist.</p>
      )}
      {form === "new" && (
        <SetForm
          initial={{ title: "", note: "", shortlist: [], custom: [] }}
          sorts={sorts}
          submitLabel="Create set"
          onSave={create}
          onCancel={() => {
            setForm(null);
            focusLater("[data-new-set]");
          }}
        />
      )}
      {form === "edit" && shown && (
        <SetForm
          key={shown.id}
          initial={valueSetDraftOf(shown)}
          sorts={sorts}
          submitLabel="Save"
          onSave={(v, fromSorts, was) => saveDetails(shown, v, fromSorts, was)}
          onCancel={() => {
            setForm(null);
            focusLater("[data-set-edit]");
          }}
        />
      )}
      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}
      {shown && <Shortlist set={shown} />}
      {slot}
      {shown && (
        <>
          <Agree
            key={`${shown.id}-${shown.agreed.join(",")}-${shown.source ?? ""}-${shown.ballots ?? 0}-${shown.shortlist.join(",")}-${defaultAgreed(shown).join(",")}`}
            set={shown}
            liveHere={liveHere}
            write={write}
            onLog={onLog}
            focusLater={focusLater}
          />
          {/* Keyed by set: suggestions, a note or a line being edited belong to one set. */}
          <Lines key={shown.id} set={shown} write={write} onLog={onLog} focusLater={focusLater} />
        </>
      )}
    </SectionCard>
  );
}

/** A set's form: its title, its note, and its shortlist from the deck and the team's own values. */
function SetForm({
  initial,
  sorts,
  submitLabel,
  onSave,
  onCancel,
}: {
  initial: ValueSetDraft;
  sorts: readonly ValuesSort[];
  submitLabel: string;
  /** `was` is the set as the form last read it: what the values are held against. */
  onSave: (
    v: ValueSetDraft,
    fromSorts: { sorts: number; counts: Record<string, number> } | null,
    was: ValueSetDraft
  ) => void;
  onCancel: () => void;
}) {
  const [fromSorts, setFromSorts] = useState<{
    sorts: number;
    counts: Record<string, number>;
  } | null>(null);
  const form = useItemForm<ValueSetDraft, ValueSetDraft, ValueSetField>({
    initial,
    validate: validateValueSet,
    onSave: (v) => onSave(v, fromSorts, initial),
    resetOnSave: false,
  });
  const fromSaved = useMemo(() => shortlistFromSorts(sorts), [sorts]);
  // One sort a person counts, their newest, and only with a top five.
  const counted = topFiveSorts(sorts).length;
  useEffect(() => {
    form.formRef.current?.querySelector<HTMLInputElement>("input")?.focus();
  }, [form.formRef]);
  const picked = new Set(form.draft.shortlist);
  const toggle = (id: string, on: boolean) => {
    setFromSorts(null);
    form.update({
      shortlist: on
        ? [...form.draft.shortlist.filter((x) => x !== id), id]
        : form.draft.shortlist.filter((x) => x !== id),
    });
  };
  const full = form.draft.shortlist.length >= MANAGEMENT_KIT_MAX.shortlist;
  const all = [...VALUES_DECK.map((v) => v.id as string), ...form.draft.custom.map((c) => c.id)];
  return (
    <ItemForm form={form} submitLabel={submitLabel} onCancel={onCancel}>
      <div className="grid min-w-0 gap-3">
        <Field label="Title" error={form.errors.title} className="min-w-0">
          {(props) => (
            <Input
              {...props}
              value={form.draft.title}
              maxLength={TOOL_TEXT_MAX.short}
              placeholder="e.g. What we work by"
              onChange={(e) => form.update({ title: e.target.value })}
            />
          )}
        </Field>
        <Field label="What these values are for" error={form.errors.note} className="min-w-0">
          {(props) => (
            <Textarea
              {...props}
              rows={2}
              value={form.draft.note}
              maxLength={MANAGEMENT_KIT_MAX.setNote}
              placeholder="e.g. how we treat each other"
              onChange={(e) => form.update({ note: e.target.value })}
            />
          )}
        </Field>
        <div className="min-w-0 space-y-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!fromSaved}
            aria-describedby="mk-shortlist-from"
            onClick={() => {
              if (!fromSaved) return;
              setFromSorts({ sorts: fromSaved.sorts, counts: fromSaved.counts });
              form.update({ shortlist: fromSaved.shortlist });
            }}
          >
            Make the shortlist
          </Button>
          <p id="mk-shortlist-from" className="text-xs text-sub">
            {fromSaved
              ? `From ${fromSaved.sorts} saved sorts: the values the most top fives hold, without names.`
              : counted < SORTS_MIN
                ? `It needs at least ${SORTS_MIN} saved sorts with a top five (there ${counted === 1 ? "is" : "are"} ${counted}). Pick the shortlist by hand below.`
                : `The saved sorts' top fives hold fewer than ${MANAGEMENT_KIT_MAX.shortlistMin} of the deck's values. Pick the shortlist by hand below.`}
          </p>
        </div>
        <fieldset className="min-w-0 space-y-2">
          <legend className="text-sm font-semibold text-text">
            Shortlist ({form.draft.shortlist.length} of {MANAGEMENT_KIT_MAX.shortlist} at most)
          </legend>
          {form.errors.shortlist && (
            <p role="alert" className="text-sm text-danger">
              {form.errors.shortlist}
            </p>
          )}
          <ul className="grid min-w-0 gap-1 sm:grid-cols-2">
            {all.map((id) => {
              const on = picked.has(id);
              return (
                <li key={id} className="min-w-0">
                  <label className="flex min-h-11 min-w-0 items-center gap-2 text-sm text-text pointer-fine:md:min-h-9">
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={!on && full}
                      onChange={(e) => toggle(id, e.target.checked)}
                      className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                    />
                    <span className="min-w-0 break-words">
                      {valueName(id, form.draft.custom)}
                      {valueDef(id)?.scrum ? (
                        <span className="text-sub"> · Scrum value</span>
                      ) : null}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
        <OwnValueForm
          custom={form.draft.custom}
          label="Add a value of the team's own"
          dataKey="set"
          onAdd={(name, meaning) => {
            const problem = ownValueProblem(form.draft.custom, name, meaning);
            if (problem) return problem;
            const { custom, id } = withOwnValue(form.draft.custom, name, meaning);
            form.update({
              custom,
              shortlist:
                id && form.draft.shortlist.length < MANAGEMENT_KIT_MAX.shortlist
                  ? [...form.draft.shortlist, id]
                  : form.draft.shortlist,
            });
            return null;
          }}
        />
      </div>
    </ItemForm>
  );
}

/** A shortlist score's unit after 1, and after any other number. */
const UNITS = {
  points: ["point", "points"],
  sorts: ["top five", "top fives"],
  hands: ["hand", "hands"],
} as const;

/** The shortlist, most points (or hands) first. */
function Shortlist({ set }: { set: TeamValueSet }) {
  const ranked = rankedShortlist(set);
  const unit = set.points
    ? UNITS.points
    : set.counts
      ? UNITS[set.source === "sorts" ? "sorts" : "hands"]
      : null;
  const what = unit?.[1] ?? null;
  const most = ranked[0]?.score ?? 0;
  const markdown = useMemo(() => valueSetMarkdown(set), [set]);
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <h3 className="min-w-0 flex-1 basis-40 break-words text-sm font-semibold text-text">
          {set.title || "Untitled set"}
          {isExampleId(set.id) ? " (example)" : ""}
        </h3>
        <ExportButton
          filename={`values-${slug(set.title)}`}
          markdown={markdown}
          context={set.title}
        />
      </div>
      {set.note && <p className="break-words text-sm text-text">{set.note}</p>}
      <p className="text-xs text-sub">
        {what && set.ballots
          ? `The shortlist by ${what}, from ${set.ballots} ${set.ballots === 1 ? "person" : "people"}.`
          : "The shortlist, before any vote."}
      </p>
      <ol className="space-y-1 text-sm text-text @container" aria-label="The shortlist">
        {ranked.map((x) => (
          <li
            key={x.id}
            className="grid min-w-0 grid-cols-[1.5rem_minmax(0,1fr)] items-center gap-x-2 gap-y-1 @md:grid-cols-[1.5rem_minmax(0,1fr)_minmax(0,1fr)]"
          >
            <span className="h-6 w-6">
              <Pennant set={set} id={x.id} className="h-6 w-6" />
            </span>
            <span className="min-w-0 break-words">
              <span className="font-medium">{valueName(x.id, set.custom)}</span>
              {x.score !== null && unit && (
                <span className="text-sub">
                  {" "}
                  · {x.score} {x.score === 1 ? unit[0] : unit[1]}
                </span>
              )}
              {set.agreed.includes(x.id) && <span className="text-sub"> · agreed</span>}
            </span>
            {x.score !== null && most > 0 && (
              <Meter
                value={x.score}
                max={most}
                small
                fill={set.agreed.length > 0 && !set.agreed.includes(x.id) ? "bg-border" : undefined}
                className="col-start-2 @md:col-start-3"
              />
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Which values start checked (see `defaultAgreed`), in words. */
function checkedToStart(set: TeamValueSet): string {
  const n = defaultAgreed(set).length;
  if (n === set.shortlist.length) return "All are checked to start with.";
  if (!set.points && !set.counts) return "The first three are checked to start with.";
  if (n === 0) return "None is checked to start with: too many have equal scores.";
  if (n === 3) return "The top three are checked to start with.";
  return n > 3
    ? `The top ${n} are checked to start with, as equal scores share a place.`
    : `Only the top ${n === 1 ? "one is" : "two are"} checked to start with: the others have equal scores, or none.`;
}

/** Agree these values (1 to 7, the top three checked), or Back to draft with Undo. */
function Agree({
  set,
  liveHere,
  write,
  onLog,
  focusLater,
}: {
  set: TeamValueSet;
  liveHere: boolean;
  write: (id: string, fn: (s: TeamValueSet, now: string) => TeamValueSet) => TeamValueSet | null;
  onLog: (action: string, payload?: Record<string, unknown>) => void;
  focusLater: (selector: string, fallback?: string) => void;
}) {
  const [picked, setPicked] = useState<string[]>(() => defaultAgreed(set));
  const [error, setError] = useState<string | null>(null);
  const example = isExampleId(set.id);

  if (set.agreed.length > 0) {
    return (
      <div className="min-w-0 space-y-3 border-t border-border pt-5">
        <div className="taped ink-note min-w-0 space-y-3 p-4 pt-5 @container">
          <h3 className="text-sm font-semibold text-text">
            Our values{set.agreedAt ? `, agreed on ${dayLabel(set.agreedAt)}` : ""}
          </h3>
          <ul className="grid min-w-0 gap-x-6 gap-y-3 text-sm text-text @lg:grid-cols-2">
            {set.agreed.map((id) => (
              <li key={id} className="flex min-w-0 items-center gap-3">
                <Pennant set={set} id={id} className="h-14 w-14 shrink-0" />
                <span className="min-w-0 break-words">
                  <span className="font-display text-lg font-bold leading-tight">
                    {valueName(id, set.custom)}
                  </span>
                  {valueMeaning(id, set.custom) && (
                    <span className="text-sub">: {valueMeaning(id, set.custom)}</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-back-to-draft
          onClick={() => {
            const before = readSet(set.id);
            if (!before) return;
            undoable({
              id: `mk-values-agree-${set.id}`,
              label: "Back to draft",
              apply: () => write(set.id, (s, now) => backToDraft(s, now)),
              revert: () =>
                write(set.id, (s, now) => {
                  // Agreed on again since: the newer agreement stays.
                  if (!stillSaved(s.agreed, [], "the team's values", before.agreed)) return s;
                  return {
                    ...s,
                    agreed: before.agreed.filter((id) => s.shortlist.includes(id)),
                    ...(before.agreedAt ? { agreedAt: before.agreedAt } : {}),
                    updatedAt: now,
                  };
                }),
            });
            focusLater("[data-agree]");
          }}
        >
          Back to draft
        </Button>
      </div>
    );
  }

  const ranked = rankedShortlist(set);
  const agree = () => {
    const p = agreeProblem(set, picked);
    if (p) {
      setError(p);
      return;
    }
    const next = write(set.id, (s, now) => withAgreed(s, picked, now));
    if (!next) return;
    if (!example) {
      onLog(MANAGEMENT_KIT_ACTIONS.VALUES_AGREED, { setId: set.id, count: next.agreed.length });
      cheer(KIT_TOOL, "agreed");
    }
    focusLater("[data-back-to-draft]");
  };

  return (
    <fieldset className="min-w-0 space-y-2 border-t border-border pt-3" disabled={liveHere}>
      <legend className="text-sm font-semibold text-text">Values to agree</legend>
      {liveHere && <p className="text-xs text-sub">{LIVE_PICKER_REASON}</p>}
      <p className="text-xs text-sub">
        Pick up to {MANAGEMENT_KIT_MAX.teamValues}. {checkedToStart(set)}
      </p>
      <ul className="grid min-w-0 gap-1 sm:grid-cols-2">
        {ranked.map((x) => {
          const on = picked.includes(x.id);
          return (
            <li key={x.id} className="min-w-0">
              <label className="flex min-h-11 min-w-0 items-center gap-2 text-sm text-text pointer-fine:md:min-h-9">
                <input
                  type="checkbox"
                  checked={on}
                  disabled={!on && picked.length >= MANAGEMENT_KIT_MAX.teamValues}
                  onChange={(e) => {
                    setError(null);
                    setPicked((p) =>
                      e.target.checked
                        ? [...p.filter((i) => i !== x.id), x.id]
                        : p.filter((i) => i !== x.id)
                    );
                  }}
                  className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                />
                <span className="min-w-0 break-words">{valueName(x.id, set.custom)}</span>
              </label>
            </li>
          );
        })}
      </ul>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <Button type="button" variant="toolkit" data-agree onClick={agree}>
        Agree these values
      </Button>
    </fieldset>
  );
}

/** What each agreed value looks like: lines, typed or suggested, sent to the Working Agreement. */
function Lines({
  set,
  write,
  onLog,
  focusLater,
}: {
  set: TeamValueSet;
  write: (id: string, fn: (s: TeamValueSet, now: string) => TeamValueSet) => TeamValueSet | null;
  onLog: (action: string, payload?: Record<string, unknown>) => void;
  focusLater: (selector: string, fallback?: string) => void;
}) {
  // A rule deleted in the Working Agreement un-marks its line as sent.
  useWorkspaceStore((s) => s.workingAgreements);
  const ai = useToolAi(managementKitBehavioursTask);
  const [found, setFound] = useState<{
    items: ManagementKitBehavioursAiOutput["lines"];
    source: AiSource;
  } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const askRef = useRef<HTMLDivElement>(null);
  const example = isExampleId(set.id);
  const agreed = set.agreed.length > 0;
  const lines = set.lines ?? [];
  const full = lines.length >= MANAGEMENT_KIT_MAX.valueLines;

  const logFor = (action: string, payload: Record<string, unknown>) => {
    if (!example) onLog(action, payload);
  };

  const suggestions = found
    ? behaviourLinesFor(set, found.items).filter(
        (l) => !lines.some((x) => x.text.trim().toLowerCase() === l.text.trim().toLowerCase())
      )
    : [];

  /** Accept suggestions: those that fit go in, with one Undo; returns the indexes that didn't. */
  const accept = (
    items: readonly { valueId: string; text: string }[],
    source: AiSource
  ): number[] => {
    const cur = readSet(set.id);
    if (!cur) return items.map((_, i) => i);
    const result = addLines(cur, items, newLineId, nowIso());
    if (result.added.length > 0) {
      if (!fitsSetRow(result.set)) {
        setNote(SET_TOO_BIG);
        return items.map((_, i) => i);
      }
      const ids = new Set(result.added.map((l) => l.id));
      undoable({
        id: `mk-lines-accept-${set.id}`,
        label: result.added.length === 1 ? "Added a line" : `Added ${result.added.length} lines`,
        apply: () => write(set.id, () => result.set),
        revert: () =>
          write(set.id, (s, now) =>
            (s.lines ?? []).some((l) => ids.has(l.id)) ? withoutIds(s, ids, now) : s
          ),
      });
      logFor(MANAGEMENT_KIT_ACTIONS.BEHAVIOURS_DRAFTED, {
        setId: set.id,
        source: source === "ai" ? "ai" : "cards",
        count: result.added.length,
      });
    }
    const addedKeys = new Set(result.added.map((l) => l.text.trim().toLowerCase()));
    const left = items
      .map((_, i) => i)
      .filter((i) => !addedKeys.has(items[i].text.trim().toLowerCase()));
    setNote(
      left.length > 0
        ? `${left.length} ${left.length === 1 ? "line" : "lines"} didn't fit: a value keeps ${MANAGEMENT_KIT_MAX.linesPerValue} lines at most.`
        : null
    );
    return left;
  };

  const removeLine = (l: TeamValueLine) => {
    const order = set.agreed.flatMap((v) => lines.filter((x) => x.valueId === v));
    const at = order.findIndex((x) => x.id === l.id);
    let index = lines.findIndex((x) => x.id === l.id);
    undoable({
      id: `mk-line-remove-${l.id}`,
      label: "Deleted the line",
      apply: () =>
        write(set.id, (s, now) => {
          index = (s.lines ?? []).findIndex((x) => x.id === l.id);
          return withoutLine(s, l.id, now);
        }),
      revert: () =>
        write(set.id, (s, now) => {
          const cur = s.lines ?? [];
          if (cur.some((x) => x.id === l.id)) return s;
          const next = [...cur];
          next.splice(Math.min(Math.max(index, 0), next.length), 0, l);
          return { ...s, lines: next, updatedAt: now };
        }),
    });
    const left = order.filter((x) => x.id !== l.id);
    const next = left[at] ?? left[at - 1];
    focusLater(next ? `[data-line-edit="${next.id}"]` : "[data-ask-lines] button");
  };

  const linksChange =
    (l: TeamValueLine) =>
    (update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]) => {
      const before = liveSentTo(readSet(set.id)?.lines?.find((x) => x.id === l.id)?.sentTo);
      const next = write(set.id, (s, now) => ({
        ...s,
        lines: (s.lines ?? []).map((x) => {
          if (x.id !== l.id) return x;
          const links = update(x.sentTo);
          const { sentTo: _s, ...rest } = x;
          void _s;
          return links.length > 0 ? { ...rest, sentTo: links } : rest;
        }),
        updatedAt: now,
      }));
      const after = next?.lines?.find((x) => x.id === l.id)?.sentTo ?? [];
      const sent = after.find(
        (k) => k.route === "agreement-rule" && !before.some((b) => b.targetId === k.targetId)
      );
      if (sent) logFor(MANAGEMENT_KIT_ACTIONS.BEHAVIOUR_SENT, { setId: set.id, route: sent.route });
    };

  let firstExample = true;

  return (
    <div className="min-w-0 space-y-3 border-t border-border pt-3">
      <h3 className="text-sm font-semibold text-text">What it looks like</h3>
      {!agreed ? (
        <p className="text-sm text-sub">
          Agree the values first, then say what each looks like at work.
        </p>
      ) : (
        set.agreed.map((valueId) => {
          const own = lines.filter((l) => l.valueId === valueId);
          const name = valueName(valueId, set.custom);
          return (
            <div key={valueId} className="min-w-0 space-y-1">
              <p className="flex min-w-0 items-center gap-2 text-sm font-medium text-text">
                <Pennant set={set} id={valueId} className="h-7 w-7 shrink-0" />
                <span className="min-w-0 break-words">{name}</span>
              </p>
              {own.length === 0 ? (
                <p className="pl-9 text-xs text-sub">No lines yet.</p>
              ) : (
                <ul className="min-w-0 sm:pl-9" aria-label={`What ${name} looks like`}>
                  {own.map((l) => {
                    const reason = lineSendProblem(set, l);
                    const showReason = reason !== null && (!example || firstExample);
                    if (example) firstExample = false;
                    return editId === l.id ? (
                      <LineEditForm
                        key={l.id}
                        set={set}
                        line={l}
                        onDone={(text) => {
                          if (text !== null)
                            write(set.id, (s, now) => withLineText(s, l.id, text, now));
                          setEditId(null);
                          focusLater(`[data-line-edit="${l.id}"]`);
                        }}
                      />
                    ) : (
                      <li
                        key={l.id}
                        // A line on ruled paper.
                        className="flex min-w-0 flex-wrap items-center gap-2 border-b border-accent2/60 py-1.5"
                      >
                        <p className="min-w-0 flex-1 basis-48 break-words text-sm text-text">
                          {l.text}
                          {liveSentTo(l.sentTo).length > 0 && (
                            <span className="text-xs text-sub">
                              {" "}
                              · Sent to the Working Agreement
                            </span>
                          )}
                        </p>
                        <div className="flex flex-wrap items-center gap-1">
                          <IconButton
                            label={`Edit line: ${l.text}`}
                            icon={<Pencil className="h-4 w-4" />}
                            data-line-edit={l.id}
                            onClick={() => setEditId(l.id)}
                          />
                          <IconButton
                            label={`Delete line: ${l.text}`}
                            icon={<Trash2 className="h-4 w-4" />}
                            variant="danger-ghost"
                            onClick={() => removeLine(l)}
                          />
                          <SendToMenu
                            routes={["agreement-rule"]}
                            item={{
                              title: cutText(l.text, RULE_TEXT_MAX),
                              description: lineRuleDescription(name),
                              sourceRef: { tool: KIT_TOOL, id: l.id, doc: set.id },
                            }}
                            sentTo={liveSentTo(l.sentTo)}
                            getLinks={() =>
                              liveSentTo(readSet(set.id)?.lines?.find((x) => x.id === l.id)?.sentTo)
                            }
                            onLinksChange={linksChange(l)}
                            itemLabels={{ "agreement-rule": AGREEMENT_RULE_LABEL }}
                            disabled={reason !== null}
                            disabledReason={showReason ? reason : null}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })
      )}
      {agreed && !full && (
        <AddLineForm
          set={set}
          onAdd={(valueId, text) => {
            const cur = readSet(set.id);
            if (!cur) return "That value set isn't here any more.";
            const p = lineTextProblem(cur, text);
            if (p) return p;
            const result = addLines(cur, [{ valueId, text }], newLineId, nowIso());
            if (result.added.length === 0) {
              return `A value keeps ${MANAGEMENT_KIT_MAX.linesPerValue} lines at most.`;
            }
            if (!write(set.id, () => result.set)) return SET_TOO_BIG;
            return null;
          }}
        />
      )}
      {full && (
        <p className="text-sm text-sub">
          This set has its {MANAGEMENT_KIT_MAX.valueLines} lines, the most there can be.
        </p>
      )}
      <div className="min-w-0 space-y-2">
        <div ref={askRef} data-ask-lines>
          <AiButton
            task={managementKitBehavioursTask}
            input={() => managementKitBehavioursInput(readSet(set.id) ?? set)}
            onResult={(data, meta) => {
              setNote(null);
              setFound({ items: data.lines, source: meta.source });
            }}
            label="Ask Amr what it looks like"
            fallbackLabel="Use the cards' lines"
            disabledReason={
              !agreed
                ? "Agree at least one value first."
                : full
                  ? "This set has all its lines."
                  : null
            }
          />
        </div>
        {/* Said only while the button sends to the AI service (or may, while that's
            still being worked out): without AI nothing leaves this browser. */}
        {(ai.available || ai.reason === "loading") && (
          <p className="text-xs text-sub">{BEHAVIOURS_AI_LINE}</p>
        )}
        {found &&
          (suggestions.length > 0 ? (
            <AiSuggestions
              items={suggestions}
              itemKey={(i) => `${i.valueId}:${i.text.toLowerCase()}`}
              source={found.source}
              title="Suggested lines"
              render={(i) => ({
                title: i.text,
                detail: hasPlaceholder(i.text)
                  ? `${i.value}: fill in the brackets before sending it.`
                  : i.value,
              })}
              onAccept={(i) => accept([i], found.source).length === 0}
              onAcceptAll={(items) => accept(items, found.source)}
              onDismiss={() => {
                setFound(null);
                setNote(null);
              }}
              returnFocus={() => askRef.current?.querySelector<HTMLButtonElement>("button")}
            />
          ) : (
            <p className="text-sm text-sub">
              Nothing new to suggest: the set already has these lines.
            </p>
          ))}
        {note && (
          <p role="status" className="text-sm text-sub">
            {note}
          </p>
        )}
      </div>
    </div>
  );
}

/** The set without the lines whose ids are given. */
function withoutIds(s: TeamValueSet, ids: ReadonlySet<string>, now: string): TeamValueSet {
  const lines = (s.lines ?? []).filter((l) => !ids.has(l.id));
  const { lines: _l, ...rest } = s;
  void _l;
  return { ...rest, ...(lines.length > 0 ? { lines } : {}), updatedAt: now };
}

/** A line's text, edited in place. */
function LineEditForm({
  set,
  line,
  onDone,
}: {
  set: TeamValueSet;
  line: TeamValueLine;
  /** The text to save, or null for Cancel. */
  onDone: (text: string | null) => void;
}) {
  const form = useItemForm<{ text: string }, { text: string }, "text">({
    initial: { text: line.text },
    validate: (d) => {
      const p = lineTextProblem(set, d.text, line.id);
      return p ? { ok: false, errors: { text: p } } : { ok: true, values: d };
    },
    onSave: ({ text }) => onDone(text),
    resetOnSave: false,
  });
  useEffect(() => {
    form.formRef.current?.querySelector<HTMLInputElement>("input")?.focus();
  }, [form.formRef]);
  return (
    <li className="min-w-0 rounded-md border border-accent bg-surface p-2">
      <ItemForm form={form} submitLabel="Save" onCancel={() => onDone(null)}>
        <Field label={`Line: ${line.text}`} error={form.errors.text} className="min-w-0">
          {(props) => (
            <Input
              {...props}
              value={form.draft.text}
              maxLength={TOOL_TEXT_MAX.short}
              onChange={(e) => form.update({ text: e.target.value })}
            />
          )}
        </Field>
      </ItemForm>
    </li>
  );
}

/** Add a line of one's own for an agreed value. */
function AddLineForm({
  set,
  onAdd,
}: {
  set: TeamValueSet;
  /** The problem, or null once it's added. */
  onAdd: (valueId: string, text: string) => string | null;
}) {
  const [saveError, setSaveError] = useState<string | null>(null);
  const valueOf = (id: string) => (set.agreed.includes(id) ? id : (set.agreed[0] ?? ""));
  const form = useItemForm<
    { valueId: string; text: string },
    { valueId: string; text: string },
    "text"
  >({
    initial: { valueId: set.agreed[0] ?? "", text: "" },
    validate: (d) => {
      const valueId = valueOf(d.valueId);
      const per = (set.lines ?? []).filter((l) => l.valueId === valueId).length;
      const p =
        lineTextProblem(set, d.text) ??
        (per >= MANAGEMENT_KIT_MAX.linesPerValue
          ? `A value keeps ${MANAGEMENT_KIT_MAX.linesPerValue} lines at most.`
          : null);
      return p ? { ok: false, errors: { text: p } } : { ok: true, values: { ...d, valueId } };
    },
    onSave: (v) => setSaveError(onAdd(v.valueId, v.text)),
  });
  return (
    <div data-add-line className="min-w-0">
      {saveError && (
        <p role="alert" className="mb-2 text-sm text-danger">
          {saveError}
        </p>
      )}
      <ItemForm form={form} submitLabel="Add line">
        <div className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-1">
            <label htmlFor="mk-line-value" className="block text-sm text-text">
              For
            </label>
            <select
              id="mk-line-value"
              className={SELECT_CLASS}
              value={valueOf(form.draft.valueId)}
              onChange={(e) => {
                setSaveError(null);
                form.update({ valueId: e.target.value });
              }}
            >
              {set.agreed.map((id) => (
                <option key={id} value={id}>
                  {valueName(id, set.custom)}
                </option>
              ))}
            </select>
          </div>
          <Field label="What it looks like" error={form.errors.text} className="min-w-0">
            {(props) => (
              <Input
                {...props}
                value={form.draft.text}
                maxLength={TOOL_TEXT_MAX.short}
                placeholder="e.g. We share bad news early"
                onChange={(e) => form.update({ text: e.target.value })}
              />
            )}
          </Field>
        </div>
      </ItemForm>
      <p className="mt-1 text-xs text-sub">
        {valuesText(set.agreed.length)} agreed, up to {MANAGEMENT_KIT_MAX.linesPerValue} lines each.
      </p>
    </div>
  );
}
