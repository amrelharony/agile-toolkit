"use client";

/**
 * Training Planner: plan a session people learn by doing, in modules of
 * four timed parts (the 4Cs: Connections, Concepts, Concrete practice and
 * Conclusions). Start a plan (blank, from a Team Skills Matrix gap or a
 * community of practice topic), outline its modules with Amr or without
 * AI, fill each part from the idea list or Amr's draft, read What to check,
 * run a module on the step timer, ask the room for a ROTI, log the session
 * and send its open questions to a community.
 *
 * Plans live in the workspace (trainingPlans), so Amr, the community route
 * and the next steps read the same records; `?plan=`, `?topic=` and
 * `?skill=` carry ids only. Store writes stamp nothing: the page stamps
 * `updatedAt` (and `createdAt` on a new plan). Every delete, accept and
 * Clear example has Undo. Example plans carry example ids: never sent,
 * counted or logged.
 *
 * The ROTI round borrows Quick Vote's room through one page-level panel. It
 * keeps the plan it was opened on while it's live or holds a result not
 * saved, and anything that would take it away (another plan, New plan,
 * Load or Clear example, deleting the plan) asks first, then ends the room
 * with the signed end so phones hear "The host ended the room". Once the
 * room has ended (End room, idle, its limit), the question says so and
 * asks only about the results not saved.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { GraduationCap, Plus, X } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import type { LiveVoteRoom } from "@/components/collab/vote-room/vote-round-panel";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { OnSearchParams, dropSearchParam } from "@/components/shared/on-search-params";
import { part } from "@/components/shared/page-part";
import { SectionCard } from "@/components/shared/section-card";
import { WorkspaceLoading } from "@/components/shared/workspace-loading";
import { focusAfterClearingExample } from "@/components/tool-frame/after-clear-example";
import {
  ExampleNotice,
  LoadExampleButton,
  hasExampleItems,
  isExampleId,
} from "@/components/tool-frame/example-data";
import { StepTimerPanel } from "@/app/(tools)/liberating-structures/components/step-timer-panel";
import { Button } from "@/components/ui/button";
import { useClientToday } from "@/hooks/use-client-today";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { generateTrainingPlannerPrompts } from "@/lib/ai-prompts/training-planner";
import { cheer } from "@/lib/celebrate/cheer";
import { findTopic, readCommunities, realCommunities } from "@/lib/community/read";
import { getToolById } from "@/lib/constants/tools";
import { TRAINING_PLANNER_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { AMR_BOOKS } from "@/lib/mascot/pictures/books";
import type { VoteRoundResult } from "@/lib/realtime/vote-room/aggregate";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  TOOL_LIST_MAX,
  type HandoffRef,
  type TrainingModule,
  type TrainingPlan,
} from "@/lib/stores/workspace-types";
import { useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { useDockTimer } from "@/lib/timer/dock-timer";
import { currentStep } from "@/lib/timer/step-timer";
import {
  EMPTY_PLAN_DRAFT,
  TRAINING_PLANNER_PATH,
  TRAINING_PLAN_GONE,
  TRAINING_PLAN_TOO_BIG,
  TRAINING_TITLE_MAX,
  countOf,
  fitsRow,
  newPlanFrom,
  newTrainingItemId,
  newTrainingPlanId,
  normalizeTrainingPlan,
  planFromRoundId,
  readPlans,
  rotiCountsFrom,
  skillObjective,
  slugOf,
  type TrainingPlanDraft,
  type TrainingPlanValues,
} from "@/lib/training/model";
import { cutText } from "@/lib/utils/cut-text";
import { todayLocalISO } from "@/lib/utils/formatters";
import { undoable } from "@/lib/utils/undoable";
import { cn } from "@/lib/utils";
import { trainingToMarkdown } from "./markdown";
import { PlanForm } from "./plan-form";
import type { PlanHandle, PlanWrite } from "./plan-handle";
import { PlanLineSmall } from "./plan-strip";
import { PlanView, ROTI_PANEL_ID } from "./plan-view";
import { advanceModuleRun, runIsLive, startModuleRun, stopModuleRun, useTrainingRun } from "./run";
import { SkillChips, type SkillChip } from "./skill-chips";
import { cantLoad } from "@/lib/utils/cant-load";
import { ListBeside } from "@/components/shared/list-beside";

const TOOL_ID = "training-planner";
const NONE: readonly never[] = [];
/** The tool a plan made from a community topic names as where it came from. */
const COMMUNITY_TOOL = "community-of-practice";
/** A plan that has gone (TRAINING_PLAN_GONE is for a save it refused). */
const PLAN_GONE = "That plan isn't here any more.";
/** Why the ROTI panel offers no new round for a plan that has gone. */
const ROTI_PLAN_GONE = "A round can't start for a plan that's gone.";

