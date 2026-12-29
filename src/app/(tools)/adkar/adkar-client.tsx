"use client";

import { useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { CheckCircle2, Clock, Flag, Plus, RotateCcw, Sparkles, TrendingUp } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { ChartSketch } from "@/components/charts/chart-sketch";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import {
  useNextStepPreview,
  type NextStepPreviewProps,
} from "@/components/tool-frame/next-step-preview";
import { placeOnEmptiedPage } from "@/components/tool-frame/after-clear-example";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ExportButton } from "@/components/shared/export-button";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ActionRow } from "@/components/shared/action-row";
import { StatCard } from "@/components/shared/stat-card";
import { KpiGrid } from "@/components/shared/kpi-grid";
import { AmrStill } from "@/components/shared/amr-still";
import { CalloutAlert } from "@/components/shared/callout-alert";
import { EmptyState } from "@/components/shared/empty-state";
import { SectionCard } from "@/components/shared/section-card";
import { ChartFigure } from "@/components/shared/chart-card";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { part } from "@/components/shared/page-part";
import { Button } from "@/components/ui/button";
import { ExampleNotice, LoadExampleButton } from "@/components/tool-frame/example-data";
import { useToday } from "@/hooks/use-today";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { ADKAR_ACTIONS } from "@/lib/history/event-actions";
import { generateAdkarPrompts } from "@/lib/ai-prompts/adkar";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type {
  AdkarDoc,
  AdkarElement,
  AdkarGroup,
  AdkarInitiative,
  AdkarScore,
  AdkarStageEntry,
  Workspace,
} from "@/lib/stores/workspace-types";
import { ENTITY_ROW_MAX_BYTES } from "@/lib/stores/workspace-types";
import { useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { needMore } from "@/lib/analytics/min-sample";
import type { ChoiceRoundResult } from "@/lib/realtime/vote-room/choice";
import { todayIso } from "@/lib/sprints/series";
import { editedOver } from "@/lib/utils/edited-over";
import { focusSoon } from "@/lib/utils/focus-soon";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { removeWithUndo, undoable } from "@/lib/utils/undoable";
import {
  CURVE_LABEL,
  CURVE_TOO_OLD,
  readingFromRoom,
  readingKept,
  withGroup,
  withReading,
  withoutReading,
} from "@/lib/adkar/curve";
import { kotterChecked, kotterSummaryText } from "@/lib/adkar/kotter";
import { LEAN_STAGE_LABEL } from "@/lib/adkar/lean-change";
import {
  ADKAR_DOC_ID,
  ADKAR_ELEMENTS,
  ADKAR_TOO_BIG,
  ELEMENT_LABEL,
  adkarVerdict,
  advance,
  anyGroupScored,
  barrierPoint,
  completedStages,
  daysInStage,
  initiativeBarrier,
  longestInCurrentStage,
  medianDaysInStage,
  newGroup,
  newInitiative,
  normalizeAdkarDoc,
  stageCounts,
  stepBack,
  stuckInitiatives,
  unknownBarriers,
  withDetails,
  withGroupPatch,
  withGroupScore,
  withInitiative,
  withStartDate,
  type NewInitiative,
} from "@/lib/adkar/model";
import { AMR_ADKAR } from "@/lib/mascot/pictures/adkar";
import { AMR_CLEAR_ROAD } from "@/lib/mascot/pictures/clear-road";
import { buildExample, type AdkarExample } from "./example";
import { InitiativeCard } from "./initiative-card";
import { InitiativeForm } from "./initiative-form";
import { adkarToMarkdown, stageChartText } from "./markdown";
import { useLegacyAdkarMove } from "./use-legacy-adkar";
import { FiveLetters } from "./components/five-letters";
import type { CurveAsk, Lens } from "./components/lens";
import type { CurveSubject } from "./components/curve-round";

export const TOOL_ID = "adkar";

// The live round's card (and the vote kit) load the first time someone
// presses Ask the group.
const CurveRound = dynamic(
  part(() => import("./components/curve-round").then((m) => m.CurveRound)),
  {
    ssr: false,
    loading: () => (
      <p role="status" className="rounded-lg border border-border bg-card p-4 text-sm text-sub">
        Preparing the round…
      </p>
    ),
  }
);

/** While a round is live, every other Ask the group waits for it. */
const LIVE_REASON = "End the live round to change this.";
/** The same, once the round has ended: its ended panel still saves for the group it asked. */
const ENDED_REASON = "Close the ended round to change this.";
/** The example is the page's own: a room asks real people about a real group. */
const EXAMPLE_REASON = "Clear the example to ask a real group.";
/** The round card's group, or its initiative, was deleted while no room was open. */
const GROUP_GONE = "That group was removed. Close this and ask another group.";
const INITIATIVE_GONE = "That initiative was removed. Close this and ask another group.";

/** What would end the live round: deleting its group or initiative, the example, Clear all, Close. */
type RoomEnder = "delete" | "example" | "clear" | "close";
const ENDER_TEXT: Record<RoomEnder, string> = {
  delete: "Deleting it",
  example: "Showing or clearing the example",
  clear: "Clearing every initiative",
  close: "Closing the card",
};
const ENDER_CONFIRM: Record<RoomEnder, string> = {
  delete: "End it and delete",
  example: "End it and go on",
  clear: "End it and clear",
  close: "End it and close",
};
/** The same, once the room has ended and only its ended panel is left. */
const ENDED_CONFIRM: Record<RoomEnder, string> = {
  delete: "Delete anyway",
  example: "Go on anyway",
  clear: "Clear anyway",
  close: "Close anyway",
};

// Recharts loads with the chart, not the page.
const AdkarStageFunnelChart = dynamic(
  part(() => import("./charts").then((m) => m.AdkarStageFunnelChart)),
  {
    ssr: false,
    loading: () => <ChartSketch />,
  }
);

/** A change to the doc. */
type DocUpdate = (doc: AdkarDoc) => AdkarDoc;

/**
 * Writes to the workspace: the doc the next steps and tool.adkar.* read.
 * False, with nothing written, when the write would grow the one document
 * past what a row may hold; a write that doesn't grow it goes through.
 */
function writeStore(update: DocUpdate): boolean {
  const { adkarDocs, upsertAdkarDoc } = useWorkspaceStore.getState();
  const current = normalizeAdkarDoc(
    (adkarDocs ?? []).find((d) => d.id === ADKAR_DOC_ID),
    todayIso()
  );
  const next = { ...update(current), id: ADKAR_DOC_ID };
  const size = jsonBytes(next);
  if (size > ENTITY_ROW_MAX_BYTES && size > jsonBytes(current)) return false;
  upsertAdkarDoc(next);
  return true;
}

/** An initiative's experiments for the copyable prompts: what, where it is, what was learned. */
function lensExperiments(i: AdkarInitiative) {
  return (i.leanChange?.experiments ?? []).map((e) => ({
    text: e.text,
    stage: LEAN_STAGE_LABEL[e.stage],
    ...(e.learned ? { learned: e.learned } : {}),
  }));
}

/**
 * Undo for a stage move: take back the entry the move added, when it is
 * still the last one, and the stage it left. Other edits made since stay.
 */
function undoMove(i: AdkarInitiative, entry: AdkarStageEntry, from: AdkarElement): AdkarInitiative {
  const last = i.stageHistory[i.stageHistory.length - 1];
  if (!last || last.stage !== entry.stage || last.enteredAt !== entry.enteredAt) return i;
  return { ...i, currentStage: from, stageHistory: i.stageHistory.slice(0, -1) };
}

/** An initiative's fields as its form saves them. */
const detailsOf = (i: AdkarInitiative): NewInitiative => ({
  name: i.name,
  startDate: i.startDate,
  ...(i.owner ? { owner: i.owner } : {}),
  ...(i.description ? { description: i.description } : {}),
});

/** After a delete: on the delete button of the one after it, or before it, else on `add`. */
function focusBesideDeleted(list: readonly { id: string }[], gone: { id: string }, add: string) {
  const at = list.findIndex((x) => x.id === gone.id);
  const beside = list[at + 1] ?? list[at - 1];
  focusSoon(() =>
    document.querySelector<HTMLElement>(beside ? `[data-adkar-delete="${beside.id}"]` : add)
  );
}

export function AdkarClient() {
  // The tool holds its example; the next step says it reads your own data while it shows.
  const [preview, setPreview] = useState(false);
  return (
    <ToolPageWrapper
      toolId={TOOL_ID}
      title="ADKAR Change Tracker"
      description="Move each change initiative through Awareness → Desire → Knowledge → Ability → Reinforcement, and score the groups it affects to find where adoption is stuck."
      category="Outcomes & Pulse"
      nextStep={{ preview }}
    >
      <AdkarTool onPreviewChange={setPreview} />
    </ToolPageWrapper>
  );
}

/**
 * ADKAR: initiatives on dated stage moves (forward and back) from their
 * start date, groups scored per element with the barrier point named, the
 * time spent per stage, and the verdict on what's held up. The data lives
 * in the workspace (adkarDocs), moved once from the old blob; the example
 * lives in this page's memory only.
 */
export function AdkarTool({ onPreviewChange }: NextStepPreviewProps = {}) {
  const hydrated = useWorkspaceHydrated();
  const stored = useWorkspaceStore((s) => (s.adkarDocs ?? []).find((d) => d.id === ADKAR_DOC_ID));
  const moving = useLegacyAdkarMove(stored);
  const { log } = useHistoryLogger(TOOL_ID);
  const announce = useAnnounce();
  const today = useToday();
  // The example lives here only: nothing in it reaches the workspace.
  const [example, setExample] = useState<AdkarExample | null>(null);
  const preview = example !== null;
  useNextStepPreview(preview, onPreviewChange);
  const doc = useMemo(
    () => normalizeAdkarDoc(example?.doc ?? stored, today),
    [example, stored, today]
  );
  const initiatives = doc.initiatives;

  // Said inline when a write would make the document too big to save.
  const [tooBig, setTooBig] = useState(false);

  // Fixed for the render an edit starts in, so its Undo goes back to the
  // same place even if the example is loaded or cleared in between.
  const write = (update: DocUpdate): boolean => {
    if (preview) {
      setExample((ex) => ex && { doc: update(normalizeAdkarDoc(ex.doc, today)) });
      return true;
    }
    const ok = writeStore(update);
    setTooBig(!ok);
    return ok;
  };
  const record: typeof log = preview ? () => undefined : log;
  const change = (id: string, fn: (i: AdkarInitiative) => AdkarInitiative | null) =>
    write((d) => withInitiative(d, id, fn));

  /* ── Ask the group: the page's one live round ────────────────────── */

  // The subject the round card asks about, fixed while its room is live
  // (every other Ask the group waits), and held from the room's opening.
  const [asking, setAsking] = useState<CurveSubject | null>(null);
  const [live, setLive] = useState(false);
  /** Its results not saved yet, as last told (for the question before it goes). */
  const [unsaved, setUnsaved] = useState(false);
  /** The room has ended (End room, idle, its limit); its ended panel shows until Close. */
  const [roomEnded, setRoomEnded] = useState(false);
  const [roundNote, setRoundNote] = useState("");
  const liveRef = useRef(false);
  const unsavedRef = useRef(false);
  const liveSubject = useRef<CurveSubject | null>(null);
  const askingRef = useRef<CurveSubject | null>(null);
  askingRef.current = asking;
  // Why the card can't start a round: its subject is gone from the stored
  // document (deleted, maybe on its way back with Undo). A room already
  // open stays, and Save round still refuses (saveCurve).
  const roundBlocked = useMemo(() => {
    if (!asking) return null;
    const held = normalizeAdkarDoc(stored, today).initiatives.find(
      (x) => x.id === asking.initiativeId
    );
    if (!held) return INITIATIVE_GONE;
    return held.groups?.some((g) => g.id === asking.groupId) ? null : GROUP_GONE;
  }, [asking, stored, today]);
  /** Set while the room is open: ends it for every phone (signed). */
  const endCurveRef = useRef<(() => Promise<void>) | null>(null);
  /** A change that would end the live room, waiting on the host's answer. */
  const [pending, setPending] = useState<{ go: () => void; ends: RoomEnder } | null>(null);
  /** Run `go`, or, when `endsRoom` and a room is live (or holds unsaved results), ask first. */
  const guard = (endsRoom: boolean, ends: RoomEnder, go: () => void) => {
    if (endsRoom && (liveRef.current || unsavedRef.current)) setPending({ go, ends });
    else go();
  };
  /** Whether a change to `initiativeId` (and `groupId`) takes the live round's subject away. */
  const hitsRound = (initiativeId: string, groupId?: string) => {
    const s = liveSubject.current ?? askingRef.current;
    return Boolean(s && s.initiativeId === initiativeId && (!groupId || s.groupId === groupId));
  };

  const onLiveChange = (room: { minN: number; unsaved: boolean } | null) => {
    // One room brings several calls (opened, results shown, saved): the first is the opening.
    if (room && !liveRef.current) liveSubject.current = askingRef.current;
    if (!room) liveSubject.current = null;
    liveRef.current = room !== null;
    unsavedRef.current = room?.unsaved ?? false;
    setLive(room !== null);
    setUnsaved(room?.unsaved ?? false);
  };

  /**
   * Save round: a room reading on the stored document (never the example),
   * for the group the round asked. Refused, and said, when the group or its
   * initiative has gone, when nobody picked, or when the document is full.
   */
  const saveCurve = (result: ChoiceRoundResult): false | (() => void) => {
    const subject = liveSubject.current ?? askingRef.current;
    if (!subject) return false;
    const day = todayIso();
    const reading = readingFromRoom(result, `curve_${crypto.randomUUID().slice(0, 12)}`, day);
    if (!reading) {
      setRoundNote("Nobody picked a stage, so nothing was saved.");
      return false;
    }
    const storedDoc = normalizeAdkarDoc(
      (useWorkspaceStore.getState().adkarDocs ?? []).find((d) => d.id === ADKAR_DOC_ID),
      day
    );
    const group = storedDoc.initiatives
      .find((x) => x.id === subject.initiativeId)
      ?.groups?.find((g) => g.id === subject.groupId);
    if (!group) {
      setRoundNote("That group was removed, so the result wasn't saved.");
      return false;
    }
    // Only when every kept reading is dated after this browser's today
    // (Amr's day on the server can run ahead of it): never say it saved.
    if (!readingKept(group, reading)) {
      setRoundNote(CURVE_TOO_OLD);
      return false;
    }
    const ok = writeStore((d) =>
      withInitiative(d, subject.initiativeId, (x) =>
        withGroup(x, subject.groupId, (g) => withReading(g, reading))
      )
    );
    if (!ok) {
      setRoundNote(ADKAR_TOO_BIG);
      return false;
    }
    setRoundNote("");
    log(ADKAR_ACTIONS.CURVE_COLLECTED, { stage: reading.stage, answers: reading.answers ?? 0 });
    announce(`Saved where ${subject.groupName} is: ${CURVE_LABEL[reading.stage]}`);
    return () =>
      writeStore((d) =>
        withInitiative(d, subject.initiativeId, (x) =>
          withGroup(x, subject.groupId, (g) => withoutReading(g, reading.id))
        )
      );
  };

  /** Counted slips' Save round: the same reading, with its own Undo. */
  const saveCounts = (result: ChoiceRoundResult, onUndone: () => void): boolean => {
    const undo = saveCurve(result);
    if (!undo) return false;
    undoable({
      id: `adkar-curve-saved-${result.roundId}`,
      label: "Saved the reading",
      kind: "success",
      // Saved just above, with its history line.
      apply: () => {},
      revert: () => {
        undo();
        onUndone();
      },
    });
    return true;
  };

  const askGroup = (i: AdkarInitiative, g: AdkarGroup) => {
    if (preview || liveRef.current) return;
    setRoundNote("");
    setAsking({ initiativeId: i.id, groupId: g.id, groupName: g.name, change: i.name });
  };
  const closeRound = () =>
    guard(true, "close", () => {
      const groupId = askingRef.current?.groupId;
      setAsking(null);
      setRoundNote("");
      // Focus goes back to that group's Ask the group, when its tab still shows.
      requestAnimationFrame(() => {
        if (!groupId) return;
        Array.from(document.querySelectorAll<HTMLElement>("[data-ask-group]"))
          .find((b) => b.getAttribute("data-ask-group") === groupId)
          ?.focus();
      });
    });

  const askFor = (i: AdkarInitiative): CurveAsk => ({
    onAsk: (g) => askGroup(i, g),
    reason: preview ? EXAMPLE_REASON : live ? (roomEnded ? ENDED_REASON : LIVE_REASON) : null,
    askingGroupId: asking?.initiativeId === i.id ? asking.groupId : null,
  });

  const lensFor = (i: AdkarInitiative): Lens => ({
    change: (fn) => change(i.id, fn),
    record,
    announce,
    today,
    preview,
  });

  /* ── Initiatives ─────────────────────────────────────────────────── */

  const add = (values: NewInitiative) => {
    const i = newInitiative(values, crypto.randomUUID());
    write((d) => ({ ...d, initiatives: [i, ...d.initiatives] }));
    record(ADKAR_ACTIONS.INITIATIVE_ADDED, { initiativeId: i.id });
    announce(`Added ${i.name} at Awareness`);
  };

  const edit = (i: AdkarInitiative, values: NewInitiative) => {
    change(i.id, (x) => {
      // Only what the form changed. The form follows `i`, so `i` is what it is compared with.
      const v = editedOver(detailsOf(x), detailsOf(i), values);
      const next = withDetails(x, {
        name: v.name,
        owner: v.owner ?? null,
        description: v.description ?? null,
      });
      return v.startDate === x.startDate ? next : (withStartDate(next, v.startDate, today) ?? next);
    });
    announce(`Saved ${values.name}`);
  };

  const move = (i: AdkarInitiative, direction: "advance" | "back", on: string) => {
    const next = direction === "advance" ? advance(i, on, today) : stepBack(i, on, today);
    if (!next) return;
    const entry = next.stageHistory[next.stageHistory.length - 1];
    const label = `${i.name}: ${direction === "advance" ? "moved on" : "stepped back"} to ${ELEMENT_LABEL[next.currentStage]}`;
    undoable({
      label,
      apply: () => {
        change(i.id, (x) =>
          x.currentStage === i.currentStage
            ? direction === "advance"
              ? advance(x, on, today)
              : stepBack(x, on, today)
            : null
        );
        record(
          direction === "advance" ? ADKAR_ACTIONS.STAGE_ADVANCED : ADKAR_ACTIONS.STAGE_STEPPED_BACK,
          { initiativeId: i.id, from: i.currentStage, to: next.currentStage, on }
        );
      },
      revert: () => change(i.id, (x) => undoMove(x, entry, i.currentStage)),
    });
    announce(label);
  };

  const remove = (i: AdkarInitiative) =>
    // Deleting the change a live round asks about ends the round first.
    guard(!preview && hitsRound(i.id), "delete", () => {
      removeWithUndo<AdkarInitiative>({
        label: `Deleted “${i.name}”`,
        update: (fn) => write((d) => ({ ...d, initiatives: fn(d.initiatives) })),
        match: (x) => x.id === i.id,
      });
      focusBesideDeleted(initiatives, i, "[data-add-initiative]");
      record(ADKAR_ACTIONS.INITIATIVE_REMOVED, { initiativeId: i.id });
      announce(`Deleted ${i.name}`);
    });

  /* ── Groups ──────────────────────────────────────────────────────── */

  const addGroup = (i: AdkarInitiative, name: string) => {
    const group = newGroup(name, crypto.randomUUID());
    change(i.id, (x) => ({ ...x, groups: [...(x.groups ?? []), group] }));
    announce(`Added the group ${group.name} to ${i.name}`);
  };

  const score = (
    i: AdkarInitiative,
    groupId: string,
    element: AdkarElement,
    value: AdkarScore | null
  ) => {
    let barrier = "";
    change(i.id, (x) => {
      const next = withGroupScore(x, groupId, element, value, today);
      const g = next.groups?.find((y) => y.id === groupId);
      const b = barrierPoint(g?.scores);
      barrier = b.element ? ` Barrier: ${ELEMENT_LABEL[b.element]}.` : "";
      return next;
    });
    const group = i.groups?.find((g) => g.id === groupId)?.name ?? "The group";
    announce(
      `${group}, ${ELEMENT_LABEL[element]}: ${value === null ? "not scored" : `${value} of 5`}.${barrier}`
    );
  };

  const patchGroup = (
    i: AdkarInitiative,
    groupId: string,
    patch: Parameters<typeof withGroupPatch>[2]
  ) => change(i.id, (x) => withGroupPatch(x, groupId, patch));

  const removeGroup = (i: AdkarInitiative, g: AdkarGroup) =>
    guard(!preview && hitsRound(i.id, g.id), "delete", () => {
      removeWithUndo<AdkarGroup>({
        label: `Deleted the group “${g.name}”`,
        update: (fn) => change(i.id, (x) => ({ ...x, groups: fn(x.groups ?? []) })),
        match: (y) => y.id === g.id,
      });
      focusBesideDeleted(i.groups ?? [], g, `[data-add-group="${i.id}"]`);
      announce(`Deleted the group ${g.name}`);
    });

  /* ── Reset and the example ───────────────────────────────────────── */

  // Clear all asks first; while the round is live it then asks to end the
  // room, and clears (with its Undo toast) only once that is agreed, so
  // "Keep the room" leaves everything as it was and shows no toast.
  const [clearOpen, setClearOpen] = useState(false);
  const clearAll = () => {
    const before = (useWorkspaceStore.getState().adkarDocs ?? []).find(
      (d) => d.id === ADKAR_DOC_ID
    );
    undoable({
      id: "adkar-clear-all",
      label: "Cleared every initiative",
      apply: () => {
        useWorkspaceStore.getState().upsertAdkarDoc({ id: ADKAR_DOC_ID, initiatives: [] });
        log(ADKAR_ACTIONS.ADKAR_RESET, {});
        announce("Cleared every initiative");
      },
      revert: () => {
        if (!before) return;
        // An initiative added since the clear stays, after the ones put back.
        const back = new Set(before.initiatives.map((i) => i.id));
        const now = (useWorkspaceStore.getState().adkarDocs ?? []).find(
          (d) => d.id === ADKAR_DOC_ID
        );
        const since = (now?.initiatives ?? []).filter((i) => !back.has(i.id));
        useWorkspaceStore
          .getState()
          .upsertAdkarDoc({ ...before, initiatives: [...before.initiatives, ...since] });
      },
    });
  };
  const reset = () => guard(true, "clear", clearAll);

  // The example and a live round don't mix: showing or clearing it ends the round first.
  const loadExample = () => guard(true, "example", () => setExample(buildExample()));
  const clearExample = () =>
    guard(true, "example", () => {
      const shown = example;
      undoable({
        id: "adkar-clear-example",
        label: "Cleared the example",
        apply: () => setExample(null),
        revert: () => setExample(shown),
      });
    });

  /* ── Numbers, exports and prompts ────────────────────────────────── */

  const counts = stageCounts(initiatives);
  const held = initiatives.filter((i) => initiativeBarrier(i) !== null).length;
  // Until a group is scored, "0 held" would be a silent default.
  const scoredAny = anyGroupScored(initiatives);
  const unknown = unknownBarriers(initiatives).length;
  const median = medianDaysInStage(initiatives, today);
  const longest = longestInCurrentStage(initiatives, today);
  const verdict = adkarVerdict(initiatives, today);
  const chart = stageChartText(initiatives);
  const markdown = adkarToMarkdown(initiatives, today);

  const workspace = useWorkspaceStore(
    useShallow(
      (s): Workspace => ({
        teamMembers: s.teamMembers,
        sprints: s.sprints,
        stories: s.stories,
        impediments: s.impediments,
        risks: s.risks,
        okrs: s.okrs,
        decisions: s.decisions,
        techDebt: s.techDebt,
        maturityLevel: s.maturityLevel,
        teamName: s.teamName,
      })
    )
  );
  const promptConfig = useMemo(
    () => ({
      toolName: "ADKAR Change Tracker",
      prompts: generateAdkarPrompts(
        {
          initiatives: initiatives.map((i) => ({
            name: i.name,
            currentStage: i.currentStage,
            stagesCompleted: completedStages(i),
            owner: i.owner,
            startDate: i.startDate,
            description: i.description,
            groups: i.groups,
            ...(kotterChecked(i.kotter) ? { kotter: kotterSummaryText(i.kotter) } : {}),
            ...(i.leanChange ? { experiments: lensExperiments(i) } : {}),
            curve: (i.groups ?? []).flatMap((g) => {
              const latest = g.curve?.[g.curve.length - 1];
              return latest ? [{ group: g.name, stage: CURVE_LABEL[latest.stage] }] : [];
            }),
          })),
          perStage: counts,
          pctReinforcement: initiatives.length > 0 ? counts.reinforcement / initiatives.length : 0,
          medianDaysPerStage: median.median,
          verdict,
        },
        workspace
      ),
    }),
    [initiatives, counts, median.median, verdict, workspace]
  );

  if (!hydrated) {
    return (
      <p
        role="status"
        className="rounded-lg border border-border bg-card px-4 py-10 text-center text-sm text-sub"
      >
        Loading the change initiatives…
      </p>
    );
  }

  const storedHasData = (stored?.initiatives?.length ?? 0) > 0;

  // The question before the round goes: an ended room only loses results not saved.
  const ender = pending?.ends ?? "close";
  const roundAsking = `The round asking ${asking?.groupName ?? "the group"}`;
  const ask = !roomEnded
    ? {
        title: "End the live room?",
        description: `${roundAsking} is still open. ${ENDER_TEXT[ender]} ends it for every phone in it, and results not saved yet are lost.`,
        confirm: ENDER_CONFIRM[ender],
        cancel: "Keep the room",
      }
    : unsaved
      ? {
          title: "Lose the round's results?",
          description: `${roundAsking} has ended, and its results aren't saved. ${ENDER_TEXT[ender]} loses them.`,
          confirm: ENDED_CONFIRM[ender],
          cancel: "Keep the results",
        }
      : {
          title: "The round has ended",
          description: `${roundAsking} has ended, with nothing left to save. ${ENDER_TEXT[ender]} closes the round.`,
          confirm: ENDED_CONFIRM[ender],
          cancel: "Keep the room",
        };

  return (
    <div className="space-y-6">
      {preview && (
        <div>
          <ExampleNotice onClear={clearExample} />
          <p className="-mt-2 text-xs text-sub">
            Example: three changes a platform team is rolling out. Nothing in it is saved, and your
            own initiatives stay as they are.
          </p>
        </div>
      )}

      <ActionRow>
        <AiPromptGenerator config={promptConfig} />
        <ExportButton
          filename="adkar"
          markdown={markdown}
          clipboardText={markdown}
          csvData={{
            headers: [
              "Name",
              "Current stage",
              "Days in stage",
              "Owner",
              "Start date",
              "Barrier",
              "Description",
            ],
            rows: initiatives.map((i) => {
              const b = initiativeBarrier(i);
              return [
                i.name,
                ELEMENT_LABEL[i.currentStage],
                daysInStage(i, today),
                i.owner ?? "",
                i.startDate,
                b ? `${ELEMENT_LABEL[b.element]} (${b.groupName}: ${b.score}/5)` : "",
                (i.description ?? "").replace(/\n/g, " "),
              ];
            }),
          }}
          jsonData={initiatives}
        />
        {!preview && (
          <>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={!storedHasData}
              onClick={() => setClearOpen(true)}
            >
              <RotateCcw aria-hidden="true" />
              Clear all
            </Button>
            <ConfirmDialog
              open={clearOpen}
              onOpenChange={setClearOpen}
              title="Clear every initiative?"
              description="Every initiative, its groups and its history go."
              confirmLabel="Clear initiatives"
              onConfirm={reset}
              // Clear all is disabled once there is nothing to clear.
              fallbackFocus={() => {
                const place = placeOnEmptiedPage();
                return place ? [place] : [];
              }}
            />
          </>
        )}
      </ActionRow>

      <div className="flex items-center gap-3">
        {scoredAny &&
          held === 0 &&
          unknown === 0 &&
          stuckInitiatives(initiatives, today).length === 0 && (
            <AmrStill picture={AMR_CLEAR_ROAD} size="sm" decorative />
          )}
        <p className="min-w-0 text-sm font-medium text-text">{verdict}</p>
      </div>

      <KpiGrid cols={4} gap="lg">
        <StatCard
          variant="compact"
          icon={Sparkles}
          label="Initiatives"
          value={initiatives.length}
          valueClassName="text-accent"
        />
        <StatCard
          variant="compact"
          icon={Flag}
          label="Held at a barrier"
          value={scoredAny ? `${held}/${initiatives.length}` : "—"}
          hint={
            initiatives.length === 0
              ? undefined
              : !scoredAny
                ? "No group scored yet"
                : unknown > 0
                  ? `${unknown} ${unknown === 1 ? "group" : "groups"} not scored far enough to tell`
                  : undefined
          }
          tone={held > 0 ? "warning" : "default"}
        />
        <StatCard
          variant="compact"
          icon={Clock}
          label="Median days in a stage"
          value={median.median !== null ? `${median.median}d` : "—"}
          hint={
            median.median !== null
              ? `over ${median.periods} finished stages`
              : `${needMore(median.periods, "average")} more finished ${needMore(median.periods, "average") === 1 ? "stage" : "stages"} needed`
          }
        />
        <StatCard
          variant="compact"
          icon={CheckCircle2}
          label="Longest in its stage"
          value={longest ? `${longest.days}d` : "—"}
          hint={
            longest
              ? `${longest.initiative.name} · ${ELEMENT_LABEL[longest.initiative.currentStage]}`
              : counts.reinforcement > 0
                ? "Everything is in Reinforcement"
                : undefined
          }
        />
      </KpiGrid>

      <CalloutAlert tone="info">
        <strong>ADKAR</strong>: <em>Awareness</em> of the need, <em>Desire</em> to take part,{" "}
        <em>Knowledge</em> of how, <em>Ability</em> in real work, <em>Reinforcement</em> so it
        sticks. Score each affected group 1-5 per element; the first element at 3 or lower is its
        barrier point.
        <FiveLetters />
      </CalloutAlert>

      <SectionCard title="Add an initiative" icon={Plus}>
        <InitiativeForm
          today={today}
          onSave={add}
          submitLabel="Add initiative"
          submitIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
          offerAddToRoster={!preview}
        />
      </SectionCard>

      {tooBig && (
        <p role="alert" className="text-sm text-danger">
          {ADKAR_TOO_BIG}
        </p>
      )}

      {/* The one live round, above the list and outside every tab, so it
          stays mounted whatever tab or card changes. */}
      {asking && (
        <CurveRound
          subject={asking}
          onSave={saveCurve}
          onSaveCounts={saveCounts}
          onLiveChange={onLiveChange}
          onRoomEndedChange={setRoomEnded}
          endRoomRef={endCurveRef}
          onClose={closeRound}
          note={roundNote}
          blockedReason={roundBlocked}
        />
      )}

      {initiatives.length === 0 ? (
        moving ? (
          <p
            role="status"
            className="rounded-lg border border-border bg-card px-4 py-10 text-center text-sm text-sub"
          >
            Moving your initiatives into the workspace…
          </p>
        ) : (
          <EmptyState
            picture={AMR_ADKAR}
            icon={Sparkles}
            action={!preview ? <LoadExampleButton onLoad={loadExample} /> : undefined}
          >
            No initiatives yet. Add the first change you&apos;re tracking above; it starts at
            Awareness on its start date.
          </EmptyState>
        )
      ) : (
        <>
          <ul className="space-y-3">
            {initiatives.map((i) => (
              <li key={i.id}>
                <InitiativeCard
                  initiative={i}
                  today={today}
                  preview={preview}
                  handlers={{
                    onEdit: (values) => edit(i, values),
                    onMove: (direction, on) => move(i, direction, on),
                    onRemove: () => remove(i),
                    onAddGroup: (name) => addGroup(i, name),
                    onScore: (groupId, element, value) => score(i, groupId, element, value),
                    onGroupPatch: (groupId, patch) => patchGroup(i, groupId, patch),
                    onRemoveGroup: (g) => removeGroup(i, g),
                  }}
                  lens={lensFor(i)}
                  ask={askFor(i)}
                />
              </li>
            ))}
          </ul>

          <SectionCard title="Initiatives by current stage" icon={TrendingUp}>
            <ChartFigure
              label="Initiatives by current stage"
              summary={chart.summary}
              table={chart.table}
              plotClassName="h-64"
            >
              <AdkarStageFunnelChart
                data={ADKAR_ELEMENTS.map((el) => ({ stage: ELEMENT_LABEL[el], count: counts[el] }))}
              />
            </ChartFigure>
          </SectionCard>
        </>
      )}

      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
        title={ask.title}
        description={ask.description}
        picture={roomEnded && !unsaved ? null : undefined}
        confirmLabel={ask.confirm}
        cancelLabel={ask.cancel}
        onConfirm={() => {
          const go = pending?.go;
          setPending(null);
          if (!go) return;
          const end = endCurveRef.current;
          if (!end) {
            go();
            return;
          }
          // End the room first, so every phone hears "The host ended the
          // room" now; then go on (after 3 s whatever happens).
          let done = false;
          const once = () => {
            if (done) return;
            done = true;
            go();
          };
          void end().then(once);
          window.setTimeout(once, 3000);
        }}
      />
    </div>
  );
}
