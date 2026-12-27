"use client";

/**
 * Where a check is answered, in the ways the tool offers:
 *   - "room": everyone on their own phone, or count entry from paper or a
 *     show of hands (the vote kit's `VoteRoundPanel`, scale kind, with its
 *     own "Run a live round", "Enter counts", "Reveal results" and "Save
 *     round"). Needs the tool's `tool`, so a tool without one (Scrum Master
 *     Growth) can never open a room;
 *   - "device": "Pass one phone round" (`PassDeviceRound`), beside count
 *     entry in the One screen card, or its own card without a room way;
 *   - "self": the check answered alone (`SelfCheckForm`, "Save my answers").
 *
 * The room's subject stays put: when a live room opens (the kit's
 * `onLiveChange` turns non-null) the panel snapshots the check, its
 * version, the audience, the title and the tool's `subjectKey` the room
 * was given, and uses them for the room's whole life (its questions, its
 * save and its results), whatever the tool shows meanwhile. The tool
 * disables its picker while live ("End the live round to change this.")
 * and asks before taking the room away, ending it through `endRoomRef` so
 * phones hear the host ended it. Count entry ("Enter counts") opens no
 * room, so it holds no subject: its totals belong to the subject they
 * were entered for, and another subject (another `subjectKey`, or without
 * keys another title) starts it again, empty.
 *
 * The phone round keeps its subject the same way from its first answer,
 * and `onDeviceChange` tells the tool when it starts, whether it holds
 * answers not saved, and when it ends, so the tool holds its own subject
 * and asks first just as for the room. It can't be saved while the tool
 * shows another subject (another `subjectKey`, or without keys another
 * title). Every save hands back the `subjectKey` its round started with
 * (`AssessmentSaveMeta`): the tool adds pairId, subject and name from it.
 *
 * A sensitive check (conflict, safety, feedback about one person) is
 * counted from paper only, asked once (`askOnce`: no New round after the
 * reveal, and the phone round has no Start over after its results) and
 * shows the host note. `onResultsShown` is told the first time results
 * show by each way. The panel writes nothing itself: `onSave` gets a draft
 * of totals, the tool adds name, date and the rest, writes it and returns
 * Undo (or false when it stored nothing, saying why itself).
 *
 * The vote kit loads only for a tool with a room way (next/dynamic). No AI
 * runs here: the summary panel is for saved rounds only.
 */

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import type { EndLiveRoomRef } from "@/components/collab/vote-room/host-vote-room";
import type { LiveVoteRoom } from "@/components/collab/vote-room/vote-round-panel";
import { part } from "@/components/shared/page-part";
import { questionnaireOf } from "@/lib/assessments/questionnaire";
import {
  draftFromVoteResult,
  minNFor,
  type AssessmentRoundDraft,
  type AssessmentSaveMeta,
} from "@/lib/assessments/rounds";
import { scoreRound } from "@/lib/assessments/score";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import type { VoteRoundResult } from "@/lib/realtime/vote-room/aggregate";
import type { VoteCrypto } from "@/lib/realtime/vote-room/crypto";
import type { ScaleRoomTool } from "@/lib/realtime/vote-room/protocol";
import { ASSESSMENT_SENSITIVE_HOST_NOTE } from "@/lib/site/assessment-disclosure";
import type { AssessmentAudience } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { PASS_DEVICE_LABEL, PassDeviceRound } from "./pass-device-round";
import { AssessmentResults } from "./results";
import { SelfCheckForm } from "./self-check-form";

/** The vote kit, loaded only when a room way is offered. */
const VoteRoundPanel = dynamic(
  part(() =>
    import("@/components/collab/vote-room/vote-round-panel").then((m) => m.VoteRoundPanel)
  ),
  { loading: () => <p className="text-sm text-sub">Preparing the round…</p> }
);

export type AssessmentWay = "room" | "device" | "self";

/** The ways results can show (a self check has no reveal). */
export type AssessmentShownWay = "room" | "device";