/** The ROTI panel, and the vote kit with it, load on "Ask the room for a ROTI". */
const RotiRound = dynamic(
  part(() => import("./roti-round").then((m) => m.RotiRound)),
  {
    ssr: false,
    loading: () => <p className="text-sm text-sub">Preparing the ROTI…</p>,
  }
);

const ws = () => useWorkspaceStore.getState();
const fresh = (id: string) =>
  normalizeTrainingPlan((ws().trainingPlans ?? []).find((p) => p.id === id));
const nowIso = () => new Date().toISOString();
const short = (s: string, max = 40) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};

/** What the start form opens with, and where the plan comes from. */
interface StartWith {
  draft: TrainingPlanDraft;
  from: "blank" | "topic" | "skill";
  skillId?: string;
  sourceRef?: HandoffRef;
  /** Re-mounts the form for a new start. */
  key: number;
}

/** What would end the room, waiting on the host's answer. */
type RoomEnder = "switch" | "delete" | "new" | "example" | "clear" | "close";
const ENDER_TEXT: Record<RoomEnder, string> = {
  switch: "Showing another plan",
  delete: "Deleting the plan",
  new: "Starting a new plan",
  example: "Loading the example",
  clear: "Clearing the example",
  close: "Closing the ROTI",
};
const ENDER_CONFIRM: Record<RoomEnder, string> = {
  switch: "End it and switch",
  delete: "End it and delete",
  new: "End it and start",
  example: "End it and load",
  clear: "End it and clear",
  close: "End it and close",
};
/** The same, once the room has ended and only its ended panel is left. */
const ENDED_CONFIRM: Record<RoomEnder, string> = {
  switch: "Switch anyway",
  delete: "Delete anyway",
  new: "Start anyway",
  example: "Load anyway",
  clear: "Clear anyway",
  close: "Close anyway",
};

