"use client";

/**
 * The team's view of the motivators, on the kit's own vote room: "Order the
 * cards" is a rank round of the ten cards (everyone puts them in order on
 * their own phone, the room sees Borda points only, from 3 answers), saved
 * as a team view. Then, in the same room, "How the change moves them" is a
 * scale round of the ten cards on three points (less of it, no change, more
 * of it), titled with the team's change; New round asks it, and it adds
 * each card's counts to the team view (a real one, never the example's,
 * which Clear example takes away). On one screen, the rank round's way
 * is "Merge saved sorts" (each card's average place over 3 or more saved
 * personal sorts, without names), and the change round's is the vote kit's
 * own Enter counts.
 *
 * The tab keeps this mounted once opened (hidden on another tab), so a room
 * it hosts never unmounts with a tab. The page hears the room open, change
 * and close (`onLiveChange`), and ends it through `endRoomRef` before
 * taking it away. While another practice's room is open, its live round is
 * off with the reason.
 *
 * No AI reads a room: this file imports no AI task, and nothing here sends
 * a round's answers anywhere but the team view. Nothing per person is ever
 * stored.
 */

import { useMemo, useRef, useState } from "react";
import { Merge, Radio } from "lucide-react";
import { VoteRoundPanel } from "@/components/collab/vote-room/vote-round-panel";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { getToolById } from "@/lib/constants/tools";
import { MANAGEMENT_KIT_ACTIONS } from "@/lib/history/event-actions";
import {
  MOTIVATOR_CHANGE_ID,
  applyChangeResult,
  changeCountsText,
  motivatorChangeQuestionnaire,
  motivatorRankSheet,
  motivatorTitle,
  teamSortFromRank,
} from "@/lib/management-kit/live";
import { dayLabel, readMotivatorSorts } from "@/lib/management-kit/model";
import {
  SORTS_MIN,
  mergeMotivatorSorts,
  newMotivatorSortId,
  onePerPerson,
  sortsText,
  splitSorts,
  teamSortFromSorts,
} from "@/lib/management-kit/sorts";
import type { VoteRoundResult } from "@/lib/realtime/vote-room/aggregate";
import type { VoteCrypto } from "@/lib/realtime/vote-room/crypto";
import type { RankRoundResult } from "@/lib/realtime/vote-room/rank";
import { useVoteRoomsAvailable } from "@/lib/realtime/vote-room/use-vote-room";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { MANAGEMENT_KIT_MAX, type MotivatorSort } from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { isExampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";
import { undoable } from "@/lib/utils/undoable";
import type { MkLiveRoom, MkLiveRoomRef } from "./live-slot";
import { ChangeSplit, MotivatorPicture } from "./motivator-art";

const ws = () => useWorkspaceStore.getState();
const nowIso = () => new Date().toISOString();

type Round = "rank" | "change";

/** Once a team view is made: "Made from 4 saved sorts, without names." */
export const mergeLine = (n: number) =>
  `Made from ${n} saved ${n === 1 ? "sort" : "sorts"}, without names.`;

/**
 * Beside Merge saved sorts (`ready`: there are enough): what it makes, or
 * why it can't yet. `n` counts the team's own sorts; `examples` says the
 * example's are listed too: with none of the team's own, the line says the
 * example's don't count rather than "There are 0 sorts saved".
 */
export const mergeReadyLine = (n: number, ready: boolean, examples = false) =>
  ready
    ? `Makes the team's view from the ${sortsText(n)} saved: each card's average place, without names.`
    : examples && n === 0
      ? `No sorts of your own are saved yet, and the example's don't count. A team view needs at least ${SORTS_MIN}. Save more sorts, or order the cards together live.`
      : `There ${n === 1 ? "is" : "are"} ${sortsText(n)} saved. A team view needs at least ${SORTS_MIN}. Save more sorts, or order the cards together live.`;

/** Why the change round can't run yet, or null. */
const changeProblem = (change: string, target: MotivatorSort | null) =>
  !change.trim()
    ? "Type the change first."
    : !target
      ? "Save a team's view first: order the cards together, or merge the saved sorts."
      : null;

export function MotivatorsSlot({
  sorts,
  onLiveChange,
  endRoomRef,
  onLog,
  blockedReason = null,
  crypto,
}: {
  sorts: readonly MotivatorSort[];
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
  const [round, setRound] = useState<Round>("rank");
  const [change, setChange] = useState("");
  /** The team view the change round adds to: the one just saved, else the newest. */
  const [targetId, setTargetId] = useState<string | null>(null);
  const [hosting, setHosting] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  // One room brings several onLiveChange calls (opened, results shown,
  // saved): only the first after null is it opening.
  const wasOpen = useRef(false);
  const { personal, team } = useMemo(() => splitSorts(sorts), [sorts]);
  const merged = useMemo(() => mergeMotivatorSorts(personal), [personal]);
  // One sort a person counts: their newest.
  const realPersonal = onePerPerson(personal).length;
  // The change round adds to a real team view only: an example's is cleared with
  // the example, and the team's answers would go with it.
  const realTeam = team.filter((s) => !isExampleId(s.id));
  const target = realTeam.find((s) => s.id === targetId) ?? realTeam[0] ?? null;
  const sheet = useMemo(() => motivatorRankSheet(), []);
  const questionnaire = useMemo(() => motivatorChangeQuestionnaire(change), [change]);
  const problem = round === "change" ? changeProblem(change, target) : null;

  const report = (room: { minN: number; unsaved: boolean } | null, sortId: string | null) =>
    onLiveChange(room ? { practice: "motivators", sortId, ...room } : null);

  /** A team view from the saved sorts, with Undo. */
  const merge = () => {
    const now = readMotivatorSorts(ws().motivatorSorts);
    const m = mergeMotivatorSorts(splitSorts(now).personal);
    if (!m) return;
    const sort = teamSortFromSorts(m, newMotivatorSortId(), nowIso(), todayLocalISO());
    const before = targetId;
    undoable({
      id: `mk-merge-${sort.id}`,
      label: "Merged the saved sorts",
      apply: () => {
        ws().upsertMotivatorSort(sort);
        onLog(MANAGEMENT_KIT_ACTIONS.ROUND_SAVED, {
          practice: "motivators",
          ballots: m.sorts,
          source: "sorts",
        });
      },
      revert: () => {
        ws().removeMotivatorSort(sort.id);
        setTargetId(before);
      },
    });
    setTargetId(sort.id);
    setNote(`Saved the team's view. ${mergeLine(m.sorts)}`);
  };

  /** A revealed rank round as the team's view (totals only); then the change round is next. */
  const saveRank = (result: RankRoundResult): false | (() => void) => {
    const sort = teamSortFromRank(result, newMotivatorSortId(), nowIso(), todayLocalISO());
    if (!sort) {
      setNote("This round isn't the motivators' round. Nothing was saved.");
      return false;
    }
    const before = targetId;
    ws().upsertMotivatorSort(sort);
    onLog(MANAGEMENT_KIT_ACTIONS.ROUND_SAVED, {
      practice: "motivators",
      ballots: result.ballots,
      source: sort.source,
    });
    setTargetId(sort.id);
    if (change.trim()) setRound("change");
    setNote(
      change.trim()
        ? "Saved the team's view. New round asks how the change moves each card."
        : "Saved the team's view."
    );
    return () => {
      ws().removeMotivatorSort(sort.id);
      setTargetId(before);
      setNote(null);
    };
  };

  /** A revealed or counted change round onto the team view (each card's less, same and more). */
  const saveChange = (result: VoteRoundResult): false | (() => void) => {
    if (result.questionnaireId !== MOTIVATOR_CHANGE_ID) return false;
    const all = readMotivatorSorts(ws().motivatorSorts);
    const cur = all.find((s) => s.id === target?.id && s.kind === "team" && !isExampleId(s.id));
    if (!cur) {
      setNote("That team's view isn't here any more. Nothing was saved.");
      return false;
    }
    // The round's title is the change cut to 120: keep the full text when it's the same change.
    const typed = cutText(change.replace(/\s+/g, " ").trim(), MANAGEMENT_KIT_MAX.change);
    const text = motivatorChangeQuestionnaire(typed)?.title === result.title ? typed : result.title;
    const applied = applyChangeResult(cur, result, text, nowIso());
    if (!applied) {
      setNote(`Fewer than ${result.minN} people answered every card. Nothing was saved.`);
      return false;
    }
    ws().upsertMotivatorSort(applied.sort);
    if (!isExampleId(cur.id)) {
      onLog(MANAGEMENT_KIT_ACTIONS.ROUND_SAVED, {
        practice: "change",
        ballots: result.ballots,
        source: result.source === "live" ? "room" : "facilitator",
      });
    }
    setNote(
      applied.withheld > 0
        ? `Saved how the change moves each card. ${applied.withheld} ${applied.withheld === 1 ? "card" : "cards"} fewer than ${result.minN} people answered kept no counts.`
        : "Saved how the change moves each card."
    );
    return () => {
      const now = readMotivatorSorts(ws().motivatorSorts).find((s) => s.id === cur.id);
      if (!now) return;
      const { change: _c, changeCounts: _cc, changeBallots: _cb, ...rest } = now;
      void _c;
      void _cc;
      void _cb;
      ws().upsertMotivatorSort({
        ...rest,
        ...(cur.change ? { change: cur.change } : {}),
        ...(cur.changeCounts ? { changeCounts: cur.changeCounts } : {}),
        ...(cur.changeBallots !== undefined ? { changeBallots: cur.changeBallots } : {}),
      });
      setNote(null);
    };
  };

  const liveChange = (room: { minN: number; unsaved: boolean } | null) => {
    const opened = room !== null && !wasOpen.current;
    wasOpen.current = room !== null;
    setHosting(room !== null);
    if (opened) {
      setNote(null);
      onLog(MANAGEMENT_KIT_ACTIONS.ROUND_STARTED, {
        practice: round === "rank" ? "motivators" : "change",
        items: sheet.options.length,
      });
    }
    report(room, target?.id ?? null);
  };

  const mergeButton = (
    <Button
      type="button"
      variant="outline"
      className="gap-1.5"
      disabled={!merged}
      aria-describedby="mk-merge-line"
      onClick={merge}
    >
      <Merge className="h-4 w-4" aria-hidden="true" />
      Merge saved sorts
    </Button>
  );
  const mergeText = (
    <span id="mk-merge-line">
      {mergeReadyLine(
        realPersonal,
        Boolean(merged),
        personal.some((s) => isExampleId(s.id))
      )}
    </span>
  );

  return (
    <div data-live-slot>
      <SectionCard
        title="The team's view"
        icon={Radio}
        titleSuffix={hosting ? "live" : undefined}
        contentClassName="space-y-4"
      >
        <p className="text-sm text-sub">
          Order the ten cards together: everyone puts them in order on their own phone, the most
          important first, and the room sees the points only, from 3 answers. Then ask how a change
          moves each card.
        </p>
        <Field
          label="The change (optional)"
          hint="Run the change round after the order, in the same room."
          className="min-w-0"
        >
          {(props) => (
            <Input
              {...props}
              value={change}
              maxLength={MANAGEMENT_KIT_MAX.change}
              placeholder="e.g. moving to a new office"
              onChange={(e) => setChange(e.target.value)}
            />
          )}
        </Field>
        <div role="group" aria-label="Which round" className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={round === "rank" ? "toolkit" : "outline"}
            aria-pressed={round === "rank"}
            onClick={() => setRound("rank")}
          >
            Order the cards
          </Button>
          <Button
            type="button"
            size="sm"
            variant={round === "change" ? "toolkit" : "outline"}
            aria-pressed={round === "change"}
            onClick={() => setRound("change")}
          >
            How the change moves them
          </Button>
        </div>
        {round === "change" && target && !problem && (
          <p className="text-xs text-sub">
            Adds how the change moves each card to the team&apos;s view of {dayLabel(target.date)}.
          </p>
        )}
        {round === "rank" ? (
          <VoteRoundPanel
            tool="management-kit"
            kind="rank"
            toolName={toolName}
            sheet={sheet}
            onSave={saveRank}
            blockedReason={hosting ? null : blockedReason}
            onLiveChange={liveChange}
            endRoomRef={endRoomRef}
            oneScreen={{ description: mergeText, action: mergeButton }}
            renderResults={(r) => <RankNote result={r} />}
            {...(crypto !== undefined ? { crypto } : {})}
          />
        ) : (
          <VoteRoundPanel
            tool="management-kit"
            toolName={toolName}
            questionnaire={problem ? null : questionnaire}
            onSave={saveChange}
            blockedReason={hosting ? null : (blockedReason ?? problem)}
            onLiveChange={liveChange}
            endRoomRef={endRoomRef}
            renderResults={(r) => <ChangeNote result={r} />}
            {...(crypto !== undefined ? { crypto } : {})}
          />
        )}
        {/* Live rooms off: the rank round's own one-screen way, outside the panel. */}
        {liveOff && round === "rank" && !hosting && !blockedReason && (
          <div className="min-w-0 space-y-2">
            <p className="text-sm text-sub">{mergeText}</p>
            {mergeButton}
          </div>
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

/** Under a revealed rank round: what Save round makes of it. */
function RankNote({ result }: { result: RankRoundResult }) {
  return (
    <p className="text-xs text-sub">
      Save round keeps the points of each card from {result.ballots} people as the team&apos;s view,
      never anyone&apos;s own order.
    </p>
  );
}

/** Under a revealed change round: each card's less, same and more. */
function ChangeNote({ result }: { result: VoteRoundResult }) {
  return (
    <ul className="space-y-1 text-xs text-sub" aria-label="How the change moves each card">
      {result.questions.map((q) => {
        const counts =
          q.distribution && q.distribution.length === 3
            ? ([q.distribution[0], q.distribution[1], q.distribution[2]] as const)
            : null;
        return (
          <li key={q.id} className="flex min-w-0 items-center gap-2">
            <MotivatorPicture id={q.id} className="h-7 w-7" />
            <span className="min-w-0 flex-1 break-words">
              {motivatorTitle(q.id)}:{" "}
              {counts ? changeCountsText(counts) : `fewer than ${result.minN} answered`}
            </span>
            {counts && (
              <span className="w-20 shrink-0 sm:w-40">
                <ChangeSplit counts={counts} />
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
