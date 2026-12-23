"use client";

/**
 * A workshop run's live rooms (P3.8 a2), borrowed as Kickoff and PI
 * Planning borrow theirs, one at a time, loaded only when asked for:
 *
 * - "Collect from the room": the Audience Wall's room. People post from
 *   their phones without names; every round starts hidden until reveal.
 *   Only list sections with no owner column can take the posts (an answer
 *   there would name its poster). Save round adds the posts to the picked
 *   section, most upvoted first, duplicates merged as "(also: …)", cut to
 *   the line cap and to the room the section has left (the page says how
 *   many didn't fit), with the kit's Undo. A round saved again (it changed
 *   since) updates its own lines, as Kickoff's does (`roundSave`); with
 *   nothing to change, it is saved. Saved again into another section, its
 *   lines move there as room allows and the rest stay where they were.
 *   While it is live it registers with
 *   Amr's live-wall registry, counts only.
 * - "Vote in the room": Quick Vote's room. A dot vote on up to 12 of a
 *   section's lines (the Lightning Decision Jam), Now, How or Wow on each
 *   idea (How-Now-Wow), or a strength from 1 to 5 on each force or quality
 *   (Force Field, STAR: STAR's shows from 5 answers, so nobody's rating
 *   stands out, and so it is counted from paper slips, never a show of
 *   hands, and asked once). Every option and question is the line's own id,
 *   so the totals come back by id; Save round writes them into the run,
 *   with Undo.
 *
 * Each tells the panel while its room is open (and while results or posts
 * aren't saved), with the signed end, so the page can ask before taking the
 * room away. No AI is imported here: nothing a phone sends reaches it.
 */

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { WallRoomHost, type WallSessionState } from "@/components/collab/wall-room/wall-room-host";
import { VoteRoundPanel, type LiveVoteRoom } from "@/components/collab/vote-room/vote-round-panel";
import type { EndLiveRoomRef } from "@/components/collab/vote-room/host-vote-room";
import { Button } from "@/components/ui/button";
import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import { registerLiveWall } from "@/lib/audience-wall/live";
import { LIBERATING_STRUCTURES_ACTIONS } from "@/lib/history/event-actions";
import {
  captureSection,
  collectSections,
  type LsCaptureFormat,
  type LsVoteRoom,
} from "@/lib/liberating-structures/capture";
import {
  DOTS_OPTIONS_MAX,
  defaultDotsPick,
  dotsSheet,
  scaleQuestionnaire,
  withDotsResult,
  withScaleResult,
} from "@/lib/liberating-structures/rooms";
import {
  formatOfRun,
  itemsOf,
  oneLine,
  roomIn,
  shortText,
  withAddedLines,
  withSectionItems,
} from "@/lib/liberating-structures/runs";
import type { ChoiceSheet } from "@/lib/realtime/vote-room/choice";
import type { Questionnaire } from "@/lib/realtime/vote-room/protocol";
import type { VoteCrypto } from "@/lib/realtime/vote-room/crypto";
import {
  NO_ROUND_LINES,
  changedLines,
  lineFromPost,
  linesAfterSave,
  linesAfterUndo,
  linesOfRound,
  listsOfSave,
  plainLineNow,
  resaveWords,
  roundSave,
  savedIds,
  unsaveLines,
  type RoundLines,
} from "@/lib/realtime/wall-room/collect";
import type { WallRoundResult } from "@/lib/realtime/wall-room/protocol";
import type { WallRoom } from "@/lib/realtime/wall-room/use-wall-room";
import { STAR_ROOM_NOTE } from "@/lib/site/workshop-disclosure";
import { WORKSHOP_ITEM_MAX, type WorkshopRunItem } from "@/lib/stores/workspace-types";
import { RUN_GONE, type RunHandle, type RunRoomState } from "./run-handle";
import { SELECT_CLASS } from "./run-section";

/** The room's kind of wall, as Amr's room_status reports it. */
export const WORKSHOP_ROOM_KIND = "workshop";

/** Said when a picker can't change while its round is live. */
export const LIVE_PICK_REASON = "End the live round to change this.";

/* ── Collect from the room ─────────────────────────────────────────── */

