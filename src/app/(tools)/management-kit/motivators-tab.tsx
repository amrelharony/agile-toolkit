"use client";

/**
 * The Motivators tab: what drives each person, as ten cards in order.
 *
 *   - My sort: the ten cards on the cell board, most important at the top,
 *     each with the board's Move to…, Move up and Move down (the board says
 *     each move once). An optional change gives each card the board's "How
 *     the change moves it" radios. The person is optional, from the team
 *     list or typed, under the line on saving a sort with a name. Save sort
 *     (or Save changes for one opened again) and New sort.
 *   - Talk about it, no AI: each card the change moves down, with its own
 *     question for a 1:1, and a link to the 1:1 Meeting Tracker.
 *   - Saved sorts: by date and person ("No name" without one), each opened
 *     again or deleted with Undo (focus on the next sort, else New sort).
 *     An example sort opens read only.
 *   - Compare: two saved sorts side by side (one person over time, or two
 *     people), each card's place and how the change moves it.
 *   - The team's view: made live, or merged from 3 or more saved sorts (the
 *     slot below), each team view with each card's average place and the
 *     change round's counts; deleted with Undo (asking first while the
 *     change round adds to it).
 *
 * A sort with a name says what matters to that person: it's synced to the
 * owner's account like every row, has no CRUD, and a connected AI agent sees
 * only how many sorts there are and, from 3, the team's average order. A teammate is
 * linked only when they aren't an example. History holds kinds and counts,
 * never a name or an order. Example rows are never logged.
 */

