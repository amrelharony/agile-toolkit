"use client";

/**
 * The vote on a team value set's shortlist, on the kit's own vote room: a
 * rank round of the shortlist (2 to 10 values, each one's meaning as its
 * hint). Everyone puts it in order on their own phone, and the room sees
 * Borda points only, from 3 answers; Save round writes the points to the
 * set. On one screen, "Count hands": each person raises a hand for up to
 * three values, and the host types each value's hands and how many people
 * were there (from 3 people, as a live round).
 *
 * The tab keeps this mounted once opened (hidden on another tab), and the
 * open room holds its subject: the set as it was when the room opened, so
 * the set picker, Amr or a sync never change the open round. A set deleted
 * from outside the page while its room is open keeps the room here until
 * the host ends it, and Save round then says so and saves nothing; so does
 * Save round on a set whose shortlist was changed meanwhile. The
 * page hears the room open, change and close (`onLiveChange`) and ends it
 * through `endRoomRef` before taking it away.
 *
 * No AI reads a room: this file imports no AI task, and nothing here sends
 * a round's answers anywhere but the set. Nothing per person is stored.
 */

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Hand, Radio } from "lucide-react";
import { VoteRoundPanel } from "@/components/collab/vote-room/vote-round-panel";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { getToolById } from "@/lib/constants/tools";
import { MANAGEMENT_KIT_ACTIONS } from "@/lib/history/event-actions";
import { applyValuesRank, valuesRankSheet, valuesSheetId } from "@/lib/management-kit/live";
import { readTeamValueSets } from "@/lib/management-kit/model";
import {
  HANDS_EACH,
  SET_TOO_BIG,
  applyHandCounts,
  fitsSetRow,
  validateHandCounts,
  valueMeaning,
  valueName,
  type HandCountDraft,
  type HandCountErrors,
} from "@/lib/management-kit/sorts";
import type { VoteCrypto } from "@/lib/realtime/vote-room/crypto";
import type { RankRoundResult } from "@/lib/realtime/vote-room/rank";
import { useVoteRoomsAvailable } from "@/lib/realtime/vote-room/use-vote-room";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { TeamValueSet } from "@/lib/stores/workspace-types";
import { isExampleId } from "@/lib/utils/example-id";
import { focusFirstInvalid, unreadableInputs, unreadableMessage } from "@/lib/utils/form";
import { focusSoon } from "@/lib/utils/focus-soon";
import { undoable } from "@/lib/utils/undoable";
import { stillSaved } from "@/lib/utils/still-saved";
import type { MkLiveRoom, MkLiveRoomRef } from "./live-slot";

const ws = () => useWorkspaceStore.getState();
const nowIso = () => new Date().toISOString();

/** Said while a room is open on a set deleted from outside the page. */
export const SET_GONE_LINE =
  "This round's value set isn't here any more, so its results can't be saved. Use End room when you're done.";

/** Said when Save round finds the set's shortlist changed while the room was open. */
export const SHORTLIST_CHANGED =
  "The shortlist changed during the round. Nothing was saved. Use End room, then vote on the new shortlist.";

/** Why the vote is off on an agreed set. */
export const SET_AGREED_REASON = "These values are agreed. Use Back to draft to vote again.";

const readSet = (id: string) =>
  readTeamValueSets(ws().teamValueSets).find((s) => s.id === id) ?? null;