export function RunCollectRoom({
  handle,
  sectionId,
  onRoomChange,
  crypto: cryptoImpl,
}: {
  handle: RunHandle;
  /** The section the button was pressed on: the room's posts go there unless the host picks another. */
  sectionId: string;
  onRoomChange: (room: RunRoomState | null) => void;
  /** Tests inject a fake (undefined: WebCrypto). */
  crypto?: VoteCrypto | null;
}) {
  const { run, read, write, log } = handle;
  const announce = useAnnounce();
  const format = formatOfRun(run);
  const targets = collectSections(format);
  const [target, setTarget] = useState(
    targets.some((d) => d.id === sectionId) ? sectionId : (targets[0]?.id ?? "")
  );
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const pickId = useId();
  const [session, setSession] = useState<WallSessionState | null>(null);
  const [roundUnsaved, setRoundUnsaved] = useState(false);
  const roomChange = useRef(onRoomChange);
  roomChange.current = onRoomChange;
  // The lines this round's saves put in, so a round saved again updates them.
  const kept = useRef<RoundLines>(NO_ROUND_LINES);

  useEffect(() => {
    // A hidden round's posts aren't in the session's own test.
    const unsaved = session ? session.unsaved || (session.live && roundUnsaved) : false;
    // The wall keeps reporting after it ends, until the host presses its
    // Close: ended with nothing unsaved, there is nothing left to ask about.
    roomChange.current(
      session && (session.live || unsaved)
        ? { live: session.live, unsaved, end: session.end }
        : null
    );
  }, [session, roundUnsaved]);
  useEffect(() => () => roomChange.current(null), []);

  const save = (result: WallRoundResult) => {
    const def = targets.find((d) => d.id === target);
    if (!def) {
      setProblem("Pick the section these posts go in, then save the round.");
      document.getElementById(pickId)?.focus();
      return false;
    }
    const cur = read();
    if (!cur) {
      // Deleted elsewhere while the room was up: nothing to add the posts to.
      setProblem(null);
      setNote(RUN_GONE);
      return false;
    }
    const before = linesOfRound(kept.current, result.roundId);
    const current = itemsOf(cur, def.id);
    const plan = roundSave(result.posts, {
      kept: before,
      list: def.id,
      items: current,
      now: (l) =>
        plainLineNow(
          itemsOf(cur, l.list).find((i) => i.id === l.id),
          l
        ),
      room: roomIn(cur, def),
      line: (p) => lineFromPost(p, WORKSHOP_ITEM_MAX),
    });
    const changed = new Map(changedLines(plan).map((c) => [c.line.id, c.text] as const));
    const { left, stayed } = plan;
    // Not one new post fits: refuse, whatever else the save would change (a
    // hide or a merge takes a line out), so the round stays unsaved and New
    // round, End room and the agent still ask before its posts go.
    if (plan.add.length === 0 && left > 0) {
      setProblem(`“${def.label}” is full. Delete a line there, or pick another section.`);
      return false;
    }
    if (plan.add.length === 0 && plan.drop.length === 0 && changed.size === 0) {
      // Every post has its line already, as it reads now (saved before,
      // say, or left where it was for want of room): the round is kept,
      // so it counts as saved.
      setProblem(null);
      setNote(
        stayed > 0
          ? `“${def.label}” is full, so this round's posts stay where they were.`
          : `Every post from this round is in “${def.label}” already.`
      );
      return;
    }
    const dropped = new Set(plan.drop.map((l) => l.id));
    // The sections it changes: the picked one, and any an earlier save of the round used.
    const lists = listsOfSave(plan, def.id);
    const was = new Map(lists.map((id) => [id, itemsOf(cur, id)] as const));
    let added: string[] = [];
    let wrote: { id: string; text: string }[] = [];
    const w = write((c, now) => {
      const base = lists.reduce(
        (acc, id) =>
          withSectionItems(
            acc,
            id,
            itemsOf(acc, id)
              .filter((i) => !dropped.has(i.id))
              .map((i) => {
                const text = changed.get(i.id);
                return text === undefined ? i : { ...i, text };
              }),
            now
          ),
        c
      );
      const out = withAddedLines(
        base,
        def.id,
        plan.add.map((a) => ({ text: a.text })),
        now
      );
      added = out.added;
      wrote = itemsOf(out.run, def.id).filter((i) => out.added.includes(i.id));
      // A line it takes out may have moved here: every planned line goes in, or nothing changes.
      if (out.added.length < plan.add.length) return null;
      return out.added.length > 0 || dropped.size > 0 || changed.size > 0 ? out.run : null;
    });
    if (!w.ok) {
      setProblem(w.message ?? "The posts couldn't be added.");
      return false;
    }
    kept.current = linesAfterSave(before, plan, def.id, wrote);
    const ids = new Set(added);
    const touched = savedIds(plan, added);
    if (added.length > 0) {
      log(LIBERATING_STRUCTURES_ACTIONS.ITEMS_COLLECTED, {
        structureId: run.structureId,
        section: def.id,
        count: added.length,
      });
    }
    const words = resaveWords(plan, changed.size);
    setProblem(null);
    setNote(
      [
        words ? `Updated this round's posts: ${words}.` : "",
        left > 0
          ? `${left} ${left === 1 ? "post" : "posts"} didn't fit: “${def.label}” holds ${def.max}.`
          : "",
        stayed > 0
          ? `${stayed} ${stayed === 1 ? "post stays where it was" : "posts stay where they were"}: “${def.label}” holds ${def.max}.`
          : "",
      ]
        .filter(Boolean)
        .join(" ") || null
    );
    announce(
      added.length > 0
        ? `Added ${added.length} ${added.length === 1 ? "post" : "posts"} from the room to “${def.label}”.`
        : `Updated this round's posts in “${def.label}”.`
    );
    return () => {
      write((c, now) =>
        lists.reduce(
          (acc, id) =>
            withSectionItems(
              acc,
              id,
              unsaveLines(itemsOf(acc, id), was.get(id) ?? [], {
                added: ids,
                changed: new Set(changed.keys()),
                dropped,
              }),
              now
            ),
          c
        )
      );
      const after = read();
      kept.current = linesAfterUndo(kept.current, before, touched, (id) =>
        Boolean(after && lists.some((l) => itemsOf(after, l).some((i) => i.id === id)))
      );
    };
  };

  const chosen = targets.find((d) => d.id === target);
  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <label htmlFor={pickId} className="text-sm font-medium text-text">
          Put the posts in
        </label>
        <select
          id={pickId}
          className={SELECT_CLASS}
          value={target}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? `${pickId}-problem` : `${pickId}-hint`}
          onChange={(e) => {
            setTarget(e.target.value);
            setProblem(null);
          }}
        >
          {targets.map((d) => (
            <option key={d.id} value={d.id}>
              {d.label}
            </option>
          ))}
        </select>
        {problem ? (
          <p id={`${pickId}-problem`} role="alert" className="text-sm text-danger">
            {problem}
          </p>
        ) : (
          <p id={`${pickId}-hint`} className="text-xs text-sub">
            Sections with an owner aren&apos;t offered: an answer there would name its poster.
          </p>
        )}
      </div>
      <WallRoomHost
        tool="audience-wall"
        toolName="Audience Wall"
        startLabel="Open the room"
        description="People post from their phones, without names. Nothing reaches the run until you press Save round."
        defaultPrompt={chosen?.prompt}
        promptSuggestions={targets.map((d) => d.prompt)}
        defaultMode="hidden"
        crypto={cryptoImpl}
        onSave={save}
        onSessionChange={setSession}
      >
        {(room, { unsaved }) => (
          <LiveWall room={room} unsaved={unsaved} onUnsavedChange={setRoundUnsaved} />
        )}
      </WallRoomHost>
      {note && (
        <p role="status" className="text-sm text-sub">
          {note}
        </p>
      )}
    </div>
  );
}

