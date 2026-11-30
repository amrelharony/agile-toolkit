/**
 * Coaching Studio's per-tab talk store: it lives in sessionStorage under
 * its own key (never localStorage, so never synced or backed up), reads
 * back only what makes sense within its caps, keeps one talk and one
 * practice, ends a talk whose session or a practice whose plan goes (Undo
 * brings the record back, not the talk), and empties itself when the
 * browser's data is cleared.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { CoachingSession, PracticePlan } from "@/lib/stores/workspace-types";
import {
  TALK_STORE_KEY,
  endPractice,
  endTalk,
  hydrateTalkStore,
  readTalkState,
  setPractice,
  setTalk,
  useTalkStore,
  type CoachTalk,
} from "@/lib/coaching/talk-store";
import { clearLocalWorkspaceData } from "@/lib/utils/clear-local-data";

const AT = "2026-11-20T09:00:00.000Z";
const session = (id: string, self = true): CoachingSession => ({
  id,
  model: "grow",
  title: "Talk",
  self,
  date: "2026-11-20",
  sections: {},
  status: "open",
  createdAt: AT,
  updatedAt: AT,
});
const plan = (id: string): PracticePlan => ({
  id,
  scene: "own",
  who: "a teammate",
  about: "x",
  want: "y",
  stance: "calm",
  push: "realistic",
  takeaways: [],
  practices: 0,
  createdAt: AT,
  updatedAt: AT,
});
const talk = (sessionId: string, over: Partial<CoachTalk> = {}): CoachTalk => ({
  sessionId,
  model: "grow",
  step: "goal",
  turns: [{ role: "coach", text: "What do you want?", step: "goal", source: "ai" }],
  guideOnly: null,
  finished: false,
  ...over,
});

beforeEach(() => {
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  useWorkspaceStore.setState({ coachingSessions: [session("s1")], practicePlans: [plan("p1")] });
  useTalkStore.setState({ talk: null, practice: null });
  sessionStorage.clear();
  localStorage.clear();
  hydrateTalkStore();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("where the talk lives", () => {
  it("in this tab's sessionStorage only, under its own key", () => {
    setTalk(talk("s1"));
    const saved = sessionStorage.getItem(TALK_STORE_KEY);
    expect(saved).toContain("What do you want?");
    expect(TALK_STORE_KEY.startsWith("agile-toolkit:")).toBe(true);
    for (let i = 0; i < localStorage.length; i++) {
      expect(localStorage.getItem(localStorage.key(i)!)).not.toContain("What do you want?");
    }
  });

  it("empties when the browser's data is cleared", () => {
    setTalk(talk("s1"));
    setPractice({ planId: "p1", turns: [], guideOnly: "chosen", ended: false, counted: false });
    clearLocalWorkspaceData({ broadcast: false });
    expect(useTalkStore.getState()).toMatchObject({ talk: null, practice: null });
    expect(sessionStorage.getItem(TALK_STORE_KEY) ?? "").not.toContain("What do you want?");
  });
});

describe("reading what the tab stored", () => {
  it("keeps a talk and a practice that read, within their caps", () => {
    const read = readTalkState({
      talk: {
        sessionId: "s1",
        model: "grow",
        step: "goal",
        guideOnly: "concern",
        finished: true,
        turns: [
          ...Array.from({ length: 20 }, (_, i) => ({ role: "me", text: `Line ${i}` })),
          { role: "robot", text: "no" },
          { role: "coach", text: "" },
          { role: "coach", text: "x".repeat(900), source: "ai" },
        ],
      },
      practice: {
        planId: "p1",
        guideOnly: "whatever",
        turns: [{ role: "them", text: "Hi.", mood: "calm", source: "elsewhere" }],
      },
    });
    expect(read.talk!.turns).toHaveLength(16);
    expect(read.talk!.turns[15].text).toHaveLength(600);
    expect(read.talk).toMatchObject({ guideOnly: "concern", finished: true });
    expect(read.practice).toMatchObject({ guideOnly: null, ended: false, counted: false });
    expect(read.practice!.turns).toEqual([{ role: "them", text: "Hi.", mood: "calm" }]);
    expect(readTalkState({ talk: { sessionId: "", model: "grow" } })).toEqual({
      talk: null,
      practice: null,
    });
    expect(readTalkState("nonsense")).toEqual({ talk: null, practice: null });
  });
});

describe("one talk at a time, ended with its record", () => {
  it("ends only the named session's talk, or any", () => {
    setTalk(talk("s1"));
    endTalk("s2");
    expect(useTalkStore.getState().talk).not.toBeNull();
    endTalk();
    expect(useTalkStore.getState().talk).toBeNull();
    setPractice({ planId: "p1", turns: [], guideOnly: null, ended: false, counted: false });
    endPractice("p2");
    expect(useTalkStore.getState().practice).not.toBeNull();
    endPractice("p1");
    expect(useTalkStore.getState().practice).toBeNull();
  });

  it("ends a talk when its session is deleted, and Undo doesn't bring it back", () => {
    setTalk(talk("s1"));
    useWorkspaceStore.setState({ coachingSessions: [] });
    expect(useTalkStore.getState().talk).toBeNull();
    useWorkspaceStore.setState({ coachingSessions: [session("s1")] });
    expect(useTalkStore.getState().talk).toBeNull();
  });

  it("ends a practice when its plan is deleted", () => {
    setPractice({ planId: "p1", turns: [], guideOnly: null, ended: false, counted: false });
    useWorkspaceStore.setState({ practicePlans: [] });
    expect(useTalkStore.getState().practice).toBeNull();
  });

  it("ends a talk whose session no longer reads as one about your own situation", () => {
    setTalk(talk("s1"));
    useWorkspaceStore.setState({ coachingSessions: [session("s1", false)] });
    expect(useTalkStore.getState().talk).toBeNull();
  });
});