export function TrainingPlannerClient() {
  const hydrated = useWorkspaceHydrated();
  const stored = useWorkspaceStore((s) => s.trainingPlans) ?? NONE;
  const plans = useMemo(() => readPlans(stored), [stored]);
  const storedCommunities = useWorkspaceStore((s) => s.practiceCommunities) ?? NONE;
  const communities = useMemo(
    () =>
      realCommunities(readCommunities(storedCommunities)).map((c) => ({ id: c.id, name: c.name })),
    [storedCommunities]
  );
  const { log } = useHistoryLogger(TOOL_ID);
  const announce = useAnnounce();
  const today = useClientToday();
  const { refFor, returnTo } = useReturnFocus();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState<StartWith | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [pendingQuery, setPendingQuery] = useState<URLSearchParams | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const startRef = useRef<HTMLDivElement>(null);
  const newPlanRef = useRef<HTMLButtonElement>(null);
  const focus = useRef<"shown" | "start" | "new" | null>(null);
  const startKey = useRef(0);

  /* ── The ROTI panel and its room ───────────────────────────── */
  /** The plan the ROTI panel is open on; null when it's closed. */
  const [rotiFor, setRotiFor] = useState<string | null>(null);
  /** The room it hosts, while it's live or holds a result not saved yet. */
  const [liveRoom, setLiveRoom] = useState<({ planId: string } & LiveVoteRoom) | null>(null);
  const liveRef = useRef(liveRoom);
  liveRef.current = liveRoom;
  /** That room has ended (End room, idle, its limit); its ended panel shows until Close. */
  const [roomEnded, setRoomEnded] = useState(false);
  const endRoomRef = useRef<(() => Promise<void>) | null>(null);
  const [rotiNote, setRotiNote] = useState("");
  const rotiPanelRef = useRef<HTMLDivElement>(null);
  const rotiHeadingRef = useRef<HTMLSpanElement>(null);
  /** Set when the panel opens from its button: it renders far below, so focus goes to it. */
  const rotiFocus = useRef(false);
  const focusRoti = useCallback(() => {
    // jsdom has no scrollIntoView.
    rotiPanelRef.current?.scrollIntoView?.({ block: "start" });
    rotiHeadingRef.current?.focus({ preventScroll: true });
  }, []);
  const [openSession, setOpenSession] = useState<{ planId: string; deliveryId: string } | null>(
    null
  );
  const [pending, setPending] = useState<{ go: () => void; ends: RoomEnder } | null>(null);
  /** Run `go`, or, when it would take the room away while it's open, ask first. */
  const guard = useCallback((endsRoom: boolean, ends: RoomEnder, go: () => void) => {
    if (endsRoom && liveRef.current) setPending({ go, ends });
    else go();
  }, []);

  const selected = plans.find((p) => p.id === selectedId) ?? plans[0] ?? null;
  // Pin what shows: with nothing picked the first plan shows, and it stays
  // the one shown whatever another tab or Amr changes.
  if (hydrated && selected && selected.id !== selectedId) setSelectedId(selected.id);
  const rotiPlanId = liveRoom?.planId ?? rotiFor;
  const rotiPlan = rotiPlanId ? (plans.find((p) => p.id === rotiPlanId) ?? null) : null;
  useEffect(() => {
    if (!rotiFocus.current || !rotiPlanId) return;
    rotiFocus.current = false;
    focusRoti();
  }, [rotiPlanId, focusRoti]);
  const leaves = (id: string | null) => Boolean(liveRef.current && liveRef.current.planId !== id);

  const show = (id: string) =>
    guard(leaves(id), "switch", () => {
      setSelectedId(id);
      setCreating(null);
      setStatus(null);
      if (rotiFor !== id) setRotiFor(null);
      focus.current = "shown";
    });

  useEffect(() => {
    const want = focus.current;
    if (!want) return;
    focus.current = null;
    const target =
      want === "new"
        ? newPlanRef.current
        : want === "start"
          ? startRef.current?.querySelector<HTMLElement>("input, button")
          : (headingRef.current ?? startRef.current?.querySelector<HTMLElement>("input, button"));
    target?.focus();
  });

  /** Log a change unless it's to the example. */
  const logFor = useCallback(
    (planId: string) => (action: string, payload?: Record<string, unknown>) => {
      if (!isExampleId(planId)) log(action, payload);
    },
    [log]
  );

  const handleFor = useCallback(
    (p: TrainingPlan): PlanHandle => ({
      plan: p,
      example: isExampleId(p.id),
      read: () => fresh(p.id),
      write: (fn): PlanWrite => {
        const cur = fresh(p.id);
        if (!cur) return { ok: false, message: "This plan isn't here any more." };
        const next = fn(cur, nowIso());
        if (!next || next === cur) return { ok: false, message: null };
        if (!fitsRow(next)) return { ok: false, message: TRAINING_PLAN_TOO_BIG };
        ws().upsertTrainingPlan(next);
        return { ok: true, plan: next };
      },
      log: logFor(p.id),
      announce,
    }),
    [logFor, announce]
  );

  /* ── Starting a plan ───────────────────────────────────────── */
  const openStart = (start: Omit<StartWith, "key">) =>
    guard(Boolean(liveRef.current), "new", () => {
      startKey.current += 1;
      setCreating({ ...start, key: startKey.current });
      setStatus(null);
      focus.current = "start";
    });

  /** Start a plan from the start form (blank when nothing opened it with more). */
  const create = (values: TrainingPlanValues) => {
    const start: Omit<StartWith, "key" | "draft"> = creating ?? { from: "blank" };
    const plan = newPlanFrom(values, {
      id: newTrainingPlanId(),
      now: nowIso(),
      ...(start.skillId ? { skillId: start.skillId } : {}),
      ...(start.sourceRef ? { sourceRef: start.sourceRef } : {}),
    });
    if (!fitsRow(plan)) {
      setStatus(TRAINING_PLAN_TOO_BIG);
      return;
    }
    ws().upsertTrainingPlan(plan);
    log(TRAINING_PLANNER_ACTIONS.PLAN_CREATED, {
      planId: plan.id,
      objectives: plan.objectives.length,
      from: start.from,
    });
    setCreating(null);
    setSelectedId(plan.id);
    setRotiFor(null);
    focus.current = "shown";
    announce(`Started “${short(plan.title)}”.`);
  };

  const pickSkill = (chip: SkillChip) =>
    openStart({
      from: "skill",
      skillId: chip.skillId,
      draft: {
        ...EMPTY_PLAN_DRAFT,
        title: cutText(chip.name, TRAINING_TITLE_MAX),
        objectives: [{ id: newTrainingItemId(), text: skillObjective(chip.name) }],
      },
    });

  /* ── Query links: ?plan= opens one, ?topic= and ?skill= start one ── */
  const onQuery = useCallback((params: URLSearchParams) => {
    if (params.has("plan") || params.has("topic") || params.has("skill")) setPendingQuery(params);
  }, []);
  useEffect(() => {
    if (!hydrated || !pendingQuery) return;
    const params = pendingQuery;
    setPendingQuery(null);
    const planId = params.get("plan");
    const topicId = params.get("topic");
    const skillId = params.get("skill");
    if (planId) {
      dropSearchParam("plan");
      if (plans.some((p) => p.id === planId)) show(planId);
      else setStatus(PLAN_GONE);
      return;
    }
    if (topicId) {
      dropSearchParam("topic");
      const found = findTopic(readCommunities(ws().practiceCommunities ?? []), topicId);
      if (!found) {
        setStatus("That community topic isn't here any more.");
        return;
      }
      if (isExampleId(found.community.id) || isExampleId(found.topic.id)) {
        setStatus("Example topics can't start a plan. Clear the example and use your own.");
        return;
      }
      openStart({
        from: "topic",
        sourceRef: { tool: COMMUNITY_TOOL, id: found.topic.id },
        draft: {
          ...EMPTY_PLAN_DRAFT,
          title: cutText(found.topic.title, TRAINING_TITLE_MAX),
          communityId: found.community.id,
        },
      });
      return;
    }
    if (skillId) {
      dropSearchParam("skill");
      void import("@/lib/skills/coverage").then((m) => {
        const doc = m.normalizeSkillsMatrix(
          (ws().skillsMatrices ?? []).find((d) => d?.id === m.SKILLS_MATRIX_ID)
        );
        const skill = doc.skills.find((s) => s.id === skillId);
        if (!skill || isExampleId(skill.id)) {
          setStatus("That skill isn't on your Team Skills Matrix.");
          return;
        }
        pickSkill({ skillId: skill.id, name: skill.name, text: skill.name });
      }, cantLoad("the skill from your Team Skills Matrix"));
    }
    // The handlers read the newest state when they run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, pendingQuery]);

  /* ── Delete, example ───────────────────────────────────────── */
  const remove = (p: TrainingPlan) => {
    const at = plans.findIndex((x) => x.id === p.id);
    const neighbour = plans[at + 1] ?? plans[at - 1];
    const saved = (ws().trainingPlans ?? []).find((x) => x.id === p.id) ?? p;
    undoable({
      id: `training-plan-${p.id}`,
      label: `Deleted “${short(p.title)}”`,
      apply: () => {
        ws().removeTrainingPlan(p.id);
        if (!isExampleId(p.id)) log(TRAINING_PLANNER_ACTIONS.PLAN_REMOVED, { planId: p.id });
      },
      revert: () => {
        if (!(ws().trainingPlans ?? []).some((x) => x.id === p.id)) ws().upsertTrainingPlan(saved);
        guard(leaves(p.id), "switch", () => setSelectedId(p.id));
      },
    });
    if (rotiFor === p.id) setRotiFor(null);
    setSelectedId(neighbour?.id ?? null);
    focus.current = neighbour ? "shown" : "start";
  };

  // The example loads on click, so no visit downloads it otherwise.
  const loadExample = () =>
    guard(Boolean(liveRef.current), "example", () => {
      void import("./example").then(({ buildExample }) => {
        const example = buildExample(new Date());
        for (const p of example) ws().upsertTrainingPlan(p);
        setSelectedId(example[0].id);
        setCreating(null);
        setRotiFor(null);
        focus.current = "shown";
      }, cantLoad("the example"));
    });

  const clearExample = () =>
    guard(isExampleId(liveRef.current?.planId), "clear", () => {
      let removed: TrainingPlan[] = [];
      undoable({
        id: "training-clear-example",
        label: "Cleared the example",
        apply: () => {
          removed = (ws().trainingPlans ?? []).filter((p) => isExampleId(p.id));
          for (const p of removed) ws().removeTrainingPlan(p.id);
        },
        revert: () => {
          const kept = ws().trainingPlans ?? [];
          for (const p of removed) if (!kept.some((x) => x.id === p.id)) ws().upsertTrainingPlan(p);
        },
      });
      if (isExampleId(rotiFor)) setRotiFor(null);
      focusAfterClearingExample();
    });

  /* ── The ROTI ──────────────────────────────────────────────── */
  const onLiveChange = useCallback(
    (room: LiveVoteRoom | null) => {
      setLiveRoom((was) => {
        if (!room) return null;
        // The plan is snapshotted when the room opens: whatever shows later, it keeps it.
        return { planId: was?.planId ?? rotiFor ?? "", minN: room.minN, unsaved: room.unsaved };
      });
    },
    [rotiFor]
  );

  /** Save round: a new session of the plan the round names, or nothing (and why). */
  const saveRoti = (result: VoteRoundResult): false | (() => void) => {
    const counts = rotiCountsFrom(result);
    if (!counts) {
      setRotiNote(
        `Fewer than ${result.minN} people answered, so the totals stay hidden and nothing was saved.`
      );
      return false;
    }
    const planId = planFromRoundId(result.questionnaireId);
    const cur = planId ? fresh(planId) : null;
    if (!cur) {
      setRotiNote(TRAINING_PLAN_GONE);
      return false;
    }
    if ((cur.deliveries ?? []).length >= TOOL_LIST_MAX.trainingDeliveries) {
      setRotiNote("This plan keeps 24 sessions at most, so nothing was saved. Delete one first.");
      return false;
    }
    if (counts.some((n) => n > 999)) {
      setRotiNote("That's more answers than a session keeps, so nothing was saved.");
      return false;
    }
    const now = nowIso();
    const delivery = {
      id: newTrainingItemId(),
      date: today || todayLocalISO(),
      roti: counts,
      source: result.source === "live" ? ("room" as const) : ("count" as const),
      createdAt: now,
    };
    const next = { ...cur, deliveries: [...(cur.deliveries ?? []), delivery], updatedAt: now };
    if (!fitsRow(next)) {
      setRotiNote(TRAINING_PLAN_TOO_BIG);
      return false;
    }
    ws().upsertTrainingPlan(next);
    setRotiNote("");
    if (!isExampleId(cur.id)) {
      log(TRAINING_PLANNER_ACTIONS.DELIVERY_LOGGED, {
        people: null,
        responses: counts.reduce((a, b) => a + b, 0),
        source: delivery.source,
      });
      cheer(TOOL_ID, "done");
    }
    setOpenSession({ planId: cur.id, deliveryId: delivery.id });
    return () => {
      const p = fresh(cur.id);
      if (!p) return;
      ws().upsertTrainingPlan({
        ...p,
        deliveries: (p.deliveries ?? []).filter((d) => d.id !== delivery.id),
        updatedAt: nowIso(),
      });
    };
  };

  /* ── The run ───────────────────────────────────────────────── */
  const run = useTrainingRun((s) => s.run);
  const runPlanId = useTrainingRun((s) => s.planId);
  const dock = useDockTimer((s) => s.timer);
  const ownTimer = dock?.href === TRAINING_PLANNER_PATH ? dock : null;
  const live = runIsLive(run, dock);
  const liveRun = live ? run : null;
  const [runReady, setRunReady] = useState(false);
  const [clockNotice, setClockNotice] = useState<string | null>(null);
  const otherTimer = dock !== null && dock.href !== TRAINING_PLANNER_PATH;
  useEffect(() => {
    if (!otherTimer) setClockNotice(null);
  }, [otherTimer]);
  useEffect(() => {
    const persist = useTrainingRun.persist;
    void Promise.resolve(persist.hasHydrated() ? undefined : persist.rehydrate())
      .catch(() => {
        /* storage blocked: no run to carry on */
      })
      .finally(() => setRunReady(true));
  }, []);
  // Stopped from the pill on another page: the run is over.
  useEffect(() => {
    if (runReady && run && !live) stopModuleRun();
  }, [runReady, run, live]);
  const [finished, setFinished] = useState<{ planId: string } | null>(null);

  const startRun = (planId: string, module: TrainingModule) => {
    const claim = startModuleRun(planId, module);
    if (!claim) return;
    if (!claim.ok) {
      const message = `The timer is in use by ${claim.holder.label}. Stop it there first.`;
      setClockNotice(message);
      announce(message);
      return;
    }
    setFinished(null);
    const step = currentStep(claim.run);
    announce(
      `Started “${short(module.title)}”. Step 1 of ${claim.run.steps.length}: ${step?.label}.`
    );
    returnTo("timer:controls");
  };
  const nextRunStep = () => {
    const claim = advanceModuleRun();
    if (!claim) return;
    if (!claim.ok) {
      const message = `The timer is in use by ${claim.holder.label}. Stop it there first.`;
      setClockNotice(message);
      announce(message);
      return;
    }
    const step = currentStep(claim.run);
    if (claim.run.finished || !step) {
      const { planId, moduleId } = useTrainingRun.getState();
      const minutes = Math.round(claim.run.steps.reduce((n, s) => n + s.seconds, 0) / 60);
      if (planId && !isExampleId(planId)) {
        log(TRAINING_PLANNER_ACTIONS.MODULE_RUN, {
          moduleId,
          parts: claim.run.steps.length,
          minutes,
        });
      }
      if (planId) setFinished({ planId });
      announce(`All ${countOf(claim.run.steps.length, "part")} done.`);
      returnTo("timer:close");
    } else {
      announce(`Step ${claim.run.index + 1} of ${claim.run.steps.length}: ${step.label}.`);
    }
  };
  const stopRun = () => {
    const wasLive = Boolean(run && !run.finished);
    stopModuleRun();
    if (wasLive) announce("Run stopped.");
  };

  /* ── Export, prompts ───────────────────────────────────────── */
  const markdown = trainingToMarkdown(selected, {
    today,
    toolName: (id) => getToolById(id)?.name,
    communityName: (id) => communities.find((c) => c.id === id)?.name,
  });
  const promptConfig = useMemo(
    () => ({ toolName: "Training Planner", prompts: generateTrainingPlannerPrompts(selected) }),
    [selected]
  );
  const runBlocked = liveRun && !liveRun.finished ? "A module is running. Stop it first." : null;
  const rotiOpenHere = selected !== null && rotiPlanId === selected.id;
  const finishedPlan = finished ? plans.find((p) => p.id === finished.planId) : undefined;

  // The question before the ROTI room goes: an ended room only loses results not saved.
  const ender = pending?.ends ?? "switch";
  const roundOn = `The ROTI round on “${short(
    (liveRoom && plans.find((p) => p.id === liveRoom.planId)?.title) || "this plan"
  )}”`;
  const ask = !roomEnded
    ? {
        title: "End the live round?",
        description: `${roundOn} is still open. ${ENDER_TEXT[ender]} ends it for everyone in it${
          liveRoom?.unsaved ? ", and its results aren't saved, so they'd be lost." : "."
        }`,
        confirm: ENDER_CONFIRM[ender],
        cancel: "Keep the round",
      }
    : liveRoom?.unsaved
      ? {
          title: "Lose the round's results?",
          description: `${roundOn} has ended, and its results aren't saved. ${ENDER_TEXT[ender]} loses them.`,
          confirm: ENDED_CONFIRM[ender],
          cancel: "Keep the results",
        }
      : {
          title: "The round has ended",
          description: `${roundOn} has ended, with nothing left to save. ${ENDER_TEXT[ender]} closes it.`,
          confirm: ENDED_CONFIRM[ender],
          cancel: "Keep the round",
        };

  const startCard = (
    <SectionCard title="Start a training plan" icon={Plus}>
      <div ref={startRef} className="space-y-4">
        {(!creating || creating.from === "blank") && <SkillChips onPick={pickSkill} />}
        <PlanForm
          key={creating?.key ?? 0}
          idPrefix="training-start"
          initial={creating?.draft ?? EMPTY_PLAN_DRAFT}
          communities={communities}
          submitLabel="Start the plan"
          onSave={create}
          onCancel={
            plans.length > 0
              ? () => {
                  setCreating(null);
                  // Back to New plan, which shows again once the form has gone.
                  focus.current = "new";
                }
              : undefined
          }
        />
      </div>
    </SectionCard>
  );
  return (
    <ToolPageWrapper
      toolId="training-planner"
      title="Training Planner"
      description="Plan training in the 4Cs: connect, learn the idea, practise it, wrap up, each part timed and run on a step timer."
      nextStep={{ preview: hasExampleItems(plans) }}
    >
      <OnSearchParams onChange={onQuery} />
      {!hydrated ? (
        <WorkspaceLoading>Loading training plans…</WorkspaceLoading>
      ) : (
        <div className="space-y-5">
          {hasExampleItems(plans) && <ExampleNotice onClear={clearExample} />}
          {status && (
            <p role="status" className="rounded-lg border border-border p-3 text-sm text-text">
              {status}
            </p>
          )}
          {/* Said once by announce() as it's set (again on each try), so no live region here. */}
          {clockNotice && (
            <p className="rounded-lg border border-border p-3 text-sm text-text">{clockNotice}</p>
          )}

          {liveRun && (
            <div className="space-y-2">
              <StepTimerPanel
                run={liveRun}
                timer={ownTimer}
                refFor={refFor}
                onPause={() => useDockTimer.getState().pause()}
                onResume={() => useDockTimer.getState().resume()}
                onNext={nextRunStep}
                onStop={stopRun}
              />
              {liveRun.finished && finishedPlan && runPlanId === finishedPlan.id && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const planId = finishedPlan.id;
                    stopModuleRun();
                    setFinished(null);
                    show(planId);
                    setOpenSession({ planId, deliveryId: "new" });
                  }}
                >
                  Log this session
                </Button>
              )}
            </div>
          )}

          {plans.length === 0 ? (
            <>
              <EmptyState
                picture={AMR_BOOKS}
                icon={GraduationCap}
                action={<LoadExampleButton onLoad={loadExample} className="mt-4" />}
              >
                No training plan yet. Start one below, or load an example.
              </EmptyState>
              {startCard}
            </>
          ) : (
            <ListBeside>
              <nav aria-label="Training plans" className="min-w-0 space-y-2">
                <ul className="space-y-1.5">
                  {plans.map((p) => {
                    const current = selected?.id === p.id;
                    return (
                      <li key={p.id}>
                        <button
                          type="button"
                          aria-current={current ? "true" : undefined}
                          onClick={() => show(p.id)}
                          className={cn(
                            "min-h-11 w-full rounded-lg border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                            current
                              ? "border-2 border-accent bg-accent/10"
                              : "border-border bg-card hover:border-accent/40"
                          )}
                        >
                          <span className="block break-words text-sm font-medium text-text">
                            {p.title}
                          </span>
                          <span className="block text-xs text-sub">
                            {countOf(p.modules.length, "module")}
                            {isExampleId(p.id) ? " · example" : ""}
                          </span>
                          <PlanLineSmall plan={p} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {creating === null && (
                  <Button
                    ref={newPlanRef}
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-full gap-1.5"
                    onClick={() => openStart({ from: "blank", draft: EMPTY_PLAN_DRAFT })}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    New plan
                  </Button>
                )}
              </nav>
              <div className="min-w-0 space-y-4">
                {creating !== null && startCard}
                {selected && (
                  <section aria-labelledby="training-plan-heading" className="min-w-0 space-y-3">
                    <h2
                      id="training-plan-heading"
                      ref={headingRef}
                      tabIndex={-1}
                      className="flex min-w-0 items-start gap-2 break-words rounded-sm font-display text-lg font-semibold text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <GraduationCap
                        className="mt-1 h-5 w-5 shrink-0 text-accent"
                        aria-hidden="true"
                      />
                      <span className="min-w-0">{selected.title}</span>
                    </h2>
                    <PlanView
                      key={selected.id}
                      handle={handleFor(selected)}
                      communities={communities}
                      today={today}
                      onRemove={() =>
                        guard(Boolean(liveRef.current), "delete", () => remove(selected))
                      }
                      onAskRoti={() => {
                        // A room is open: it stays as it is, so go to it.
                        if (liveRef.current) {
                          focusRoti();
                          return;
                        }
                        setRotiNote("");
                        const opening = rotiFor !== selected.id;
                        rotiFocus.current = opening;
                        setRotiFor(opening ? selected.id : null);
                      }}
                      rotiRef={refFor("roti")}
                      rotiOpen={rotiOpenHere}
                      onRun={(m) => startRun(selected.id, m)}
                      runBlocked={runBlocked}
                      openSessionId={
                        openSession?.planId === selected.id ? openSession.deliveryId : null
                      }
                      onSessionOpened={() => setOpenSession(null)}
                    />
                  </section>
                )}
              </div>
            </ListBeside>
          )}

          {rotiPlanId && (
            <div id={ROTI_PANEL_ID} ref={rotiPanelRef} className="scroll-mt-10">
              <SectionCard
                title={
                  <span
                    ref={rotiHeadingRef}
                    tabIndex={-1}
                    className="rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    ROTI for “{short(rotiPlan?.title ?? "a removed plan")}”
                  </span>
                }
                icon={GraduationCap}
                actions={
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="gap-1"
                    onClick={() =>
                      guard(Boolean(liveRef.current), "close", () => {
                        setRotiFor(null);
                        setRotiNote("");
                        returnTo("roti", { keepPlace: true });
                      })
                    }
                  >
                    <X aria-hidden="true" />
                    Close the ROTI
                  </Button>
                }
              >
                <div className="space-y-3">
                  {!rotiPlan && <p className="text-sm text-warning">{PLAN_GONE}</p>}
                  <RotiRound
                    planId={rotiPlanId}
                    blockedReason={!rotiPlan && !liveRoom ? ROTI_PLAN_GONE : null}
                    onSave={saveRoti}
                    onLiveChange={onLiveChange}
                    onRoomEndedChange={setRoomEnded}
                    endRoomRef={endRoomRef}
                  />
                  <p role="status" className={cn("text-sm", rotiNote ? "text-warning" : "sr-only")}>
                    {rotiNote}
                  </p>
                </div>
              </SectionCard>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
            <AiPromptGenerator config={promptConfig} />
            <ExportButton
              filename={`training-${slugOf(selected?.title ?? "")}`}
              markdown={markdown}
              clipboardText={markdown}
            />
          </div>
          <ConfirmDialog
            open={pending !== null}
            onOpenChange={(open) => {
              if (!open) setPending(null);
            }}
            title={ask.title}
            description={ask.description}
            picture={liveRoom?.unsaved ? undefined : null}
            confirmLabel={ask.confirm}
            cancelLabel={ask.cancel}
            onConfirm={() => {
              const go = pending?.go;
              setPending(null);
              if (!go) return;
              const end = endRoomRef.current;
              const finish = () => {
                setLiveRoom(null);
                setRotiFor(null);
                go();
              };
              if (!end) {
                finish();
                return;
              }
              // End the room first, so every phone hears "The host ended the
              // room" now; then go on (after 3 s whatever happens).
              let done = false;
              const once = () => {
                if (done) return;
                done = true;
                finish();
              };
              void end().then(once, once);
              window.setTimeout(once, 3000);
            }}
          />
        </div>
      )}
    </ToolPageWrapper>
  );
}