/**
 * Mounted only while the wall is live: registers it for Amr (counts only)
 * and passes on whether its round holds posts not saved yet.
 */
function LiveWall({
  room,
  unsaved,
  onUnsavedChange,
}: {
  room: WallRoom;
  unsaved: boolean;
  onUnsavedChange: (unsaved: boolean) => void;
}) {
  const roomRef = useRef(room);
  roomRef.current = room;
  const unsavedRef = useRef(unsaved);
  unsavedRef.current = unsaved;
  const changeRef = useRef(onUnsavedChange);
  changeRef.current = onUnsavedChange;

  useEffect(() => {
    changeRef.current(unsaved);
  }, [unsaved]);
  useEffect(() => () => changeRef.current(false), []);

  useEffect(
    () =>
      registerLiveWall({
        status: () => {
          const r = roomRef.current;
          return {
            prompt: r.round?.prompt ?? null,
            open: r.round?.open ?? false,
            mode: r.round?.mode ?? "hidden",
            posts: r.round?.count ?? 0,
            shown: Boolean(r.round && r.round.posts !== null),
            hands: r.hands.length,
            people: r.members.length,
            scoring: r.round?.scoring ?? null,
            kind: WORKSHOP_ROOM_KIND,
            unsaved: unsavedRef.current,
          };
        },
        openRound: (prompt, mode) => roomRef.current.openRound(prompt, mode),
        setOpen: (open) => roomRef.current.setOpen(open),
        reveal: () => roomRef.current.reveal(),
        lowerAllHands: () => roomRef.current.lowerAllHands(),
      }),
    []
  );
  return null;
}

