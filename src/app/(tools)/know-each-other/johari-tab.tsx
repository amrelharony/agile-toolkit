"use client";

/**
 * The Johari tab, on one screen only: pick a person and a word set; the
 * person picks their own words ("Hand the screen to Maya", Save my words);
 * then everyone else's picks, by passing the phone or from paper counted by
 * someone other than the person; then the words the team picked, and the
 * window's four panes on "Show Maya's window". A window exists per person
 * per set. Johari picks are never kept per person: only totals are saved,
 * with Undo. While the phone goes round, the earlier window and the
 * person's own-words controls stay off the screen.
 *
 * A round in progress (sheets passed but no window yet, or counts typed
 * but not saved) is reported to the page, which asks "Stop this round?"
 * before anything that would end it, and keeps the round's subject. Inside
 * the tab, switching the set or the way asks the same. A subject removed
 * meanwhile (a sync, Amr) says so and saves nothing.
 *
 * The page loads this with next/dynamic when the tab first opens, and
 * unmounts it when another tab is shown. No AI.
 */

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ChoiceAnswerForm } from "@/components/collab/vote-room/choice-answer-form";
import { ChoicePicture } from "@/components/ink/choice-picture";
import { SectionCreditLine } from "@/components/sectioned/section-credit";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { COLLECT_PAPER, COLLECT_PASS } from "@/lib/ink/drawings/options/know-each-other";
import { JOHARI_CREDIT } from "@/lib/know-each-other/credit";
import {
  EMPTY_TALLY,
  blankCounts,
  countsTyped,
  foldSheet,
  peersOf,
  seededWords,
  tallyReady,
  validateJohariCounts,
  withPeers,
  withSelfWords,
  withWindow,
  type JohariCounts as Totals,
} from "@/lib/know-each-other/johari";
import { KNOW_GONE, windowOf } from "@/lib/know-each-other/model";
import type { KnowSettings } from "@/lib/know-each-other/state";
import { updateKnowSettings } from "@/lib/know-each-other/store";
import { KNOW_WORD_SETS, plural } from "@/lib/know-each-other/words";
import { KNOW_EACH_OTHER_ACTIONS } from "@/lib/history/event-actions";
import type { VoteSubmitResult } from "@/lib/realtime/vote-room/use-vote-room";
import {
  KNOW_MAX,
  KNOW_WORD_SET_IDS,
  type KnowProfile,
  type KnowWordSetId,
} from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { cutText } from "@/lib/utils/cut-text";
import { isExampleId } from "@/lib/utils/example-id";
import { undoable } from "@/lib/utils/undoable";
import { stillSaved } from "@/lib/utils/still-saved";
import { SELECT_CLASS, shortDay } from "./fields";
import { JohariCounts } from "./johari-counts";
import { JohariPass, pickedIds } from "./johari-pass";
import { JohariWindowView } from "./johari-window";
import type { KnowPageHandle, KnowStopRef } from "./know-handle";

export interface JohariTabProps {
  /** Everyone here, read clean. */
  profiles: readonly KnowProfile[];
  /**
   * The person shown (shared with the manuals and maps), or null for the
   * first person here. While a round runs it is the round's subject: the
   * page sets it to the person shown when `onTallyChange(true)` arrives and
   * changes it only after asking and stopping the round. So during a round
   * an id no profile has means the subject's entries were removed meanwhile
   * (a sync or Amr): say `KNOW_GONE`, never switch to someone else.
   */
  personId: string | null;
  /** Show another person. While a round runs the page asks first, and stops it on yes. */
  onPersonChange: (profileId: string) => void;
  settings: KnowSettings;
  handle: KnowPageHandle;
  /**
   * A round in progress (picks not saved yet), or not, reported each time
   * it starts and ends, on unmount too. While it runs, the page asks "Stop
   * this round?" before anything that would end it: another person (the
   * People panel, a link, this tab's own picker), another tab (a tab or a
   * `?tab=` link), Load example, Clear example, removing the subject and
   * Remove everyone. A person added meanwhile is added without being shown.
   */
  onTallyChange: (busy: boolean) => void;
  /**
   * Set it while a round runs to a function that drops the picks and ends
   * the round (then report `onTallyChange(false)`); the page calls it when
   * the person confirms "Stop the round", before it goes on.
   */
  stopTallyRef: KnowStopRef;
}

