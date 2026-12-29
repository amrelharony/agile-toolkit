"use client";

/**
 * Feedback Studio's Ask tab, loaded with next/dynamic so the Write tab and
 * `/` never carry the assessment engine: the rounds list, "New round", and
 * the round shown, run through the engine's run panel (everyone's phones,
 * one passed phone, paper counted by someone else, and an own view) and
 * read through its results, compare, trend and summary views.
 *
 * A round is asked once: the ask is stamped `askedAt` the first time a live
 * room or a passed phone shows its results, or when its totals are saved
 * (count entry's totals mark it only once saved, so Save round is still
 * there after Show totals), and from then on only an own view can be
 * added. While a room is open or a phone round holds answers, the panel
 * keeps its round on screen with only the way that asked it (and the own
 * view), and showing another round or deleting this one asks first, then
 * ends the room with the signed end so phones hear the host ended it.
 *
 * Rows are the engine's `AssessmentRound`, totals only, named neutrally
 * from the role; who a round is about and what you'll try stay in the
 * tool's own store.
 */

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from "react";
import { Plus, Trash2, Users } from "lucide-react";
import { useLoadedInstruments } from "@/components/assessments/use-loaded-instruments";
import { AssessmentRunPanel } from "@/components/assessments/run-panel";
import type { EndLiveRoomRef } from "@/components/collab/vote-room/host-vote-room";
import { InkArt } from "@/components/ink/ink-art";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { LoadExampleButton, isExampleId } from "@/components/tool-frame/example-data";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import type { AssessmentRoundDraft, AssessmentSaveMeta } from "@/lib/assessments/rounds";
import { newAssessmentRoundId, roundsFor } from "@/lib/assessments/rounds";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { cheer } from "@/lib/celebrate/cheer";
import {
  ASKS_FULL,
  ASK_STATUS_LABELS,
  askStatus,
  audienceFor,
  newAskId,
  planAsk,
  roundNameFor,
  roundTitle,
  waysFor,
  type AskDraft,
} from "@/lib/feedback-studio/asks";
import {
  FEEDBACK_LIMITS,
  FEEDBACK_ROLES,
  FEEDBACK_ROLE_INSTRUMENT,
  FEEDBACK_ROLE_LABELS,
  FEEDBACK_TOO_BIG,
  type FeedbackAsk,
} from "@/lib/feedback-studio/state";
import { feedbackStudioState, updateFeedbackStudio } from "@/lib/feedback-studio/store";
import { FEEDBACK_STUDIO_ACTIONS } from "@/lib/history/event-actions";
import { AMR_RFC } from "@/lib/mascot/pictures/rfc";
import type { VoteCrypto } from "@/lib/realtime/vote-room/crypto";
import {
  FEEDBACK_ANSWER_TOO_LINE,
  FEEDBACK_HOSTING_LINE,
  FEEDBACK_PAPER_LINE,
  FEEDBACK_ROUNDS_LINE,
  FEEDBACK_SETUP_LINES,
  FEEDBACK_TITLE_LINE,
} from "@/lib/site/feedback-disclosure";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  ENTITY_ROW_MAX_BYTES,
  type AssessmentRound,
  type AssessmentSummary,
  type TeamMember,
} from "@/lib/stores/workspace-types";
import { focusSoon } from "@/lib/utils/focus-soon";
import { todayLocalISO } from "@/lib/utils/formatters";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { undoable } from "@/lib/utils/undoable";
import { AskForm } from "./ask-form";
import { AskRead } from "./ask-read";
import { ABOUT_ART, AnswersMark } from "./feedback-art";
import { Chip, Panel } from "./fields";
import { dayLabel, localDay } from "./markdown";
import { feedbackRoundsMarkdown, type AskRows } from "./rounds-markdown";

const TOOL = "feedback-studio" as const;

/** Every role's statement set, loaded when the tab first shows. */
const ALL_INSTRUMENTS = FEEDBACK_ROLES.map((r) => FEEDBACK_ROLE_INSTRUMENT[r]);

/** The Undo toasts' ids, so these never merge with another action's toast. */
export const ASK_TOAST_IDS = {
  removed: "feedback-ask-removed",
  ownReplaced: "feedback-own-view-replaced",
} as const;