/* ── Vote in the room ─────────────────────────────────────────────── */

/** The marks a save may change, kept so Undo puts them back. */
type Marks = Pick<WorkshopRunItem, "votes" | "strength" | "colour" | "colourVotes">;
const MARK_KEYS = ["votes", "strength", "colour", "colourVotes"] as const;

function marksOf(item: WorkshopRunItem): Marks {
  const out: Marks = {};
  for (const k of MARK_KEYS) if (item[k] !== undefined) Object.assign(out, { [k]: item[k] });
  return out;
}

export function RunVoteRoom({
  handle,
  sectionId,
  kind,
  onRoomChange,
  endRoomRef,
  onTypeVotes,
  crypto: cryptoImpl,
}: {
  handle: RunHandle;
  sectionId: string;
  kind: LsVoteRoom;
  onRoomChange: (room: RunRoomState | null) => void;
  endRoomRef: EndLiveRoomRef;
  /** The dot vote's one-screen way: type the totals into the Votes boxes. */
  onTypeVotes?: () => void;
  crypto?: VoteCrypto | null;
}) {
  const { run, read, write, log } = handle;
  const format: LsCaptureFormat = formatOfRun(run);
  const def = captureSection(format, sectionId);
  const [picked, setPicked] = useState<string[]>(() => defaultDotsPick(run, sectionId));
  /** The round's subject while its room is open: what the lines were when it opened. */
  const [snapshot, setSnapshot] = useState<{
    sheet: ChoiceSheet | null;
    questionnaire: Questionnaire | null;
  } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const roomChange = useRef(onRoomChange);
  roomChange.current = onRoomChange;
  const pickGroupId = useId();

  const sheet = kind === "dots" ? dotsSheet(run, sectionId, picked) : null;
  const questionnaire = kind === "dots" ? null : scaleQuestionnaire(run, sectionId, kind);
  const current = useRef({ sheet, questionnaire });
  current.current = { sheet, questionnaire };

  /** The room as the kit last told it, and whether it has ended (its ended panel shows). */
  const told = useRef<{ room: LiveVoteRoom | null; ended: boolean }>({ room: null, ended: false });
  const tell = useCallback(() => {
    const { room, ended } = told.current;
    if (!room) return;
    roomChange.current({
      live: !ended,
      unsaved: room.unsaved,
      end: () => endRoomRef.current?.() ?? Promise.resolve(),
    });
  }, [endRoomRef]);
  const onLiveChange = useCallback(
    (room: LiveVoteRoom | null) => {
      told.current.room = room;
      if (room) {
        // Only the first call after null is the room opening: hold its subject then.
        setSnapshot((s) => s ?? current.current);
        tell();
      } else {
        setSnapshot(null);
        roomChange.current(null);
      }
    },
    [tell]
  );
  const onRoomEndedChange = useCallback(
    (ended: boolean) => {
      told.current.ended = ended;
      tell();
    },
    [tell]
  );
  useEffect(() => () => roomChange.current(null), []);

  if (!def) return null;
  const live = snapshot !== null;
  // STAR rates how the group's own people get on: from 5 answers, as the
  // sensitive checks do, counted from paper slips, never a show of hands,
  // and asked once, so a second round with the same people can't single
  // anyone's rating out. Force Field and How-Now-Wow are open votes.
  const sensitive = kind === "rating";
  const minN = sensitive ? MIN_SAMPLE.psychSafety : undefined;

  /** Write a round's totals, with an undo that puts the section's marks back. */
  const saveWith = (
    apply: (
      cur: NonNullable<ReturnType<typeof read>>,
      now: string
    ) => {
      run: NonNullable<ReturnType<typeof read>>;
      updated: number;
      skipped: number;
    },
    ballots: number
  ): false | (() => void) => {
    const cur = read();
    if (!cur) {
      // Deleted elsewhere while the room was up: nothing to write the totals into.
      setNote(RUN_GONE);
      return false;
    }
    const before = new Map(itemsOf(cur, sectionId).map((i) => [i.id, marksOf(i)]));
    let updated = 0;
    let skipped = 0;
    const w = write((c, now) => {
      const out = apply(c, now);
      updated = out.updated;
      skipped = out.skipped;
      return out.updated > 0 ? out.run : null;
    });
    if (!w.ok) {
      setNote(w.message ?? "Nothing in this round could be saved: every line is withheld or gone.");
      return false;
    }
    log(LIBERATING_STRUCTURES_ACTIONS.VOTES_SAVED, {
      structureId: run.structureId,
      section: sectionId,
      ballots,
    });
    const from = `from ${ballots} ${ballots === 1 ? "answer" : "answers"}`;
    setNote(
      skipped > 0
        ? `Saved ${updated} ${updated === 1 ? "line" : "lines"} ${from}; ${skipped} left as ${skipped === 1 ? "it was" : "they were"}.`
        : `Saved ${updated} ${updated === 1 ? "line" : "lines"} ${from}.`
    );
    // The note is a status line: it announces itself, once.
    return () => {
      write((c, now) => ({
        ...c,
        sections: {
          ...c.sections,
          [sectionId]: itemsOf(c, sectionId).map((i) => {
            const was = before.get(i.id);
            if (!was) return i;
            const rest: WorkshopRunItem = { ...i };
            for (const k of MARK_KEYS) delete rest[k];
            return { ...rest, ...was };
          }),
        },
        updatedAt: now,
      }));
    };
  };

  const lines = itemsOf(run, sectionId).filter((i) => oneLine(i.text));
  return (
    <div className="space-y-3">
      {kind === "dots" && (
        <fieldset className="min-w-0 space-y-2" aria-describedby={`${pickGroupId}-why`}>
          <legend className="text-sm font-medium text-text">
            Lines to vote on (up to {DOTS_OPTIONS_MAX})
          </legend>
          <p id={`${pickGroupId}-why`} className="text-xs text-sub">
            {live
              ? LIVE_PICK_REASON
              : `Each person spreads ${def.dots} ${def.dots === 1 ? "dot" : "dots"}. The lines with the most votes are picked first.`}
          </p>
          {!live && onTypeVotes && (
            // Dot votes have no count entry: on one screen, the Votes boxes are the way.
            <div className="flex flex-wrap items-center gap-2">
              <p className="min-w-0 flex-1 basis-48 text-xs text-sub">
                No phones? Count the dots on paper or a board, then type each line&apos;s total in
                its Votes box.
              </p>
              <Button type="button" size="sm" variant="outline" onClick={onTypeVotes}>
                Type the votes
              </Button>
            </div>
          )}
          <ul className="space-y-1">
            {lines.map((item) => {
              const on = picked.includes(item.id);
              return (
                // The whole row is the target: 44 px tall on a coarse pointer.
                <li
                  key={item.id}
                  className="flex min-w-0 items-start gap-2 pointer-coarse:min-h-11 pointer-coarse:items-center"
                >
                  <input
                    type="checkbox"
                    id={`${pickGroupId}-${item.id}`}
                    className="mt-1 h-4 w-4 shrink-0 accent-accent pointer-coarse:mt-0 pointer-coarse:h-6 pointer-coarse:w-6"
                    checked={on}
                    disabled={live || (!on && picked.length >= DOTS_OPTIONS_MAX)}
                    onChange={() =>
                      setPicked((p) => (on ? p.filter((id) => id !== item.id) : [...p, item.id]))
                    }
                  />
                  <label
                    htmlFor={`${pickGroupId}-${item.id}`}
                    className="min-w-0 flex-1 break-words text-sm text-text pointer-coarse:py-2.5"
                  >
                    {shortText(item.text, 120)}
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
      )}
      {kind === "rating" && <p className="text-xs text-sub">{STAR_ROOM_NOTE}</p>}
      {kind === "dots" ? (
        <VoteRoundPanel
          tool="quick-vote"
          kind="choice"
          toolName="Quick Vote"
          sheet={snapshot?.sheet ?? sheet}
          onLiveChange={onLiveChange}
          onRoomEndedChange={onRoomEndedChange}
          endRoomRef={endRoomRef}
          crypto={cryptoImpl}
          onSave={(result) =>
            saveWith((c, now) => withDotsResult(c, sectionId, result, now), result.ballots)
          }
        />
      ) : (
        <VoteRoundPanel
          tool="quick-vote"
          kind="scale"
          toolName="Quick Vote"
          questionnaire={snapshot?.questionnaire ?? questionnaire}
          minN={minN}
          paperOnly={sensitive}
          askOnce={sensitive}
          onLiveChange={onLiveChange}
          onRoomEndedChange={onRoomEndedChange}
          endRoomRef={endRoomRef}
          crypto={cryptoImpl}
          onSave={(result) =>
            saveWith((c, now) => withScaleResult(c, sectionId, kind, result, now), result.ballots)
          }
        />
      )}
      {note && (
        <p role="status" className="text-sm text-sub">
          {note}
        </p>
      )}
    </div>
  );
}