interface RunPanelBase {
  /** Shown in the room's consent title, e.g. "Team Assessments". */
  toolName: string;
  instrument: AssessmentInstrument;
  audience: AssessmentAudience;
  /** The questionnaire's title on phones (Feedback Studio's "Feedback for …"); default the check's name. */
  title?: string;
  /**
   * The tool's own key for who or what the round is about (Feedback
   * Studio's ask id, a pair id), held with the room's or phone round's
   * subject and handed back on save.
   */
  subjectKey?: string;
  /**
   * Write the round (the tool adds name, date, pairId, sprintId, subject,
   * going by `meta.subjectKey`, the key the round started with) and return
   * Undo, or false.
   */
  onSave: (draft: AssessmentRoundDraft, meta: AssessmentSaveMeta) => (() => void) | false;
  /** The live room opened (its minN, and whether revealed results are unsaved), changed, or closed (null). */
  onLiveChange?: (live: { minN: number; unsaved: boolean } | null) => void;
  /** The phone round started (its first answer; whether its answers are unsaved), changed, or ended (null). */
  onDeviceChange?: (device: { unsaved: boolean } | null) => void;
  /** The first time results show by each way. */
  onResultsShown?: (way: AssessmentShownWay) => void;
  /** Set while a room is open to a function that ends it for every phone (the signed end). */
  endRoomRef?: EndLiveRoomRef;
  /** Tests inject a fake (undefined: WebCrypto). */
  crypto?: VoteCrypto | null;
  /** The self way's heading ("Your own view"), when it sits beside other ways. */
  selfLabel?: string;
  /** Why the self way can't save yet (the tool's own check): shown, and its button is disabled. */
  selfProblem?: string | null;
  /**
   * A second self save while its toast is open joins the first one's Undo
   * (`SelfCheckForm`'s `chainUndo`): for a tool whose second save replaces
   * the first. Off by default, so each save's Undo takes back that save only.
   */
  selfChainUndo?: boolean;
  className?: string;
}

export type AssessmentRunPanelProps = RunPanelBase &
  (
    | { tool: ScaleRoomTool; ways: AssessmentWay[] }
    | { tool?: undefined; ways: Exclude<AssessmentWay, "room">[] }
  );

interface Subject {
  instrument: AssessmentInstrument;
  audience: AssessmentAudience;
  title?: string;
  subjectKey?: string;
}

/** The save's meta: the subject key a round started with, when the tool gave one. */
const metaOf = (s: Subject): AssessmentSaveMeta =>
  s.subjectKey !== undefined ? { subjectKey: s.subjectKey } : {};

/** Said under the panel when a round's totals can't be kept. */
export const OTHER_CHECK_PROBLEM =
  "These totals are for another check or version, so they weren't saved. Enter them again for the check shown now.";

export function nothingKeptProblem(minN: number): string {
  return `Every statement had fewer than ${minN} answers, so there is nothing to save.`;
}

/** A room's (or the count entry's) revealed totals, scored on the check they were asked for. */
function RoomResults({
  result,
  subject,
  onShown,
}: {
  result: VoteRoundResult;
  subject: Subject;
  onShown: () => void;
}) {
  const draft = draftFromVoteResult(subject.instrument, result, subject.audience);
  const ok = draft !== null;
  // Told when these results first show (the panel tells the tool once per way).
  useEffect(() => {
    if (ok) onShown();
  }, [ok, onShown]);
  if (!draft) {
    return <p className="text-sm text-sub">{OTHER_CHECK_PROBLEM}</p>;
  }
  return (
    <AssessmentResults
      instrument={subject.instrument}
      score={scoreRound(subject.instrument, draft)}
    />
  );
}