/** What would end a live round: showing another round, or deleting this one. */
export type AskGuard = "switch" | "delete";

/** A room or phone round in progress, as the page holds it. */
export interface AskBusy {
  askId: string;
  /** "room": a live room is open; "device": a phone round holds answers. */
  kind: "room" | "device";
  unsaved: boolean;
}

export interface AskTabProps {
  asks: readonly FeedbackAsk[];
  /** Every saved assessment round (raw): this tab reads its own through the engine. */
  rounds: readonly unknown[];
  roster: readonly TeamMember[];
  today: string;
  log: (action: string, payload: Record<string, unknown>, rowId: string) => void;
  /** The round shown, and asking to show another (the page holds it). */
  shownAskId: string | null;
  onShow: (id: string | null) => void;
  /** Run `go`, or, while a round is live, ask first and end it. */
  guard: (kind: AskGuard, askId: string, go: () => void) => void;
  onBusyChange: (busy: AskBusy | null) => void;
  endRoomRef: EndLiveRoomRef;
  /**
   * Set to a function that lets go of the round held on screen, once the
   * page has ended its room (or dropped its phone round), so another can
   * show.
   */
  releaseRef: MutableRefObject<(() => void) | null>;
  onLoadExample: () => void;
  /** Tests inject a fake (undefined: WebCrypto). */
  crypto?: VoteCrypto | null;
}

const ws = () => useWorkspaceStore.getState();

/** Each round's name for its buttons ("the round about Alex (Scrum Master)"), unique on the page. */
export function askNames(asks: readonly FeedbackAsk[]): Map<string, string> {
  const base = (a: FeedbackAsk) => `the round about ${a.subject} (${FEEDBACK_ROLE_LABELS[a.role]})`;
  const counts = new Map<string, number>();
  for (const a of asks) counts.set(base(a), (counts.get(base(a)) ?? 0) + 1);
  const seen = new Map<string, number>();
  return new Map(
    asks.map((a) => {
      const b = base(a);
      if ((counts.get(b) ?? 0) < 2) return [a.id, b];
      const k = (seen.get(b) ?? 0) + 1;
      seen.set(b, k);
      const day = a.createdAt ? ` set up ${dayLabel(localDay(a.createdAt))}` : "";
      return [a.id, `${b}${day} (${k})`];
    })
  );
}

