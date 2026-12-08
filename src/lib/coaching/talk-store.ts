/**
 * Coaching Studio's talk and practice as they happen: one Talk it through
 * and one practice at a time, in this browser tab only.
 *
 * - sessionStorage (`agile-toolkit:coaching-studio:talk`), as Facilitator
 *   Timers' session store: it survives a reload of the tab and ends with
 *   it. Never saved to the workspace, never synced, never in a backup
 *   (which reads localStorage only), for a visitor or the owner. Only the
 *   lines a person adds from Sum up or the debrief are kept, in the record.
 * - "Clear data on this browser" sweeps it by its prefix; the reset
 *   registered here empties it first, so a pending write can't put it back
 *   before the page reloads. Other tabs clear and reload themselves. A
 *   restored backup runs the same reset: it replaces the sessions and plans
 *   a talk or practice belongs to.
 * - A talk ends at once when its session is deleted or no longer reads,
 *   and a practice when its plan is (Undo brings the record back, not the
 *   talk).
 * - No action file imports it: Amr's verbs never see a talk.
 *
 * The browser half: zustand, loaded only with the talk and the practice.
 */

import { useSyncExternalStore } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { COACH_TALK_MAX } from "@/lib/ai/tasks/coaching-studio.lite";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { COACH_MODELS, type CoachModel } from "@/lib/stores/workspace-types";
import { resetOnLocalDataReplaced } from "@/lib/utils/clear-local-data";
import { cutText } from "@/lib/utils/cut-text";
import type { CoachTurn } from "./ai-input";
import { findSession } from "./model";
import { readPracticePlans } from "./rows";

export const TALK_STORE_KEY = "agile-toolkit:coaching-studio:talk";

/**
 * Why a talk answers from the guide only: the person chose it, a concern
 * came up (the AI is paused for the rest of that talk), or it is the
 * example's.
 */
export type GuideOnly = "chosen" | "concern" | "example";
const GUIDE_ONLY: readonly GuideOnly[] = ["chosen", "concern", "example"];

/** Talk it through on one session about your own situation. */
export interface CoachTalk {
  sessionId: string;
  model: CoachModel;
  /** The step the talk is on. */
  step: string;
  turns: CoachTurn[];
  guideOnly: GuideOnly | null;
  /** The last step has its answer: sum it up, or start again. */
  finished: boolean;
}

/** One turn of a practice, as the store keeps it. */
export interface StoredPracticeTurn {
  role: "me" | "them";
  text: string;
  mood?: string;
  source?: "ai" | "fallback";
}

/** A practice of one plan. */
export interface PracticeTalk {
  planId: string;
  turns: StoredPracticeTurn[];
  guideOnly: GuideOnly | null;
  /** They reached a clear next step or a clear stop. */
  ended: boolean;
  /** Its practice is counted (history and the plan's count), once. */
  counted: boolean;
}

export interface TalkState {
  talk: CoachTalk | null;
  practice: PracticeTalk | null;
}

const EMPTY: TalkState = { talk: null, practice: null };

/** The most turns a practice keeps: your 12 lines and their 12 replies. */
export const PRACTICE_TURNS_MAX = 24;
/** The longest turn a practice keeps. */
const PRACTICE_TURN_MAX = 500;

/* ── Reading what the tab stored ──────────────────────────────────── */

type Row = Record<string, unknown>;
const isRow = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);
const id = (v: unknown): string | null =>
  typeof v === "string" && v !== "" && v.length <= 64 ? v : null;
const guideOnly = (v: unknown): GuideOnly | null =>
  GUIDE_ONLY.includes(v as GuideOnly) ? (v as GuideOnly) : null;
const source = (v: unknown): { source?: "ai" | "fallback" } =>
  v === "ai" || v === "fallback" ? { source: v } : {};
const text = (v: unknown, max: number): string =>
  typeof v === "string" ? cutText(v.trim(), max) : "";

function readTalk(raw: unknown): CoachTalk | null {
  if (!isRow(raw)) return null;
  const sessionId = id(raw.sessionId);
  if (!sessionId || !(COACH_MODELS as readonly unknown[]).includes(raw.model)) return null;
  const turns: CoachTurn[] = (Array.isArray(raw.turns) ? raw.turns : [])
    .flatMap((t): CoachTurn[] => {
      if (!isRow(t) || (t.role !== "coach" && t.role !== "me")) return [];
      const said = text(t.text, COACH_TALK_MAX.turn);
      if (!said) return [];
      const step = typeof t.step === "string" && t.step.length <= COACH_TALK_MAX.step ? t.step : "";
      return [{ role: t.role, text: said, ...(step ? { step } : {}), ...source(t.source) }];
    })
    .slice(-COACH_TALK_MAX.turns);
  return {
    sessionId,
    model: raw.model as CoachModel,
    step: typeof raw.step === "string" ? raw.step.slice(0, COACH_TALK_MAX.step) : "",
    turns,
    guideOnly: guideOnly(raw.guideOnly),
    finished: raw.finished === true,
  };
}