export function ValuesSlot({
  set,
  onLiveChange,
  endRoomRef,
  onLog,
  blockedReason = null,
  crypto,
}: {
  /** The set the vote is on (the page passes the open room's while one is, or null once it's gone). */
  set: TeamValueSet | null;
  onLiveChange: (room: MkLiveRoom | null) => void;
  endRoomRef: MkLiveRoomRef;
  onLog: (action: string, payload?: Record<string, unknown>) => void;
  /** Why this round can't start: another practice's live room is open. */
  blockedReason?: string | null;
  /** Tests inject a fake (undefined: WebCrypto). */
  crypto?: VoteCrypto | null;
}) {
  const toolName = getToolById("management-kit")?.name ?? "Management Kit";
  const availability = useVoteRoomsAvailable(crypto);
  const liveOff = !availability.available && availability.reason !== "auth-pending";
  /** The open room's subject, held from the moment it opens. */
  const [held, setHeld] = useState<TeamValueSet | null>(null);
  const [counting, setCounting] = useState(false);
  const countRef = useRef<HTMLButtonElement>(null);
  const [note, setNote] = useState<string | null>(null);
  const wasOpen = useRef(false);

  const setGone = held !== null && !(set && set.id === held.id);
  // While the room is open it asks the set as it was when it opened, so an edit
  // by Amr or a sync never changes the open round (New round included).
  const subject: TeamValueSet | null = held ?? set;
  const describe = useMemo(
    () => (id: string) => ({
      name: valueName(id, subject?.custom),
      meaning: valueMeaning(id, subject?.custom),
    }),
    [subject?.custom]
  );
  const sheet = useMemo(
    () => (subject ? valuesRankSheet(subject, describe) : null),
    [subject, describe]
  );
  // A note is about one set: another set shown starts without it.
  const subjectId = subject?.id ?? null;
  const noteFor = useRef(subjectId);
  useEffect(() => {
    if (noteFor.current === subjectId) return;
    noteFor.current = subjectId;
    setNote(null);
  }, [subjectId]);

  if (!subject) return null;
  const hosting = held !== null;
  const example = isExampleId(subject.id);
  const blocked = blockedReason ?? (subject.agreed.length > 0 ? SET_AGREED_REASON : null);

  /** Points only, onto the set the round was for (its sheet's id says which). */
  const saveRank = (result: RankRoundResult): false | (() => void) => {
    const cur = readTeamValueSets(ws().teamValueSets).find(
      (s) => valuesSheetId(s.id) === result.sheetId
    );
    if (!cur) {
      setNote("That value set isn't here any more. Nothing was saved.");
      return false;
    }
    // Null when the set's shortlist isn't the round's any more (Amr or a sync changed it).
    const next = applyValuesRank(cur, result, nowIso());
    if (!next) {
      setNote(SHORTLIST_CHANGED);
      return false;
    }
    if (!fitsSetRow(next)) {
      setNote(SET_TOO_BIG);
      return false;
    }
    ws().upsertTeamValueSet(next);
    if (!isExampleId(cur.id)) {
      onLog(MANAGEMENT_KIT_ACTIONS.ROUND_SAVED, {
        practice: "values",
        ballots: result.ballots,
        source: next.source ?? "room",
      });
    }
    setNote(null);
    return () => restoreVote(cur, next);
  };

  /**
   * Put a set's vote back as it was (its other edits since stay). `saved` is
   * the vote being undone: one saved over it since stays, and says so.
   */
  const restoreVote = (old: TeamValueSet, saved: TeamValueSet) => {
    const now = readSet(old.id);
    if (!now) return;
    const vote = (s: TeamValueSet) => [
      s.points ?? {},
      s.counts ?? {},
      s.ballots ?? 0,
      s.source ?? "",
    ];
    if (!stillSaved(vote(now), vote(saved), "the vote")) return;
    const { points: _p, counts: _c, ballots: _b, source: _s, ...rest } = now;
    void _p;
    void _c;
    void _b;
    void _s;
    ws().upsertTeamValueSet({
      ...rest,
      ...(old.points ? { points: old.points } : {}),
      ...(old.counts ? { counts: old.counts } : {}),
      ...(old.ballots !== undefined ? { ballots: old.ballots } : {}),
      ...(old.source ? { source: old.source } : {}),
    });
  };

  const saveHands = (counts: Record<string, number>, people: number): boolean => {
    const cur = readSet(subject.id);
    if (!cur) {
      setNote("That value set isn't here any more. Nothing was saved.");
      return false;
    }
    const next = applyHandCounts(cur, counts, people, nowIso());
    undoable({
      id: `mk-hands-${cur.id}`,
      label: "Saved the hands",
      apply: () => {
        ws().upsertTeamValueSet(next);
        if (!isExampleId(cur.id)) {
          onLog(MANAGEMENT_KIT_ACTIONS.ROUND_SAVED, {
            practice: "values",
            ballots: people,
            source: "hands",
          });
        }
      },
      revert: () => restoreVote(cur, next),
    });
    setNote(null);
    setCounting(false);
    // The form goes: back to the button that opened it.
    focusSoon(() => countRef.current);
    return true;
  };

  return (
    <div data-live-slot>
      <SectionCard
        title="Vote on the shortlist"
        icon={Radio}
        titleSuffix={hosting ? "live" : undefined}
        contentClassName="space-y-4"
      >
        <p className="text-sm text-sub">
          Everyone puts the shortlist in order on their own phone, the most important first, and the
          room sees the points only, from 3 answers. Or count hands on one screen.
        </p>
        {setGone && (
          <p role="status" className="text-sm text-warning">
            {SET_GONE_LINE}
          </p>
        )}
        <VoteRoundPanel
          tool="management-kit"
          kind="rank"
          toolName={toolName}
          sheet={sheet}
          onSave={saveRank}
          blockedReason={hosting ? null : blocked}
          oneScreen={{
            description: `Each person raises a hand for up to ${HANDS_EACH} values. Type how many hands each got.`,
            action: (
              <Button
                ref={countRef}
                type="button"
                variant="outline"
                className="gap-1.5"
                aria-expanded={counting}
                onClick={() => setCounting((c) => !c)}
              >
                <Hand className="h-4 w-4" aria-hidden="true" />
                {counting ? "Hide count entry" : "Count hands"}
              </Button>
            ),
          }}
          onLiveChange={(room) => {
            const opened = room !== null && !wasOpen.current;
            wasOpen.current = room !== null;
            if (room === null) {
              setHeld(null);
              onLiveChange(null);
              return;
            }
            if (opened) {
              setHeld(subject);
              setCounting(false);
              setNote(null);
              if (!example) {
                onLog(MANAGEMENT_KIT_ACTIONS.ROUND_STARTED, {
                  practice: "values",
                  items: subject.shortlist.length,
                });
              }
            }
            onLiveChange({
              practice: "values",
              setId: held?.id ?? subject.id,
              minN: room.minN,
              unsaved: room.unsaved,
            });
          }}
          endRoomRef={endRoomRef}
          {...(crypto !== undefined ? { crypto } : {})}
        />
        {!hosting && !blocked && (counting || liveOff) && (
          <HandCounts set={subject} onSave={saveHands} />
        )}
        {note && (
          <p role="status" className="text-sm text-sub">
            {note}
          </p>
        )}
      </SectionCard>
    </div>
  );
}