const isSetId = (v: string): v is KnowWordSetId =>
  (KNOW_WORD_SET_IDS as readonly string[]).includes(v);

/** The tab's own ask before something ends a round, in the page's words. */
const STOP_ASK = {
  title: "Stop this round?",
  description: "The picks so far are dropped.",
  confirm: "Stop the round",
};

export function JohariTab({
  profiles,
  personId,
  onPersonChange,
  settings,
  handle,
  onTallyChange,
  stopTallyRef,
}: JohariTabProps) {
  const whoId = useId();
  const setFieldId = useId();
  const [chosenSet, setChosenSet] = useState<KnowWordSetId | null>(null);
  /** The round in progress: whose and which set, held while it runs. */
  const [round, setRound] = useState<{ profileId: string; setId: KnowWordSetId } | null>(null);
  const [askSet, setAskSet] = useState<KnowWordSetId | null>(null);
  const reported = useRef(false);
  const whoRef = useRef<HTMLSelectElement>(null);
  /** Focus "Whose window" once it shows the next person. */
  const focusWho = useRef(false);

  useEffect(() => {
    if (!focusWho.current || !whoRef.current) return;
    focusWho.current = false;
    whoRef.current.focus();
  });

  const setId = round?.setId ?? chosenSet ?? settings.wordSetId;
  const found = personId ? (profiles.find((p) => p.id === personId) ?? null) : null;
  const subjectId = round?.profileId ?? found?.id ?? profiles[0]?.id ?? null;
  const subject = subjectId ? (profiles.find((p) => p.id === subjectId) ?? null) : null;

  const report = useCallback(
    (busy: boolean) => {
      if (reported.current === busy) return;
      reported.current = busy;
      onTallyChange(busy);
    },
    [onTallyChange]
  );
  // Tell the page the round ended when the tab goes away mid-round.
  useEffect(
    () => () => {
      if (reported.current) {
        reported.current = false;
        onTallyChange(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  /** The inner part says a round started or ended. */
  const onBusy = useCallback(
    (busy: boolean, of: { profileId: string; setId: KnowWordSetId } | null) => {
      setRound(busy ? of : null);
      report(busy);
    },
    [report]
  );

  const chooseSet = (next: KnowWordSetId) => {
    setChosenSet(next);
    // The set a window starts on, kept for the next visit and the fill-in link.
    updateKnowSettings((s) => (s.wordSetId === next ? null : { ...s, wordSetId: next }));
  };

  if (profiles.length === 0) {
    return <p className="text-sm text-sub">Add a person above, then pick their words here.</p>;
  }

  return (
    <div className="space-y-5">
      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:flex-wrap">
        <div className="flex min-w-0 flex-col gap-1.5 sm:max-w-sm sm:flex-1 sm:basis-56">
          <label htmlFor={whoId} className="text-sm text-text">
            Whose window
          </label>
          <select
            ref={whoRef}
            id={whoId}
            value={subjectId ?? ""}
            onChange={(e) => onPersonChange(e.target.value)}
            className={SELECT_CLASS}
          >
            {!subject && subjectId && <option value={subjectId}>Removed</option>}
            {profiles.map((p) => (
              <option key={p.id} value={p.id} dir="auto">
                {p.name}
                {isExampleId(p.id) ? " (example)" : ""}
              </option>
            ))}
          </select>
        </div>
        <div className="flex min-w-0 flex-col gap-1.5 sm:max-w-sm sm:flex-1 sm:basis-56">
          <label htmlFor={setFieldId} className="text-sm text-text">
            Word set
          </label>
          <select
            id={setFieldId}
            value={setId}
            onChange={(e) => {
              const next = e.target.value;
              if (!isSetId(next) || next === setId) return;
              if (round) setAskSet(next);
              else chooseSet(next);
            }}
            className={SELECT_CLASS}
          >
            {KNOW_WORD_SETS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {subjectId && (
        <JohariFor
          key={`${subjectId}:${setId}`}
          subject={subject}
          subjectId={subjectId}
          setId={setId}
          handle={handle}
          onBusy={onBusy}
          stopTallyRef={stopTallyRef}
          onGoneStopped={() => {
            focusWho.current = true;
          }}
        />
      )}

      <SectionCreditLine credit={JOHARI_CREDIT} />

      <ConfirmDialog
        open={askSet !== null}
        onOpenChange={(open) => {
          if (!open) setAskSet(null);
        }}
        title={STOP_ASK.title}
        description={STOP_ASK.description}
        confirmLabel={STOP_ASK.confirm}
        cancelLabel="Keep going"
        onConfirm={() => {
          const next = askSet;
          setAskSet(null);
          stopTallyRef.current?.();
          if (next) chooseSet(next);
        }}
      />
    </div>
  );
}

type Way = "pass" | "paper";

/**
 * One person's window for one set: their own words, the team's picks and
 * the results. Keyed by person and set, so its round, draft and toggles
 * start fresh for each; while a round runs the tab keeps the key.
 */
function JohariFor({
  subject,
  subjectId,
  setId,
  handle,
  onBusy,
  stopTallyRef,
  onGoneStopped,
}: {
  /** Null when the round's subject was removed meanwhile. */
  subject: KnowProfile | null;
  subjectId: string;
  setId: KnowWordSetId;
  handle: KnowPageHandle;
  onBusy: (busy: boolean, of: { profileId: string; setId: KnowWordSetId } | null) => void;
  stopTallyRef: KnowStopRef;
  /** A removed subject's round was stopped: the tab moves on to someone else. */
  onGoneStopped: () => void;
}) {
  const ownId = useId();
  const teamId = useId();
  /** The person's own sheet is open (the team's picks hide meanwhile). */
  const [selfOpen, setSelfOpen] = useState(false);
  const [selfProblem, setSelfProblem] = useState<string | null>(null);
  const [way, setWay] = useState<Way | null>(null);
  const [tally, setTally] = useState(EMPTY_TALLY);
  const [sheet, setSheet] = useState(1);
  const [closed, setClosed] = useState(false);
  const [draft, setDraft] = useState(blankCounts);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [ask, setAsk] = useState<{
    title: string;
    description: string;
    confirm: string;
    go: () => void;
  } | null>(null);
  const savedRef = useRef<HTMLParagraphElement>(null);
  const selfRef = useRef<HTMLParagraphElement>(null);
  const handRef = useRef<HTMLButtonElement>(null);
  const resultsRef = useRef<HTMLHeadingElement>(null);
  /** The pass round's status line, after Start a new round. */
  const passStatusRef = useRef<HTMLParagraphElement>(null);
  /** "Pass the phone", after Stop the round (the button that opened it). */
  const passWayRef = useRef<HTMLButtonElement>(null);
  const focusNext = useRef<"saved" | "self" | "hand" | "results" | "status" | "way" | null>(null);
  // The name stays known if the subject is removed mid-round.
  const nameRef = useRef(subject?.name ?? "");
  if (subject) nameRef.current = subject.name;
  const name = nameRef.current;

  const busy =
    (way === "pass" && tally.people > 0 && !closed) || (way === "paper" && countsTyped(draft));
  /**
   * Sheets go round (from the first, before anyone picks): the earlier
   * window's counts and the person's own-words controls stay off the
   * passed phone, so nothing anchors a pick and no passer reads or saves
   * over the person's own words. They show again once the round is closed
   * or stopped.
   */
  const passing = way === "pass" && !closed;
  const win = subject ? windowOf(subject, setId) : undefined;
  const words = seededWords(subjectId, setId);

  /** What this part last told the tab, for its unmount. */
  const toldBusy = useRef(false);
  useEffect(() => {
    toldBusy.current = busy;
    onBusy(busy, busy ? { profileId: subjectId, setId } : null);
  }, [busy, subjectId, setId, onBusy]);
  // Going away mid-round ends the round: say so, or the page keeps asking
  // about it (the tab's own "nobody here" screen unmounts this part when
  // the last person is removed by a sync or by Amr).
  useEffect(
    () => () => {
      if (toldBusy.current) onBusy(false, null);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  /** Drop the round's picks or typed counts. */
  const reset = useCallback(() => {
    setTally(EMPTY_TALLY);
    setSheet((n) => n + 1);
    setDraft(blankCounts());
    setErrors({});
    setProblem(null);
  }, []);

  // The page's way to stop the round on a confirmed ask.
  useEffect(() => {
    if (!busy) return;
    const stop = () => {
      reset();
      setWay(null);
      onBusy(false, null);
    };
    stopTallyRef.current = stop;
    return () => {
      if (stopTallyRef.current === stop) stopTallyRef.current = null;
    };
  }, [busy, reset, onBusy, stopTallyRef]);

  // Focus waits for its target: a store write can render before this part does.
  useEffect(() => {
    const want = focusNext.current;
    if (!want) return;
    const targets = {
      saved: savedRef,
      self: selfRef,
      hand: handRef,
      results: resultsRef,
      status: passStatusRef,
      way: passWayRef,
    } as const;
    const target = targets[want].current;
    if (!target) return;
    focusNext.current = null;
    target.focus();
  });

  /** Ask first while a round runs; otherwise go. */
  const guard = (go: () => void) => {
    if (!busy) return go();
    setAsk({
      ...STOP_ASK,
      go: () => {
        reset();
        go();
      },
    });
  };

  if (!subject) {
    return (
      <div className="space-y-2">
        <p role="alert" className="text-sm text-danger">
          {KNOW_GONE}
        </p>
        <Button
          type="button"
          variant="outline"
          className="min-touch-coarse"
          onClick={() => {
            reset();
            setWay(null);
            // The tab shows someone else next: focus goes to its picker.
            onGoneStopped();
          }}
        >
          Stop the round
        </Button>
      </div>
    );
  }

  const replaceLine = win?.peers
    ? `Replaces the picks of ${win.peers.people} people from ${shortDay(win.peers.at)}.`
    : null;

  const saveSelf = (picks: string[]): VoteSubmitResult => {
    const before = handle.read(subjectId);
    if (!before) {
      setSelfProblem(KNOW_GONE);
      return "kept";
    }
    const was = windowOf(before, setId)?.self ?? [];
    let saved = picks;
    undoable({
      id: `know-self-${subjectId}-${setId}-${Date.now()}`,
      label: `Saved ${name}'s own words`,
      apply: () => {
        handle.write(subjectId, (cur, now) => withSelfWords(cur, setId, picks, now));
        const cur = handle.read(subjectId);
        saved = (cur && windowOf(cur, setId)?.self) ?? [];
      },
      revert: () => {
        const cur = handle.read(subjectId);
        // Picked again since: the newer words stay. Their order says nothing.
        const own = cur ? (windowOf(cur, setId)?.self ?? []) : saved;
        if (!stillSaved([...own].sort(), [...saved].sort(), `${name}'s own words`, [...was].sort()))
          return;
        handle.write(subjectId, (cur, now) => withSelfWords(cur, setId, was, now));
      },
    });
    handle.saved(subjectId, "words");
    setSelfProblem(null);
    setSelfOpen(false);
    focusNext.current = "saved";
    return "sent";
  };

  /** Save the team's totals with Undo; the sentence that says why not, or null. */
  const saveWindow = (totals: Totals, how: "pass" | "paper"): string | null => {
    const before = handle.read(subjectId);
    if (!before) return KNOW_GONE;
    const was = windowOf(before, setId)?.peers;
    let saved = was;
    undoable({
      id: `know-window-${subjectId}-${setId}-${Date.now()}`,
      label: `Saved the team's words for ${name}`,
      apply: () => {
        handle.write(subjectId, (cur, now) =>
          withPeers(cur, setId, peersOf(totals, how, now), now)
        );
        const cur = handle.read(subjectId);
        saved = cur ? windowOf(cur, setId)?.peers : undefined;
      },
      revert: () => {
        const cur = handle.read(subjectId);
        // Counted again since: the newer totals stay.
        const totals = cur ? windowOf(cur, setId)?.peers : saved;
        if (!stillSaved(totals, saved, `the team's words for ${name}`)) return;
        handle.write(subjectId, (cur, now) => {
          const self = windowOf(cur, setId)?.self;
          return withWindow(
            cur,
            setId,
            { setId, ...(self ? { self } : {}), ...(was ? { peers: was } : {}) },
            now
          );
        });
      },
    });
    handle.log(subjectId, KNOW_EACH_OTHER_ACTIONS.WINDOW_SAVED, {
      set: setId,
      people: totals.people,
      how,
    });
    handle.saved(subjectId, "words");
    focusNext.current = "results";
    return null;
  };

  const showWindow = () => {
    if (!tallyReady(tally)) return;
    const refused = saveWindow({ people: tally.people, counts: tally.counts }, "pass");
    if (refused) {
      setProblem(refused);
      return;
    }
    setTally(EMPTY_TALLY);
    setProblem(null);
    setClosed(true);
  };

  const saveCounts = () => {
    const checked = validateJohariCounts(draft, setId);
    if (!checked.ok) {
      setErrors(checked.errors as Record<string, string>);
      return;
    }
    const refused = saveWindow(checked.values, "paper");
    if (refused) {
      setErrors({ save: refused });
      return;
    }
    setDraft(blankCounts());
    setErrors({});
  };

  const self = win?.self ?? [];

  return (
    <div className="space-y-5">
      <section aria-labelledby={ownId} className="min-w-0 space-y-2">
        <h3 id={ownId} className="break-words text-base font-semibold text-text">
          {name}&apos;s own words
        </h3>
        {selfOpen ? (
          // One sheet on screen at a time: the team's picks hide while this is open.
          <div className="min-w-0 space-y-2 rounded-lg border border-border bg-surface p-3">
            <p ref={selfRef} tabIndex={-1} className="text-sm text-sub outline-none">
              Only {name} picks here.
            </p>
            <ChoiceAnswerForm
              sheet={{
                id: `self:${setId}`,
                title: `Pick up to ${KNOW_MAX.picks} words that fit you, ${cutText(name, 40)}`,
                mode: "multi",
                limit: KNOW_MAX.picks,
                options: words.map((w) => ({ id: w.id, text: w.label })),
              }}
              submitLabel="Save my words"
              onSubmit={async (d) => saveSelf(pickedIds(d))}
            />
            {selfProblem && (
              <p role="alert" className="text-sm text-danger">
                {selfProblem}
              </p>
            )}
            <Button
              type="button"
              variant="ghost"
              className="min-touch-coarse"
              onClick={() => {
                setSelfOpen(false);
                setSelfProblem(null);
                focusNext.current = "hand";
              }}
            >
              Cancel
            </Button>
          </div>
        ) : passing ? (
          <p className="text-sm text-sub">{name}&apos;s own words wait until this round is over.</p>
        ) : (
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {self.length > 0 && (
              <p ref={savedRef} tabIndex={-1} className="min-w-0 text-sm text-text outline-none">
                {name} picked {plural(self.length, "word")} for themselves. They show only in the
                window.
              </p>
            )}
            <Button
              ref={handRef}
              type="button"
              variant={self.length > 0 ? "outline" : "toolkit"}
              // A name runs to 80 characters: the label wraps rather than push the page sideways.
              className="min-touch-coarse h-auto max-w-full whitespace-normal text-left [overflow-wrap:anywhere] md-fine:h-auto"
              onClick={() => {
                setSelfOpen(true);
                focusNext.current = "self";
              }}
            >
              {self.length > 0 ? `Hand the screen to ${name} again` : `Hand the screen to ${name}`}
            </Button>
          </div>
        )}
      </section>

      <section aria-labelledby={teamId} className="min-w-0 space-y-3" hidden={selfOpen}>
        <h3 id={teamId} className="break-words text-base font-semibold text-text">
          Everyone else&apos;s picks
        </h3>
        <div
          role="group"
          aria-label="How to collect the picks"
          className="flex min-w-0 flex-wrap gap-2"
        >
          {(
            [
              ["pass", "Pass the phone", COLLECT_PASS],
              ["paper", "Enter counts from paper", COLLECT_PAPER],
            ] as const
          ).map(([value, label, drawing]) => (
            <Button
              key={value}
              ref={value === "pass" ? passWayRef : undefined}
              type="button"
              variant="outline"
              className={cn(
                "h-auto gap-3 py-1.5 md-fine:h-auto",
                way === value && "border-accent bg-surface font-semibold"
              )}
              aria-pressed={way === value}
              onClick={() => {
                if (way === value) return;
                guard(() => {
                  setClosed(false);
                  setWay(value);
                });
              }}
            >
              <ChoicePicture drawing={drawing} chosen={way === value} className="h-11 w-11" />
              {label}
            </Button>
          ))}
        </div>
        {way === "pass" && (
          <JohariPass
            name={name}
            words={words}
            sheet={sheet}
            people={tally.people}
            closed={closed}
            replaceLine={replaceLine}
            problem={problem}
            onSheet={(picks) => {
              const next = foldSheet(tally, picks, setId);
              if (next === tally) return "incomplete";
              setTally(next);
              setSheet((n) => n + 1);
              return "sent";
            }}
            onShow={showWindow}
            onNewRound={() =>
              setAsk({
                title: "Start a new round?",
                description:
                  "The window keeps these totals until the new round's window is saved over them.",
                confirm: "Start a new round",
                go: () => {
                  reset();
                  setClosed(false);
                  // The button that asked is gone: focus the new round's status line.
                  focusNext.current = "status";
                },
              })
            }
            onStop={() =>
              guard(() => {
                setWay(null);
                // Stop the round is gone with the round: back to the button that opened it.
                focusNext.current = "way";
              })
            }
            statusRef={passStatusRef}
          />
        )}
        {way === "paper" && (
          <JohariCounts
            name={name}
            words={words}
            draft={draft}
            onDraft={(next) => {
              setDraft(next);
              if (Object.keys(errors).length > 0) setErrors({});
            }}
            errors={errors}
            replaceLine={replaceLine}
            onSave={saveCounts}
          />
        )}
      </section>

      {!selfOpen && !passing && <JohariWindowView ref={resultsRef} window={win} name={name} />}

      <ConfirmDialog
        open={ask !== null}
        onOpenChange={(open) => {
          if (!open) setAsk(null);
        }}
        title={ask?.title ?? ""}
        description={ask?.description}
        confirmLabel={ask?.confirm ?? "Go on"}
        cancelLabel="Keep going"
        onConfirm={() => {
          const go = ask?.go;
          setAsk(null);
          go?.();
        }}
      />
    </div>
  );
}