export function AssessmentRunPanel(props: AssessmentRunPanelProps) {
  const { toolName, onSave, endRoomRef, crypto, selfLabel, selfProblem, selfChainUndo, className } =
    props;
  const tool = props.tool;
  const ways = props.ways as readonly AssessmentWay[];
  const room = Boolean(tool) && ways.includes("room");
  const device = ways.includes("device");
  const self = ways.includes("self");

  const current: Subject = useMemo(
    () => ({
      instrument: props.instrument,
      audience: props.audience,
      title: props.title,
      subjectKey: props.subjectKey,
    }),
    [props.instrument, props.audience, props.title, props.subjectKey]
  );
  const currentRef = useRef(current);
  currentRef.current = current;

  // The room's subject: what the room was last given before it opened,
  // held from the moment it opens until the host closes it.
  const [snap, setSnap] = useState<Subject | null>(null);
  const snapRef = useRef<Subject | null>(null);
  const passedRef = useRef<Subject>(current);
  const active = snap ?? current;
  if (!snap) passedRef.current = current;

  const onLiveChangeRef = useRef(props.onLiveChange);
  onLiveChangeRef.current = props.onLiveChange;
  const onDeviceChangeRef = useRef(props.onDeviceChange);
  onDeviceChangeRef.current = props.onDeviceChange;
  const onResultsShownRef = useRef(props.onResultsShown);
  onResultsShownRef.current = props.onResultsShown;
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;

  const shownWays = useRef(new Set<AssessmentShownWay>());
  const markShown = useCallback((way: AssessmentShownWay) => {
    if (shownWays.current.has(way)) return;
    shownWays.current.add(way);
    onResultsShownRef.current?.(way);
  }, []);
  const roomShown = useCallback(() => markShown("room"), [markShown]);
  const deviceShown = useCallback(() => markShown("device"), [markShown]);

  const [saveProblem, setSaveProblem] = useState<string | null>(null);
  // A refusal is about the totals just offered: another check shown clears it.
  useEffect(() => setSaveProblem(null), [current.instrument, current.audience]);

  const handleLiveChange = useCallback((live: LiveVoteRoom | null) => {
    if (live && !snapRef.current) {
      snapRef.current = passedRef.current;
      setSnap(passedRef.current);
    } else if (!live && snapRef.current) {
      snapRef.current = null;
      setSnap(null);
    }
    onLiveChangeRef.current?.(live ? { minN: live.minN, unsaved: live.unsaved } : null);
  }, []);

  const saveRoom = useCallback((result: VoteRoundResult): false | (() => void) => {
    const subject = snapRef.current ?? currentRef.current;
    const draft = draftFromVoteResult(subject.instrument, result, subject.audience);
    if (!draft) {
      setSaveProblem(OTHER_CHECK_PROBLEM);
      return false;
    }
    if (Object.keys(draft.counts).length === 0) {
      setSaveProblem(nothingKeptProblem(draft.minN));
      return false;
    }
    setSaveProblem(null);
    return onSaveRef.current(draft, metaOf(subject));
  }, []);

  const renderRoomResults = useCallback(
    (result: VoteRoundResult) => (
      <RoomResults
        result={result}
        subject={snapRef.current ?? currentRef.current}
        onShown={roomShown}
      />
    ),
    [roomShown]
  );

  const questionnaire = useMemo(
    () => questionnaireOf(active.instrument, { title: active.title }),
    [active.instrument, active.title]
  );
  // Count entry keeps its totals only for the subject they were entered
  // for: another subject (another `subjectKey`, or without keys another
  // title) remounts the vote kit, so its totals can never be saved under
  // the subject shown at save time. An open room holds its subject (`snap`),
  // so the key stays put for the room's whole life.
  const roomKey = active.subjectKey ?? active.title ?? "";
  const sensitive = active.instrument.sensitive === true;
  const roomMinN = minNFor(active.instrument, tool);

  // "Pass one phone round": open or closed, and whether it holds answers.
  const [deviceOpen, setDeviceOpen] = useState(false);
  const [deviceBusy, setDeviceBusy] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const toggleDevice = () => {
    if (deviceOpen && deviceBusy) setConfirmClose(true);
    else setDeviceOpen((o) => !o);
  };
  const deviceButton = (
    <Button
      type="button"
      variant="outline"
      className="gap-1.5"
      aria-expanded={deviceOpen}
      onClick={toggleDevice}
    >
      <Smartphone className="h-4 w-4" aria-hidden="true" />
      {deviceOpen ? "Hide the phone round" : PASS_DEVICE_LABEL}
    </Button>
  );
  const deviceDescription =
    "Or pass one phone around: each person answers in turn, and only the totals are kept.";
  const saveDevice = useCallback((draft: AssessmentRoundDraft, meta: AssessmentSaveMeta) => {
    const undo = onSaveRef.current(draft, meta);
    if (undo !== false) setSaveProblem(null);
    return undo;
  }, []);
  // The phone round's start, unsaved answers and end: the close button asks
  // first while it holds unsaved answers, and the tool hears each change.
  const handleDeviceChange = useCallback((round: { unsaved: boolean } | null) => {
    setDeviceBusy(round?.unsaved === true);
    onDeviceChangeRef.current?.(round);
  }, []);

  return (
    <div className={cn("min-w-0 space-y-3", className)} data-testid="assessment-run-panel">
      {sensitive && (room || device) && (
        <p className="rounded-lg border border-border bg-card px-3 py-2 text-sm text-sub">
          {ASSESSMENT_SENSITIVE_HOST_NOTE}
        </p>
      )}

      {room && tool && (
        <VoteRoundPanel
          key={roomKey}
          tool={tool}
          kind="scale"
          toolName={toolName}
          questionnaire={questionnaire}
          minN={roomMinN}
          paperOnly={sensitive}
          askOnce={sensitive}
          alsoOneScreen={
            device ? { description: deviceDescription, action: deviceButton } : undefined
          }
          onLiveChange={handleLiveChange}
          endRoomRef={endRoomRef}
          crypto={crypto}
          onSave={saveRoom}
          renderResults={renderRoomResults}
        />
      )}
      {saveProblem && (
        <p className="text-sm text-danger" role="alert">
          {saveProblem}
        </p>
      )}

      {device && !room && (
        <div className="min-w-0 space-y-2 rounded-lg border border-border bg-card p-3">
          <p className="text-sm text-sub">
            Pass one phone around: each person answers in turn, and only the totals are kept.
          </p>
          <div className="flex flex-wrap items-center gap-2">{deviceButton}</div>
        </div>
      )}
      {device && deviceOpen && (
        <PassDeviceRound
          instrument={current.instrument}
          audience={current.audience}
          title={current.title}
          subjectKey={current.subjectKey}
          minN={minNFor(current.instrument, tool)}
          onSave={saveDevice}
          onResultsShown={deviceShown}
          onRoundChange={handleDeviceChange}
        />
      )}

      {self && (
        <SelfWay
          label={selfLabel}
          instrument={current.instrument}
          onSave={(draft) => onSaveRef.current(draft, metaOf(currentRef.current))}
          problem={selfProblem}
          chainUndo={selfChainUndo}
        />
      )}

      <ConfirmDialog
        open={confirmClose}
        onOpenChange={setConfirmClose}
        title="Close the phone round?"
        description="The answers it holds aren't saved, and closing it drops them."
        confirmLabel="Close the round"
        onConfirm={() => {
          setDeviceBusy(false);
          setDeviceOpen(false);
        }}
      />
    </div>
  );
}

function SelfWay({
  label,
  instrument,
  onSave,
  problem,
  chainUndo,
}: {
  label?: string;
  instrument: AssessmentInstrument;
  onSave: (draft: AssessmentRoundDraft) => (() => void) | false;
  problem?: string | null;
  chainUndo?: boolean;
}) {
  const headingId = useId();
  const form = (
    <SelfCheckForm
      instrument={instrument}
      onSave={onSave}
      problem={problem}
      chainUndo={chainUndo}
    />
  );
  if (!label) return form;
  return (
    <section aria-labelledby={headingId} className="min-w-0 space-y-2">
      <p id={headingId} className="text-sm font-semibold text-text">
        {label}
      </p>
      {form}
    </section>
  );
}