/** Count hands: each value's hands and how many people were there. */
function HandCounts({
  set,
  onSave,
}: {
  set: TeamValueSet;
  onSave: (counts: Record<string, number>, people: number) => boolean;
}) {
  const [draft, setDraft] = useState<HandCountDraft>({ counts: {}, people: "" });
  const [errors, setErrors] = useState<HandCountErrors>({});
  const formRef = useRef<HTMLFormElement>(null);
  // A new shortlist starts the count again.
  const signature = set.shortlist.join("|");
  useEffect(() => {
    setDraft({ counts: {}, people: "" });
    setErrors({});
  }, [signature]);

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const check = validateHandCounts(set.shortlist, draft);
    // Text the browser can't read ("5-") comes as a blank, which counts as 0 hands.
    const unread = unreadableInputs(formRef.current).map((el): [string, string] => [
      el.name,
      unreadableMessage(el),
    ]);
    if (!check.ok || unread.length > 0) {
      setErrors({ ...(check.ok ? {} : check.errors), ...Object.fromEntries(unread) });
      setTimeout(() => focusFirstInvalid(formRef.current), 0);
      return;
    }
    setErrors({});
    if (onSave(check.counts, check.people)) setDraft({ counts: {}, people: "" });
  };

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={submit}
      aria-label="Count hands"
      className="min-w-0 space-y-3 rounded-lg border border-border bg-surface-deep p-3"
    >
      <p className="text-xs text-sub">
        Each person raises a hand for up to {HANDS_EACH} values. Results are kept from 3 people.
      </p>
      <ul className="grid min-w-0 gap-2 sm:grid-cols-2">
        {set.shortlist.map((id) => (
          <li key={id} className="min-w-0">
            <Field label={valueName(id, set.custom)} error={errors[id]} className="min-w-0">
              {(props) => (
                <Input
                  {...props}
                  name={id}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={draft.counts[id] ?? ""}
                  onChange={(e) => {
                    const v = e.target.value;
                    setDraft((d) => ({ ...d, counts: { ...d.counts, [id]: v } }));
                  }}
                />
              )}
            </Field>
          </li>
        ))}
      </ul>
      <Field label="People there" error={errors.people} className="min-w-0 max-w-xs">
        {(props) => (
          <Input
            {...props}
            name="people"
            type="number"
            inputMode="numeric"
            min={1}
            step={1}
            value={draft.people}
            onChange={(e) => {
              const people = e.target.value;
              setDraft((d) => ({ ...d, people }));
            }}
          />
        )}
      </Field>
      {errors.form && (
        <p role="alert" className="text-sm text-danger">
          {errors.form}
        </p>
      )}
      <Button type="submit" variant="toolkit">
        Save the hands
      </Button>
    </form>
  );
}