function readPractice(raw: unknown): PracticeTalk | null {
  if (!isRow(raw)) return null;
  const planId = id(raw.planId);
  if (!planId) return null;
  const turns: StoredPracticeTurn[] = (Array.isArray(raw.turns) ? raw.turns : [])
    .flatMap((t): StoredPracticeTurn[] => {
      if (!isRow(t) || (t.role !== "me" && t.role !== "them")) return [];
      const said = text(t.text, PRACTICE_TURN_MAX);
      if (!said) return [];
      const mood = typeof t.mood === "string" && t.mood.length <= 16 ? { mood: t.mood } : {};
      return [{ role: t.role, text: said, ...mood, ...source(t.source) }];
    })
    .slice(-PRACTICE_TURNS_MAX);
  return {
    planId,
    turns,
    guideOnly: guideOnly(raw.guideOnly),
    ended: raw.ended === true,
    counted: raw.counted === true,
  };
}

/** What the tab stored, read: a talk and a practice that read, or nothing. */
export function readTalkState(raw: unknown): TalkState {
  if (!isRow(raw)) return EMPTY;
  return { talk: readTalk(raw.talk), practice: readPractice(raw.practice) };
}

/* ── The store ────────────────────────────────────────────────────── */

export const useTalkStore = create<TalkState>()(
  persist((): TalkState => EMPTY, {
    name: TALK_STORE_KEY,
    storage: createJSONStorage(() => sessionStorage),
    skipHydration: true,
    partialize: (s) => ({ talk: s.talk, practice: s.practice }),
    merge: (persisted, current) => ({ ...current, ...readTalkState(persisted) }),
  })
);

/** Put this talk in the tab, in place of any other. */
export function setTalk(talk: CoachTalk | null): void {
  useTalkStore.setState({ talk });
}

/** Put this practice in the tab, in place of any other. */
export function setPractice(practice: PracticeTalk | null): void {
  useTalkStore.setState({ practice });
}

/** End the talk, if it is this session's (any talk when no id is given). */
export function endTalk(sessionId?: string): void {
  const { talk } = useTalkStore.getState();
  if (talk && (sessionId === undefined || talk.sessionId === sessionId)) setTalk(null);
}

/** End the practice, if it is this plan's (any practice when no id is given). */
export function endPractice(planId?: string): void {
  const { practice } = useTalkStore.getState();
  if (practice && (planId === undefined || practice.planId === planId)) setPractice(null);
}

/* ── Ending a talk whose record is gone ───────────────────────────── */

/** End the talk or practice whose session or plan the workspace no longer holds (or can't read). */
function dropOrphans(): void {
  if (!useWorkspaceStore.persist?.hasHydrated?.()) return;
  const ws = useWorkspaceStore.getState();
  const { talk, practice } = useTalkStore.getState();
  if (talk && !findSession(ws.coachingSessions ?? [], talk.sessionId)?.self) setTalk(null);
  if (
    practice &&
    !readPracticePlans(ws.practicePlans ?? []).some((p) => p.id === practice.planId)
  ) {
    setPractice(null);
  }
}

let installed = false;

/**
 * Load the tab's talk and practice (once), and from then on end either
 * when its record goes. The talk and the Practise tab call it on mount.
 */
export function hydrateTalkStore(): void {
  if (!installed) {
    installed = true;
    resetOnLocalDataReplaced(() => {
      useTalkStore.setState(EMPTY);
    });
    useWorkspaceStore.subscribe((s, prev) => {
      if (s.coachingSessions !== prev.coachingSessions || s.practicePlans !== prev.practicePlans) {
        dropOrphans();
      }
    });
  }
  if (useTalkStore.persist.hasHydrated()) {
    dropOrphans();
    return;
  }
  void Promise.resolve(useTalkStore.persist.rehydrate()).then(dropOrphans);
}

const subscribeHydration = (listener: () => void) =>
  useTalkStore.persist.onFinishHydration(listener);

/** True once the tab's talk store has loaded (false while prerendering). */
export function useTalkHydrated(): boolean {
  return useSyncExternalStore(
    subscribeHydration,
    () => useTalkStore.persist.hasHydrated(),
    () => false
  );
}