export function AskTab({
  asks,
  rounds,
  roster,
  today,
  log,
  shownAskId,
  onShow,
  guard,
  onBusyChange,
  endRoomRef,
  releaseRef,
  onLoadExample,
  crypto,
}: AskTabProps) {
  const uid = useId();
  const loaded = useLoadedInstruments(ALL_INSTRUMENTS);
  const instruments = useMemo(
    () => new Map(loaded.instruments.map((i) => [i.id, i] as const)),
    [loaded.instruments]
  );
  const rows = useMemo(() => roundsFor(rounds, TOOL), [rounds]);
  const rowsOf = useCallback(
    (ask: FeedbackAsk): AskRows => {
      const mine = rows.filter((r) => r.pairId === ask.id);
      const pick = (aud: AssessmentRound["audience"]) => {
        const xs = mine.filter((r) => r.audience === aud);
        return xs.length > 0 ? xs[xs.length - 1] : null;
      };
      return { others: pick(audienceFor(ask, "others")), own: pick("self") };
    },
    [rows]
  );
  const names = useMemo(() => askNames(asks), [asks]);
  const [creating, setCreating] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const rowRefs = useRef(new Map<string, HTMLElement>());
  const formBox = useRef<HTMLDivElement>(null);
  const newButton = useRef<HTMLButtonElement>(null);

  /* ── The live round: held on screen while it runs ───────────────────── */

  const [busy, setBusy] = useState<AskBusy | null>(null);
  const roomRef = useRef<AskBusy | null>(null);
  const deviceRef = useRef<AskBusy | null>(null);
  /**
   * The way that asked the round held on screen (its live room's or phone
   * round's results showed, or its totals were saved): while held, only
   * that way and the own view stay, so the other can't reveal it again.
   */
  const [askedBy, setAskedBy] = useState<{ askId: string; way: "room" | "device" } | null>(null);
  const report = useCallback(() => {
    const next = roomRef.current ?? deviceRef.current;
    setBusy(next);
    onBusyChange(next);
  }, [onBusyChange]);

  /** Let go of the round held on screen (its room ended, or its phone round dropped). */
  const release = useCallback(() => {
    roomRef.current = null;
    deviceRef.current = null;
    report();
  }, [report]);
  releaseRef.current = release;

  const shown = asks.find((a) => a.id === shownAskId) ?? null;
  // The panel stays on the round it runs, whatever is shown meanwhile.
  const panelAsk = (busy && asks.find((a) => a.id === busy.askId)) || shown;
  // Signals from a panel no longer on screen are ignored.
  const panelIdRef = useRef<string | null>(null);
  panelIdRef.current = panelAsk?.id ?? null;

  const open = (id: string) => {
    if (busy && busy.askId !== id) {
      guard("switch", busy.askId, () => {
        release();
        onShow(id);
      });
    } else onShow(id);
  };

  /* ── Setting up a round ─────────────────────────────────────────────── */

  const create = (d: AskDraft): string | null => {
    const id = newAskId();
    let plan: ReturnType<typeof planAsk> | null = null;
    const w = updateFeedbackStudio((s) => {
      plan = planAsk(s, d, id, new Date().toISOString());
      return plan.ok ? plan.state : null;
    });
    const p = plan as ReturnType<typeof planAsk> | null;
    if (p && !p.ok) return p.reason;
    if (!w.ok) return w.reason === "too_large" ? FEEDBACK_TOO_BIG : "The round couldn't be set up.";
    log(FEEDBACK_STUDIO_ACTIONS.ASK_CREATED, { askId: id, about: d.about, role: d.role }, id);
    setCreating(false);
    open(id);
    focusSoon(() => rowRefs.current.get(id)?.querySelector("button"));
    return null;
  };

  /* ── Removing a round, with its saved rows ──────────────────────────── */

  const remove = (ask: FeedbackAsk) => {
    const go = () => {
      const index = asks.findIndex((a) => a.id === ask.id);
      const next = asks[index + 1] ?? asks[index - 1];
      // Every row of this round as stored, thin or imported ones included.
      const rawGone = (ws().assessmentRounds ?? []).filter(
        (r) => r.toolId === TOOL && r.pairId === ask.id
      );
      const label = `Deleted ${names.get(ask.id) ?? "the round"}`;
      undoable({
        label,
        id: ASK_TOAST_IDS.removed,
        apply: () => {
          updateFeedbackStudio((s) => ({ ...s, asks: s.asks.filter((a) => a.id !== ask.id) }));
          for (const r of rawGone) ws().removeAssessmentRound(r.id);
          log(FEEDBACK_STUDIO_ACTIONS.ASK_REMOVED, { askId: ask.id, rows: rawGone.length }, ask.id);
        },
        revert: () => {
          let full = false;
          updateFeedbackStudio((s) => {
            if (s.asks.some((a) => a.id === ask.id)) return null;
            // A round set up since then filled the list: never push another out.
            if (s.asks.length >= FEEDBACK_LIMITS.asks) {
              full = true;
              return null;
            }
            return { ...s, asks: [ask, ...s.asks] };
          });
          if (full) {
            // Its rows stay gone too, rather than saved with no round to read them.
            setProblem(`Couldn't bring back ${names.get(ask.id) ?? "the round"}. ${ASKS_FULL}`);
            return;
          }
          const have = new Set((ws().assessmentRounds ?? []).map((r) => r.id));
          for (const r of rawGone) if (!have.has(r.id)) ws().upsertAssessmentRound(r);
        },
      });
      if (shownAskId === ask.id) onShow(null);
      window.setTimeout(() => {
        const row = next ? rowRefs.current.get(next.id) : null;
        if (row) row.querySelector<HTMLElement>("button")?.focus();
        else listHeading.current?.focus();
      }, 0);
    };
    if (busy?.askId === ask.id) {
      guard("delete", ask.id, () => {
        release();
        go();
      });
    } else go();
  };

  /* ── Saving what the panel collected ────────────────────────────────── */

  const day = () => today || todayLocalISO();

  /** Stamp the round asked (once), and note the way that asked it. */
  const markAsked = (askId: string, way: "room" | "device") => {
    updateFeedbackStudio((s) => {
      const a = s.asks.find((x) => x.id === askId);
      if (!a || a.askedAt) return null;
      const now = new Date().toISOString();
      return {
        ...s,
        asks: s.asks.map((x) => (x.id === askId ? { ...x, askedAt: now, updatedAt: now } : x)),
      };
    });
    setAskedBy((cur) => (cur?.askId === askId ? cur : { askId, way }));
  };

  /**
   * Results showed in the run panel. Only a live room's or a phone round's
   * reveal marks the round asked: count entry's "Show totals" shows what
   * the host typed and marks it only once saved, so its Save round stays.
   */
  const resultsShown = (askId: string, way: "room" | "device") => {
    const holder = way === "room" ? roomRef.current : deviceRef.current;
    if (holder?.askId === askId) markAsked(askId, way);
  };

  const saveDraft = (
    draft: AssessmentRoundDraft,
    meta: AssessmentSaveMeta
  ): (() => void) | false => {
    const ask = feedbackStudioState().asks.find((a) => a.id === meta.subjectKey);
    if (!ask) {
      setProblem("That round was removed, so these totals weren't saved.");
      return false;
    }
    const part = draft.audience === "self" ? ("own" as const) : ("others" as const);
    const mine = rowsOf(ask);
    if (part === "others" && mine.others) {
      setProblem(FEEDBACK_SETUP_LINES.askedOn.replace("{date}", dayLabel(mine.others.date)));
      return false;
    }
    const now = new Date().toISOString();
    const row: AssessmentRound = {
      id: newAssessmentRoundId(),
      toolId: TOOL,
      instrumentId: draft.instrumentId,
      version: draft.version,
      name: roundNameFor(ask, part),
      date: day(),
      audience: draft.audience,
      pairId: ask.id,
      source: draft.source,
      responses: draft.responses,
      minN: draft.minN,
      counts: draft.counts,
      createdAt: now,
      updatedAt: now,
    };
    if (jsonBytes(row) > ENTITY_ROW_MAX_BYTES) {
      setProblem("This round is too big to save. Nothing was saved.");
      return false;
    }
    setProblem(null);
    const replaced = part === "own" ? mine.own : null;
    const rawReplaced = replaced
      ? (ws().assessmentRounds ?? []).find((r) => r.id === replaced.id)
      : undefined;
    if (rawReplaced) ws().removeAssessmentRound(rawReplaced.id);
    ws().upsertAssessmentRound(row);
    // Saved totals mark the round asked, if nothing did yet (counts typed
    // in are marked only now); the save's Undo takes back only a mark this
    // save made (re-entering the same slips shows nothing new). A room or a
    // passed phone was marked when its results showed, and stays marked.
    const stamped = part === "others" && !ask.askedAt;
    if (part === "others") markAsked(ask.id, draft.source === "device" ? "device" : "room");
    const withheld =
      part === "others"
        ? (instruments.get(draft.instrumentId)?.items.filter((i) => !draft.counts[i.id]).length ??
          0)
        : 0;
    log(
      FEEDBACK_STUDIO_ACTIONS.ROUND_SAVED,
      { askId: ask.id, part, source: draft.source, responses: draft.responses, withheld },
      ask.id
    );
    return () => {
      ws().removeAssessmentRound(row.id);
      if (rawReplaced) ws().upsertAssessmentRound(rawReplaced);
      if (stamped) {
        updateFeedbackStudio((s) => ({
          ...s,
          asks: s.asks.map((x) => {
            if (x.id !== ask.id) return x;
            const { askedAt: _gone, ...rest } = x;
            void _gone;
            return { ...rest, updatedAt: new Date().toISOString() };
          }),
        }));
        setAskedBy((cur) => (cur?.askId === ask.id ? null : cur));
      }
    };
  };

  /* ── Reading: the summary, the plan, telling the group ──────────────── */

  const writeSummary = (
    ask: FeedbackAsk,
    round: AssessmentRound,
    next: AssessmentSummary | null,
    kept: number
  ): (() => void) | false => {
    const raw = (ws().assessmentRounds ?? []).find((r) => r.id === round.id);
    if (!raw) return false;
    const { summary: _old, ...rest } = raw;
    void _old;
    const updated: AssessmentRound = next
      ? { ...rest, summary: next, updatedAt: new Date().toISOString() }
      : { ...rest, updatedAt: new Date().toISOString() };
    if (jsonBytes(updated) > ENTITY_ROW_MAX_BYTES) {
      setProblem("This round is too big to save. Shorten or remove some lines. Nothing was saved.");
      return false;
    }
    ws().upsertAssessmentRound(updated);
    if (next && kept > 0) {
      log(
        FEEDBACK_STUDIO_ACTIONS.SUMMARY_KEPT,
        { askId: ask.id, source: next.source, items: kept },
        ask.id
      );
    }
    // Only the summary goes back, in the round as it is by then: one deleted
    // since stays deleted, with its answers.
    return () => {
      const cur = (ws().assessmentRounds ?? []).find((r) => r.id === round.id);
      if (!cur) return;
      const { summary: _kept, ...now } = cur;
      void _kept;
      ws().upsertAssessmentRound(raw.summary ? { ...now, summary: raw.summary } : now);
    };
  };

  const writePlan = (ask: FeedbackAsk, text: string) => {
    updateFeedbackStudio((s) => ({
      ...s,
      asks: s.asks.map((a) =>
        a.id === ask.id
          ? { ...a, plan: text.trim() || undefined, updatedAt: new Date().toISOString() }
          : a
      ),
    }));
  };

  const shared = (ask: FeedbackAsk) => {
    const now = new Date().toISOString();
    const w = updateFeedbackStudio((s) => ({
      ...s,
      asks: s.asks.map((a) => (a.id === ask.id ? { ...a, sharedAt: now, updatedAt: now } : a)),
    }));
    if (!w.ok) return;
    log(FEEDBACK_STUDIO_ACTIONS.ROUND_SHARED, { askId: ask.id }, ask.id);
    if (!isExampleId(ask.id)) cheer(TOOL, "done");
    setStatus("Noted that you told the group.");
  };

  // A round shown by a link or Amr that has gone: show the list.
  useEffect(() => {
    if (shownAskId && !asks.some((a) => a.id === shownAskId) && !busy) onShow(null);
  }, [shownAskId, asks, busy, onShow]);

  const markdown = useMemo(
    () => feedbackRoundsMarkdown(asks, rowsOf, instruments),
    [asks, rowsOf, instruments]
  );

  const formOpen = creating || asks.length === 0;

  return (
    <div className="space-y-4">
      <Panel
        id={`${uid}-rounds`}
        title="Rounds"
        headingRef={listHeading}
        actions={
          <>
            {!formOpen && (
              <Button
                ref={newButton}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setCreating(true);
                  focusSoon(() => formBox.current?.querySelector("button"));
                }}
              >
                <Plus aria-hidden="true" />
                New round
              </Button>
            )}
            {asks.length > 0 && (
              <ExportButton
                filename="feedback-studio-rounds"
                markdown={markdown}
                clipboardText={markdown}
                context="the rounds"
              />
            )}
          </>
        }
      >
        {formOpen && (
          <div ref={formBox} className="rounded-md border border-border bg-surface-deep p-3">
            <AskForm
              asks={asks}
              roster={roster}
              today={today}
              instruments={instruments}
              onCreate={create}
              onCancel={
                asks.length > 0
                  ? () => {
                      setCreating(false);
                      focusSoon(() => newButton.current);
                    }
                  : undefined
              }
            />
          </div>
        )}
        {asks.length === 0 ? (
          <EmptyState
            picture={AMR_RFC}
            icon={Users}
            action={<LoadExampleButton onLoad={onLoadExample} />}
          >
            No rounds yet. Set one up above, or load an example.
          </EmptyState>
        ) : (
          <ul className="space-y-2">
            {asks.map((a) => {
              const { others } = rowsOf(a);
              const name = names.get(a.id) ?? "the round";
              const isShown = panelAsk?.id === a.id;
              return (
                <li
                  key={a.id}
                  ref={(el) => {
                    if (el) rowRefs.current.set(a.id, el);
                    else rowRefs.current.delete(a.id);
                  }}
                  className="ink-box flex min-w-0 flex-wrap items-center gap-3 p-3"
                >
                  <InkArt drawing={ABOUT_ART[a.about]} still rich className="h-11 w-11 shrink-0" />
                  <div className="min-w-0 flex-1 basis-48 space-y-1">
                    <p className="break-words text-sm font-medium text-text">{a.subject}</p>
                    <div className="flex min-w-0 flex-wrap gap-1.5">
                      <Chip>{FEEDBACK_ROLE_LABELS[a.role]}</Chip>
                      <Chip>{ASK_STATUS_LABELS[askStatus(a, Boolean(others))]}</Chip>
                      <Chip>
                        {others ? `${others.responses} answers` : `${a.invited} people asked`}
                      </Chip>
                    </div>
                    <AnswersMark answers={others?.responses ?? 0} asked={a.invited} />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant={isShown ? "default" : "outline"}
                      aria-label={`Open ${name}`}
                      aria-current={isShown ? "true" : undefined}
                      onClick={() => open(a.id)}
                    >
                      Open
                    </Button>
                    <IconButton
                      label={`Delete ${name}`}
                      icon={<Trash2 aria-hidden="true" />}
                      variant="ghost"
                      size="icon"
                      onClick={() => remove(a)}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <p className="text-xs text-sub">{FEEDBACK_ROUNDS_LINE}</p>
      </Panel>

      <p role="status" className={status ? "text-sm text-text" : "sr-only"}>
        {status ?? ""}
      </p>
      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}

      {panelAsk && (
        <AskView
          key={panelAsk.id}
          ask={panelAsk}
          instrument={instruments.get(panelAsk.instrumentId) ?? null}
          loading={loaded.status === "loading"}
          failed={loaded.status === "failed" ? loaded.retry : null}
          rows={rowsOf(panelAsk)}
          rounds={rounds}
          held={busy?.askId === panelAsk.id}
          askedBy={askedBy?.askId === panelAsk.id ? askedBy.way : null}
          endRoomRef={endRoomRef}
          crypto={crypto}
          onSave={saveDraft}
          onResultsShown={(way) => resultsShown(panelAsk.id, way)}
          onLive={(askId, live) => {
            if (panelIdRef.current !== askId) return;
            roomRef.current = live ? { askId, kind: "room", unsaved: live.unsaved } : null;
            // Revealed results in the room ask the round, even when count
            // entry's totals were shown first on this panel.
            if (live?.unsaved) markAsked(askId, "room");
            report();
          }}
          onDevice={(askId, device) => {
            if (panelIdRef.current !== askId) return;
            deviceRef.current = device ? { askId, kind: "device", unsaved: device.unsaved } : null;
            report();
          }}
          onSummary={(round, next, kept) => writeSummary(panelAsk, round, next, kept)}
          onPlan={(text) => writePlan(panelAsk, text)}
          onShared={() => shared(panelAsk)}
        />
      )}
    </div>
  );
}

interface AskViewProps {
  ask: FeedbackAsk;
  instrument: AssessmentInstrument | null;
  loading: boolean;
  failed: (() => void) | null;
  rows: AskRows;
  rounds: readonly unknown[];
  /**
   * A room is open, or a phone round holds answers, on this round: its ways
   * stay as they were when it started, so marking it asked (when results
   * first show) never takes the room or the phone away before Save.
   */
  held: boolean;
  /**
   * The way that asked this round while it is held: once asked, only that
   * way stays (with the own view), so the other way can't reveal it again.
   */
  askedBy: "room" | "device" | null;
  endRoomRef: EndLiveRoomRef;
  crypto?: VoteCrypto | null;
  onSave: (draft: AssessmentRoundDraft, meta: AssessmentSaveMeta) => (() => void) | false;
  onResultsShown: (way: "room" | "device") => void;
  onLive: (askId: string, live: { minN: number; unsaved: boolean } | null) => void;
  onDevice: (askId: string, device: { unsaved: boolean } | null) => void;
  onSummary: (
    round: AssessmentRound,
    next: AssessmentSummary | null,
    kept: number
  ) => (() => void) | false;
  onPlan: (text: string) => void;
  onShared: () => void;
}

/** The round shown: its title, how to run it (until it was asked), and its results. */
function AskView({
  ask,
  instrument,
  loading,
  failed,
  rows,
  rounds,
  held,
  askedBy,
  endRoomRef,
  crypto,
  onSave,
  onResultsShown,
  onLive,
  onDevice,
  onSummary,
  onPlan,
  onShared,
}: AskViewProps) {
  const uid = useId();
  const example = isExampleId(ask.id);
  // Held: the ways it started with, until it is asked; then the way that
  // asked it (its panel slot stays, so it stays mounted) and the own view.
  const ways: ("room" | "device" | "self")[] = held
    ? ask.askedAt && askedBy
      ? [askedBy, "self"]
      : ["room", "device", "self"]
    : waysFor(ask, Boolean(rows.own));
  const me = ask.about === "me";
  const title = roundTitle(ask);
  const selfLabel = me ? "Your own view" : `${ask.subject}'s own view`;

  return (
    <Panel id={`${uid}-ask`} title={`Feedback for ${ask.subject}`}>
      <p className="text-sm text-sub">
        {FEEDBACK_ROLE_LABELS[ask.role]} · {me ? "Upward feedback" : "A 360 they asked for"} ·{" "}
        {ask.invited} people asked
      </p>

      {!instrument ? (
        failed ? (
          <div className="flex flex-wrap items-center gap-2 text-sm text-sub">
            <p>The statements couldn&apos;t be loaded.</p>
            <Button type="button" size="sm" variant="outline" onClick={failed}>
              Try again
            </Button>
          </div>
        ) : (
          <p className="text-sm text-sub">{loading ? "Loading the statements…" : ""}</p>
        )
      ) : (
        <>
          {example ? (
            !rows.others && (
              <p className="text-sm text-sub">
                Example rounds can&apos;t be run. Set up a round of your own to ask.
              </p>
            )
          ) : ways.length > 0 ? (
            <div className="min-w-0 space-y-3">
              {ways.length === 1 && <p className="text-sm font-semibold text-text">{selfLabel}</p>}
              {ask.askedAt && !held && (
                <p className="text-sm text-text">
                  {FEEDBACK_SETUP_LINES.askedOn.replace("{date}", dayLabel(localDay(ask.askedAt)))}
                </p>
              )}
              {ways.includes("room") && (
                <div className="space-y-1 text-sm">
                  <p className="font-medium text-text">Phones show: {title}</p>
                  <p className="text-xs text-sub">{FEEDBACK_TITLE_LINE}</p>
                </div>
              )}
              {ways.includes("room") && (
                <ul className="ink-points space-y-1 text-sm text-sub">
                  {me && <li>{FEEDBACK_HOSTING_LINE}</li>}
                  <li>Tell people to skip any statement they can&apos;t judge.</li>
                  {me && <li>{FEEDBACK_ANSWER_TOO_LINE}</li>}
                  <li>{FEEDBACK_PAPER_LINE}</li>
                </ul>
              )}
              <AssessmentRunPanel
                tool="feedback-studio"
                toolName="Feedback Studio"
                instrument={instrument}
                audience={audienceFor(ask, "others")}
                title={title}
                subjectKey={ask.id}
                ways={ways}
                onSave={onSave}
                onLiveChange={(live) => onLive(ask.id, live)}
                onDeviceChange={(device) => onDevice(ask.id, device)}
                onResultsShown={onResultsShown}
                endRoomRef={endRoomRef}
                crypto={crypto}
                selfLabel={ways.length > 1 ? selfLabel : undefined}
                // A second own view replaces the first: one Undo takes back both.
                selfChainUndo
              />
              {ways.includes("self") && (
                <p className="text-xs text-sub">{FEEDBACK_SETUP_LINES.ownView}</p>
              )}
            </div>
          ) : (
            ask.askedAt && (
              <p className="text-sm text-text">
                {FEEDBACK_SETUP_LINES.askedOn.replace("{date}", dayLabel(localDay(ask.askedAt)))}
              </p>
            )
          )}

          {rows.others ? (
            <AskRead
              ask={ask}
              instrument={instrument}
              others={rows.others}
              own={rows.own}
              rounds={rounds}
              onSummary={onSummary}
              onPlan={onPlan}
              onShared={onShared}
            />
          ) : (
            ask.askedAt && (
              <p className="text-sm text-sub">No group totals are saved for this round.</p>
            )
          )}
        </>
      )}
    </Panel>
  );
}