import Link from "@/components/motion/transition-link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, FolderOpen, Plus, Trash2, Users } from "lucide-react";
import { CellBoard, type BoardArt } from "@/components/boards/cell-board";
import { ActionRow } from "@/components/shared/action-row";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { SectionCard } from "@/components/shared/section-card";
import { PersonPicker } from "@/components/team/person-picker";
import { LoadExampleButton } from "@/components/tool-frame/example-data";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import type { BoardCard } from "@/lib/boards/model";
import { getToolById } from "@/lib/constants/tools";
import { MANAGEMENT_KIT_ACTIONS } from "@/lib/history/event-actions";
import {
  MOTIVATORS,
  MOTIVATOR_LAYOUT,
  MOTIVATOR_ORDER_LAYOUT,
  motivatorDef,
} from "@/lib/management-kit/decks";
import { changeCountsText } from "@/lib/management-kit/live";
import { dayLabel, readMotivatorSorts } from "@/lib/management-kit/model";
import {
  motivatorCards,
  movedDown,
  movesCount,
  newMotivatorSortId,
  personalMotivatorSort,
  sortFromMotivatorCards,
  splitSorts,
  teamOrder,
} from "@/lib/management-kit/sorts";
import { AMR_ROLE_CARDS } from "@/lib/mascot/pictures/role-cards";
import { PERSON_SORT_NOTE } from "@/lib/site/management-kit-disclosure";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  MANAGEMENT_KIT_MAX,
  MOTIVATOR_IDS,
  type MotivatorId,
  type MotivatorMove,
  type MotivatorSort,
} from "@/lib/stores/workspace-types";
import { findRosterMember, useTeamRoster } from "@/lib/team/use-team-roster";
import { editedOver } from "@/lib/utils/edited-over";
import { isExampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";
import { undoable } from "@/lib/utils/undoable";
import { cn } from "@/lib/utils";
import type { DocRequest } from "./management-kit-client";
import { SELECT_CLASS, uniqueNames } from "./fields";
import type { MkLiveRoom, MkLiveRoomRef } from "./live-slot";
import { motivatorsMarkdown } from "./markdown";
import { ChangeSplit, MotivatorPicture, PlaceTrack, SlopeLines } from "./motivator-art";
import { MotivatorsSlot } from "./motivators-slot";

const ws = () => useWorkspaceStore.getState();
const nowIso = () => new Date().toISOString();

/** The sort being made or looked at. */
interface Draft {
  /** The saved sort it is (null: a new one). */
  id: string | null;
  order: MotivatorId[];
  moves: Partial<Record<MotivatorId, MotivatorMove>>;
  change: string;
  person: string;
}

const blankDraft = (): Draft => ({
  id: null,
  order: [...MOTIVATOR_IDS],
  moves: {},
  change: "",
  person: "",
});

const draftOf = (s: MotivatorSort): Draft => ({
  id: s.id,
  order: [...s.order],
  moves: { ...(s.moves ?? {}) },
  change: s.change ?? "",
  person: s.person ?? "",
});

/** A sort's name in lists and buttons: its person ("No name" without one) and day. */
export const sortName = (s: MotivatorSort) =>
  `${s.kind === "team" ? "The team's view" : s.person?.trim() || "No name"}, ${dayLabel(s.date)}`;

const CARD_ART: BoardArt = { card: (c) => c.ref && <MotivatorPicture id={c.ref} /> };

const MOVE_WORD: Record<string, string> = { "-1": "less of it", "1": "more of it" };

export function MotivatorsTab({
  slotKey,
  sorts,
  open,
  live,
  blockedReason,
  guard,
  onLoadExample,
  onLiveChange,
  endRoomRef,
  onLog,
}: {
  /** A new key takes an ended room away (the page's ask ended it). */
  slotKey: number;
  sorts: readonly MotivatorSort[];
  /** A `?doc=` link to open a sort. */
  open: DocRequest | null;
  /** The motivators' live room, while one is open. */
  live: Extract<MkLiveRoom, { practice: "motivators" }> | null;
  /** Why this tab's live round is off: another practice's room is open. */
  blockedReason: string | null;
  guard: (what: string, go: () => void) => void;
  onLoadExample: () => void;
  onLiveChange: (room: MkLiveRoom | null) => void;
  endRoomRef: MkLiveRoomRef;
  onLog: (action: string, payload?: Record<string, unknown>) => void;
}) {
  const roster = useTeamRoster();
  const { personal, team } = useMemo(() => splitSorts(sorts), [sorts]);
  const names = useMemo(() => uniqueNames([...personal, ...team], sortName), [personal, team]);
  const [draft, setDraft] = useState<Draft>(blankDraft);
  /** The sort as it was when it opened here: a save writes only what was changed since. */
  const base = useRef<Draft>(blankDraft());
  const show = (d: Draft) => {
    base.current = d;
    setDraft(d);
  };
  const [status, setStatus] = useState<string | null>(null);
  const tabRef = useRef<HTMLDivElement>(null);
  const opened = draft.id ? sorts.find((s) => s.id === draft.id) : undefined;
  // Read only while an example sort is open and still here.
  const readOnly = Boolean(opened && isExampleId(opened.id));
  const withChange = draft.change.trim().length > 0;
  const layout = withChange ? MOTIVATOR_LAYOUT : MOTIVATOR_ORDER_LAYOUT;
  const cards = useMemo(
    () => motivatorCards({ order: draft.order, moves: draft.moves }, withChange),
    [draft.order, draft.moves, withChange]
  );
  const shownSort = useMemo(
    () =>
      personalMotivatorSort(
        { ...draft, teamMemberId: undefined },
        draft.id ?? "draft",
        opened?.updatedAt ?? "",
        opened?.date ?? todayLocalISO(),
        opened
      ),
    [draft, opened]
  );
  const markdown = useMemo(() => motivatorsMarkdown(shownSort), [shownSort]);
  const oneOnOne = getToolById("one-on-one");

  // An example sort open when Clear example takes it away: back to a new sort.
  useEffect(() => {
    if (draft.id && isExampleId(draft.id) && !opened) setDraft(blankDraft());
  }, [draft.id, opened]);

  // A `?doc=` link opens that sort: a person's in the board, a team view in its list.
  useEffect(() => {
    if (!open) return;
    const s = readMotivatorSorts(ws().motivatorSorts).find((x) => x.id === open.id);
    if (!s) return;
    if (s.kind === "personal") {
      base.current = draftOf(s);
      setDraft(base.current);
    }
    setTimeout(() => {
      const el = tabRef.current?.querySelector<HTMLElement>(`[data-sort="${s.id}"]`);
      el?.scrollIntoView?.({ block: "nearest" });
    }, 0);
  }, [open]);

  const focusLater = (selector: string, fallback?: string) =>
    setTimeout(() => {
      const root = tabRef.current;
      const el =
        root?.querySelector<HTMLElement>(selector) ??
        (fallback ? root?.querySelector<HTMLElement>(fallback) : null);
      el?.focus();
    }, 0);

  const onBoard = (next: BoardCard[]) => {
    const { order, moves } = sortFromMotivatorCards(next);
    setStatus(null);
    setDraft((d) => ({ ...d, order, moves: withChange ? moves : d.moves }));
  };

  const save = () => {
    if (readOnly) return;
    const existing = draft.id
      ? readMotivatorSorts(ws().motivatorSorts).find((s) => s.id === draft.id)
      : undefined;
    const now = existing ? editedOver(draftOf(existing), base.current, draft) : draft;
    const member = findRosterMember(roster, now.person);
    const teamMemberId = member && !isExampleId(member.id) ? member.id : undefined;
    const id = existing?.id ?? newMotivatorSortId();
    const row = personalMotivatorSort(
      { ...now, teamMemberId },
      id,
      nowIso(),
      todayLocalISO(),
      existing
    );
    ws().upsertMotivatorSort(row);
    onLog(MANAGEMENT_KIT_ACTIONS.SORT_SAVED, {
      practice: "motivators",
      kind: "personal",
      moves: movesCount(row.moves),
    });
    base.current = draftOf(row);
    setDraft({ ...now, id });
    setStatus(existing ? "Saved the changes." : "Saved the sort.");
  };

  const newSort = () => {
    show(blankDraft());
    setStatus(null);
    focusLater("[data-motivator-change] input");
  };

  const removeSort = (s: MotivatorSort, list: readonly MotivatorSort[]) => {
    const go = () => {
      const at = list.findIndex((x) => x.id === s.id);
      undoable({
        id: `mk-sort-remove-${s.id}`,
        label: s.kind === "team" ? "Deleted the team's view" : "Deleted the sort",
        apply: () => {
          ws().removeMotivatorSort(s.id);
          if (!isExampleId(s.id)) {
            onLog(MANAGEMENT_KIT_ACTIONS.SORT_REMOVED, { practice: "motivators" });
          }
        },
        revert: () => {
          if (!(ws().motivatorSorts ?? []).some((x) => x?.id === s.id)) ws().upsertMotivatorSort(s);
        },
      });
      if (draft.id === s.id) setDraft(blankDraft());
      const left = list.filter((x) => x.id !== s.id);
      const next = left[at] ?? left[at - 1];
      focusLater(next ? `[data-sort-open="${next.id}"]` : "[data-new-sort]", "[data-new-sort]");
    };
    // The change round adds to this team view: deleting it would drop the round's answers.
    if (live && live.sortId === s.id) guard("Deleting this team's view", go);
    else go();
  };

  const talk = movedDown({ order: draft.order, moves: draft.moves });

  return (
    <div ref={tabRef} className="space-y-5">
      <SectionCard
        title={opened ? `My sort: ${sortName(opened)}` : "My sort"}
        icon={Users}
        contentClassName="space-y-4"
      >
        {personal.length === 0 && team.length === 0 && (
          <EmptyState
            picture={AMR_ROLE_CARDS}
            icon={Users}
            padding="md"
            action={
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <LoadExampleButton onLoad={onLoadExample} />
              </div>
            }
          >
            No motivator sort yet. Put the cards below in order and save it, or load an example.
          </EmptyState>
        )}
        <ActionRow>
          <Button type="button" variant="outline" size="sm" data-new-sort onClick={newSort}>
            <Plus aria-hidden="true" />
            New sort
          </Button>
          <ExportButton
            filename={`motivators-${opened?.date ?? todayLocalISO()}`}
            markdown={markdown}
            context="my sort"
          />
        </ActionRow>
        {readOnly ? (
          <p className="text-sm text-sub">
            An example sort, shown read only. Use New sort to make your own.
          </p>
        ) : (
          !draft.id && (
            <p className="text-sm text-text">
              Move the cards until the top one matters most to you.
            </p>
          )
        )}
        <div data-motivator-change className="min-w-0">
          <Field
            label="A change to sort against (optional)"
            hint="Each card then shows how the change moves it."
            className="min-w-0"
          >
            {(props) => (
              <Input
                {...props}
                value={draft.change}
                maxLength={MANAGEMENT_KIT_MAX.change}
                disabled={readOnly}
                placeholder="e.g. moving to a new team"
                onChange={(e) => {
                  const change = e.target.value;
                  setStatus(null);
                  setDraft((d) => ({ ...d, change }));
                }}
              />
            )}
          </Field>
        </div>
        <CellBoard
          layout={layout}
          cards={cards}
          onChange={onBoard}
          cardLabel={(c) => c.text}
          label="My motivators"
          disabled={readOnly}
          renderCard={(c) => (
            <p className="mt-1 text-xs text-sub">{motivatorDef(c.ref as MotivatorId).text}</p>
          )}
          art={CARD_ART}
        />
        <PersonPicker
          label="Whose sort (optional)"
          value={draft.person}
          onChange={(person) => {
            setStatus(null);
            setDraft((d) => ({ ...d, person }));
          }}
          hint={PERSON_SORT_NOTE}
          placeholder="e.g. Sam"
          hideExamples
          offerAddToRoster={!readOnly}
          className="min-w-0"
        />
        {!readOnly && (
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="toolkit" onClick={save}>
              {draft.id ? "Save changes" : "Save sort"}
            </Button>
          </div>
        )}
        {status && (
          <p role="status" className="text-sm text-sub">
            {status}
          </p>
        )}
        {withChange && talk.length > 0 && (
          <div className="min-w-0 space-y-2 rounded-md border border-border bg-surface-deep p-3">
            <p className="text-sm font-semibold text-text">Talk about it</p>
            <p className="text-xs text-sub">
              The change means less of these. A question to start with for each:
            </p>
            <ul className="space-y-2 text-sm text-text">
              {talk.map((id) => (
                <li key={id} className="flex min-w-0 items-center gap-2 break-words">
                  <MotivatorPicture id={id} className="h-10 w-10" />
                  <span className="min-w-0">
                    <span className="font-medium">{motivatorDef(id).title}:</span>{" "}
                    {motivatorDef(id).hint}
                  </span>
                </li>
              ))}
            </ul>
            {oneOnOne && (
              <Link
                href={oneOnOne.path}
                className="min-touch-coarse inline-flex items-center gap-1 text-sm text-accent underline-offset-2 hover:underline"
              >
                Open the {oneOnOne.name}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
          </div>
        )}
      </SectionCard>

      <SectionCard title="Saved sorts" icon={FolderOpen} contentClassName="space-y-3">
        {personal.length === 0 ? (
          <p className="text-sm text-sub">No saved sorts yet.</p>
        ) : (
          <ul className="space-y-2" aria-label="Saved sorts">
            {personal.map((s) => (
              <li
                key={s.id}
                data-sort={s.id}
                className="flex min-w-0 flex-wrap items-center gap-2 rounded-md border border-border bg-surface p-2"
              >
                <p className="min-w-0 flex-1 basis-40 break-words text-sm text-text">
                  {names.get(s.id)}
                  {/* Once: an example's name usually says "(example)" already. */}
                  {isExampleId(s.id) && !/\(example\)/i.test(names.get(s.id) ?? "")
                    ? " (example)"
                    : ""}
                  {s.change ? <span className="text-sub"> · against a change</span> : null}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-sort-open={s.id}
                  aria-label={`Open: ${names.get(s.id)}`}
                  onClick={() => {
                    show(draftOf(s));
                    setStatus(null);
                    focusLater("[data-motivator-change] input");
                  }}
                >
                  Open
                </Button>
                <IconButton
                  label={`Delete sort: ${names.get(s.id)}`}
                  icon={<Trash2 className="h-4 w-4" />}
                  variant="danger-ghost"
                  onClick={() => removeSort(s, personal)}
                />
              </li>
            ))}
          </ul>
        )}
        <Compare sorts={[...personal, ...team]} />
      </SectionCard>

      <SectionCard title="Team views" icon={Users} contentClassName="space-y-3">
        {team.length === 0 ? (
          <p className="text-sm text-sub">
            No team view yet. Order the cards together below, or merge the saved sorts.
          </p>
        ) : (
          <ul className="space-y-3" aria-label="Team views">
            {team.map((s) => (
              <TeamView
                key={s.id}
                sort={s}
                name={names.get(s.id) ?? sortName(s)}
                onDelete={() => removeSort(s, team)}
              />
            ))}
          </ul>
        )}
      </SectionCard>

      <MotivatorsSlot
        key={slotKey}
        sorts={sorts}
        onLiveChange={onLiveChange}
        endRoomRef={endRoomRef}
        onLog={onLog}
        blockedReason={blockedReason}
      />
    </div>
  );
}

/** One team view: each card's average place, and the change round's counts. */
function TeamView({
  sort,
  name,
  onDelete,
}: {
  sort: MotivatorSort;
  /** Its name, unique on the page. */
  name: string;
  onDelete: () => void;
}) {
  const markdown = useMemo(() => motivatorsMarkdown(sort), [sort]);
  const from =
    sort.source === "sorts"
      ? `Made from ${sort.ballots ?? 0} saved sorts, without names.`
      : `From a round of ${sort.ballots ?? 0} ${sort.ballots === 1 ? "person" : "people"}.`;
  return (
    <li
      data-sort={sort.id}
      className="min-w-0 space-y-2 rounded-md border border-border bg-surface p-3"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 basis-40 break-words text-sm font-semibold text-text">
          {name}
          {isExampleId(sort.id) ? " (example)" : ""}
        </p>
        <ExportButton filename={`motivators-${sort.date}`} markdown={markdown} context={name} />
        <IconButton
          label={`Delete team view: ${name}`}
          icon={<Trash2 className="h-4 w-4" />}
          variant="danger-ghost"
          data-sort-open={sort.id}
          onClick={onDelete}
        />
      </div>
      <p className="text-xs text-sub">{from}</p>
      {sort.change && (
        <p className="break-words text-xs text-sub">
          The change: {sort.change}
          {sort.changeBallots ? ` (${sort.changeBallots} answered)` : ""}
        </p>
      )}
      <ol className="space-y-1.5 text-sm text-text @container">
        {teamOrder(sort).map((x) => {
          const c = sort.changeCounts?.[x.id];
          return (
            <li key={x.id} className="flex min-w-0 items-center gap-3">
              <MotivatorPicture id={x.id} className="h-9 w-9" />
              <span className="min-w-0 flex-1 break-words">
                {x.place}. {motivatorDef(x.id).title}
                {x.averagePlace !== null && (
                  <span className="text-sub"> · average place {x.averagePlace}</span>
                )}
                {c && <span className="text-sub"> · {changeCountsText(c)}</span>}
              </span>
              {/* The same columns in every row, so the dots read down the list. */}
              <span className="hidden w-[34%] shrink-0 items-center gap-3 @xl:flex">
                {/* Lifted, so its line runs level with the words. */}
                <span className="relative -top-2 min-w-0 flex-1">
                  {x.averagePlace !== null && <PlaceTrack at={x.averagePlace} />}
                </span>
                {sort.changeCounts && (
                  <span className="w-20 shrink-0">{c && <ChangeSplit counts={c} />}</span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </li>
  );
}

/** Two saved sorts side by side: each card's place, and how its change moves it. */
function Compare({ sorts }: { sorts: readonly MotivatorSort[] }) {
  const [a, setA] = useState<string>("");
  const [b, setB] = useState<string>("");
  if (sorts.length < 2) return null;
  const left = sorts.find((s) => s.id === a) ?? sorts[0];
  const right = sorts.find((s) => s.id === b) ?? sorts.find((s) => s.id !== left.id) ?? sorts[1];
  // Rows of one height in both lists, so a line drawn between them ends at each card's middle.
  const column = (s: MotivatorSort, side: "left" | "right") => (
    <>
      <p
        className={cn(
          "row-start-1 min-w-0 self-end break-words text-xs font-semibold text-text",
          side === "left" ? "col-start-1 text-right" : "col-start-3"
        )}
      >
        {sortName(s)}
      </p>
      <ol
        className={cn(
          "row-start-2 grid min-w-0 auto-rows-fr text-sm text-text",
          side === "left" ? "col-start-1" : "col-start-3"
        )}
      >
        {s.order.map((id, i) => {
          const move = s.moves?.[id];
          return (
            <li
              key={id}
              className={cn(
                "flex min-w-0 items-center gap-2 py-0.5",
                side === "left" ? "flex-row-reverse text-right" : ""
              )}
            >
              <MotivatorPicture id={id} className="hidden h-9 w-9 @lg:block" />
              <span className="min-w-0 break-words">
                {i + 1}. {motivatorDef(id).title}
                {move ? <span className="text-sub"> ({MOVE_WORD[String(move)]})</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
    </>
  );
  return (
    <div className="min-w-0 space-y-2 border-t border-border pt-3 @container">
      <p className="text-sm font-semibold text-text">Compare</p>
      <div className="grid min-w-0 gap-2 sm:grid-cols-2">
        {(["First", "Second"] as const).map((which) => {
          const value = which === "First" ? left.id : right.id;
          return (
            <div key={which} className="min-w-0 space-y-1">
              <label htmlFor={`mk-compare-${which}`} className="block text-sm text-text">
                {which} sort
              </label>
              <select
                id={`mk-compare-${which}`}
                className={SELECT_CLASS}
                value={value}
                onChange={(e) => (which === "First" ? setA : setB)(e.target.value)}
              >
                {sorts.map((s) => (
                  <option key={s.id} value={s.id}>
                    {sortName(s)}
                    {isExampleId(s.id) ? " (example)" : ""}
                  </option>
                ))}
              </select>
            </div>
          );
        })}
      </div>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_3.5rem_minmax(0,1fr)] gap-x-2 gap-y-1 @lg:grid-cols-[minmax(0,1fr)_minmax(6rem,12rem)_minmax(0,1fr)]">
        {column(left, "left")}
        {column(right, "right")}
        <SlopeLines
          left={left.order}
          right={right.order}
          className="col-start-2 row-start-2 min-h-0"
        />
      </div>
      <p className="text-xs text-sub">{MOTIVATORS.length} cards each, the most important first.</p>
    </div>
  );
}
