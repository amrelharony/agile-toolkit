"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { nanoid } from "nanoid";
import { BarChart3, Hand, PenLine, Radio } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { SectionCard } from "@/components/shared/section-card";
import { ActionRow } from "@/components/shared/action-row";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { WorkspaceLoading } from "@/components/shared/workspace-loading";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { ExampleNotice, LoadExampleButton } from "@/components/tool-frame/example-data";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { HandoffLink } from "@/lib/stores/workspace-types";
import type { RoundResult } from "@/lib/realtime/vote-room/kinds";
import type { ChoiceRoundResult } from "@/lib/realtime/vote-room/choice";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { QUICK_VOTE_ACTIONS } from "@/lib/history/event-actions";
import { cheer } from "@/lib/celebrate/cheer";
import { generateQuickVotePrompts } from "@/lib/ai-prompts/quick-vote";
import { AMR_QUICK_VOTE } from "@/lib/mascot/pictures/quick-vote";
import { putBack } from "@/lib/utils/put-back";
import { keptNote } from "@/lib/utils/undo-note";
import { stillSaved } from "@/lib/utils/still-saved";
import { removeWithUndo, undoable } from "@/lib/utils/undoable";
import { focusAfterRemoval } from "@/app/(tools)/sprint-goal/focus";
import { toast } from "@/lib/utils/toast";
import { VOTE_LIMITS } from "@/lib/realtime/vote-room/protocol";
import { XY_AXES, presetById, xyAxesOf, type QuickVotePreset } from "@/lib/quick-vote/presets";
import { OWN_BACKDROP } from "@/lib/quick-vote/backdrop-ids";
import { QV_OWN_PICTURE_ADDED } from "@/lib/site/workshop-disclosure";
import {
  DEFAULT_PRESET_ID,
  ITEM_MAX,
  currentDraft,
  draftEdited,
  draftFromPreset,
  hasDecimalComma,
  normalizeDraft,
  typedNumber,
  validateRoundDraft,
  type DraftField,
  type RoundDraft,
} from "@/lib/quick-vote/draft";
import { roundFor } from "@/lib/quick-vote/sheets";
import { POLL_LINK_PARAMS, readPollLink, type PollLink } from "@/lib/quick-vote/link";
import {
  guessVerdict,
  latestVerdict,
  normalizeResults,
  presetName,
  resultKind,
  resultSummary,
  savedDay,
  showsAgreement,
  type SavedResult,
  type StoredNumberResult,
} from "@/lib/quick-vote/results";
import {
  MAX_CUSTOM_PRESETS,
  normalizeCustomPresets,
  type CustomPreset,
} from "@/lib/quick-vote/state";
import {
  hydrateQuickVote,
  quickVoteReady,
  quickVoteState,
  setDraft,
  updateCustomPresets,
  updateResults,
  useQuickVote,
} from "@/lib/quick-vote/store";
import { buildExample, type QuickVoteExample } from "./example";
import { toMarkdown } from "./markdown";
import { composerSources, savedFromRound } from "./model";
import { DELETE_FORMAT_SELECTOR, PresetPicker } from "./preset-picker";
import { RoundComposer, addToList, undoListChange, type OwnPicture } from "./round-composer";
import { RunRound } from "./run-round";
import { DELETE_RESULT_SELECTOR, ResultsList } from "./results-list";
import { SaveFormatForm } from "./save-format-form";

const DEFAULT_PRESET = presetById(DEFAULT_PRESET_ID) as QuickVotePreset;
const FIELD_ORDER: DraftField[] = [
  "question",
  "axes",
  "points",
  "items",
  "options",
  "labels",
  "limit",
  "min",
  "max",
  "unit",
];

const ws = () => useWorkspaceStore.getState();

/**
 * The poll this address asks for: after the # sign (what the tools' links
 * carry, never sent to a server), else in the query (an older link).
 */
function pollLinkHere(): { link: PollLink; inHash: boolean } | null {
  const fromHash = readPollLink(window.location.hash);
  if (fromHash) return { link: fromHash, inHash: true };
  const fromQuery = readPollLink(window.location.search);
  return fromQuery ? { link: fromQuery, inHash: false } : null;
}

/** Take a poll link off the address, so a reload doesn't set the poll up again. */
function dropPollLink(inHash: boolean): void {
  try {
    const url = new URL(window.location.href);
    if (inHash) url.hash = "";
    else for (const key of POLL_LINK_PARAMS) url.searchParams.delete(key);
    window.history.replaceState(window.history.state, "", url);
  } catch {
    /* no history API: the poll is set up all the same */
  }
}

/** The draft as stored now (the page's copy can be a render behind). */
const freshDraft = (fallback: RoundDraft) =>
  normalizeDraft(useQuickVote.getState().draft) ?? fallback;

/**
 * Quick Vote: a fast vote for any meeting. Pick a format (fist of five,
 * ROTI, a poll, dot voting, value poker …), set the question, then run it
 * in a live room (anonymous, totals only), count hands on one screen, or
 * use hold-up cards on phones. Saved rounds keep their totals only, can be
 * exported or sent to the Decision Log or the retro, and a guess or a
 * value vote takes its follow-up there. The example is a read-only preview.
 *
 * A pin on the host's own picture keeps the picture here, in the page's
 * state, as a `blob:` address for the round's life: from the form, through
 * the live room, to its results. It is let go (revoked) once nothing uses
 * it (the round set up is on another picture or format, and no live room
 * of this page is open), when another picture replaces it, and when the
 * page goes. It is never stored or sent: the round keeps only `own`.
 */
export function QuickVoteClient() {
  const [ready, setReady] = useState(quickVoteReady);
  useEffect(() => {
    let live = true;
    void hydrateQuickVote().finally(() => {
      if (live) setReady(true);
    });
    return () => {
      live = false;
    };
  }, []);

  const rawResults = useQuickVote((s) => s.results);
  const rawPresets = useQuickVote((s) => s.customPresets);
  const rawDraft = useQuickVote((s) => s.draft);
  const storedResults = useMemo(() => normalizeResults(rawResults), [rawResults]);
  const storedPresets = useMemo(() => normalizeCustomPresets(rawPresets), [rawPresets]);
  const draft = useMemo(() => currentDraft(rawDraft), [rawDraft]);

  const [example, setExample] = useState<QuickVoteExample | null>(null);
  const preview = example !== null;
  const results = example?.results ?? storedResults;
  const customPresets = example?.customPresets ?? storedPresets;
  const preset = presetById(draft.presetId) ?? DEFAULT_PRESET;
  const readOnly = preview || !ready;

  const check = useMemo(() => validateRoundDraft(draft), [draft]);
  const round = useMemo(() => (check.ok ? roundFor(check.values) : null), [check]);
  const errors = check.ok ? {} : check.errors;
  const firstProblem = check.ok ? null : (FIELD_ORDER.map((f) => errors[f]).find(Boolean) ?? null);

  const backlogItems = useWorkspaceStore((s) => s.backlogItems);
  const stories = useWorkspaceStore((s) => s.stories);
  const retroBoards = useWorkspaceStore((s) => s.retroBoards);
  const sources = useMemo(
    () => composerSources(backlogItems, stories, retroBoards),
    [backlogItems, stories, retroBoards]
  );

  const { log } = useHistoryLogger("quick-vote");
  const announce = useAnnounce();
  const exportRef = useRef<HTMLDivElement>(null);
  const resultsRef = useRef<HTMLUListElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const formatsRef = useRef<HTMLUListElement>(null);

  /* ── The host's own picture (pin on a picture) ──────────────────────── */

  const [ownPicture, setOwnPicture] = useState<OwnPicture | null>(null);
  const [roomOpen, setRoomOpen] = useState(false);
  const pictureUrl = useRef<string | null>(null);
  const usesOwnPicture = draft.presetId === "pin" && draft.backdrop === OWN_BACKDROP;
  // A pin on the host's own picture runs only once the picture is chosen:
  // until then nothing is handed over, so an open live room keeps asking
  // its last round rather than one phones can't see.
  const roundToRun = usesOwnPicture && !ownPicture ? null : round;

  /** Take a new picture (or none), letting the one before go. */
  const replacePicture = (next: OwnPicture | null) => {
    if (pictureUrl.current && pictureUrl.current !== next?.url) {
      URL.revokeObjectURL(pictureUrl.current);
    }
    pictureUrl.current = next?.url ?? null;
    setOwnPicture(next);
  };

  const pickPicture = (file: File) => {
    if (readOnly) return;
    replacePicture({ url: URL.createObjectURL(file), name: file.name });
    announce(QV_OWN_PICTURE_ADDED);
  };

  // Let the picture go once nothing uses it: the round set up is on
  // another picture or format, and no live room here might still show it.
  useEffect(() => {
    if (ownPicture && !usesOwnPicture && !roomOpen) replacePicture(null);
    // replacePicture reads only the ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownPicture, usesOwnPicture, roomOpen]);

  // The page went: so does the picture.
  useEffect(
    () => () => {
      if (pictureUrl.current) URL.revokeObjectURL(pictureUrl.current);
      pictureUrl.current = null;
    },
    []
  );

  /* ── The round being set up ─────────────────────────────────────────── */

  /** The draft `d`'s format, or saved format, starts with. */
  const baseOf = (d: RoundDraft): RoundDraft => {
    const custom = d.customId ? customPresets.find((c) => c.id === d.customId) : undefined;
    if (custom) return { ...custom.draft, customId: custom.id };
    return draftFromPreset(presetById(d.presetId) ?? DEFAULT_PRESET);
  };

  /** Replace the round being set up; when the host had changed it, Undo brings it back. */
  const replaceDraft = (next: RoundDraft, label: string) => {
    const before = freshDraft(draft);
    if (!draftEdited(before, baseOf(before))) {
      setDraft(next);
      return;
    }
    let put = next;
    undoable({
      label,
      apply: () => {
        setDraft(next);
        put = freshDraft(next);
      },
      revert: () => {
        // The new round changed by hand since: that work stays.
        const now = freshDraft(put);
        if (draftEdited(now, baseOf(now)) && !stillSaved(now, put, "the round")) return;
        setDraft(before);
      },
    });
  };

  const pick = (p: QuickVotePreset) => {
    if (readOnly) return;
    if (draft.presetId === p.id && draft.customId === null) return;
    replaceDraft(draftFromPreset(p), `Set up ${p.name} in place of your round`);
    announce(`${p.name} set up. ${p.blurb}`);
  };

  // A link that asks for a poll (Picker's "Vote in Quick Vote" sends its
  // shortlist) sets one up once the saved rounds are in, checked and capped
  // (lib/quick-vote/link); a round the host had typed comes back with Undo.
  const linkRead = useRef(false);
  useEffect(() => {
    if (!ready || linkRead.current) return;
    linkRead.current = true;
    const here = pollLinkHere();
    if (!here) return;
    const { link } = here;
    dropPollLink(here.inHash);
    const poll = presetById("poll") as QuickVotePreset;
    const base = draftFromPreset(poll);
    replaceDraft(
      {
        ...base,
        question: link.question ?? base.question,
        optionsText: link.options.join("\n"),
      },
      "Set up the poll from the link in place of your round"
    );
    announce(
      link.options.length > 0
        ? `Poll set up from the link, with ${link.options.length} ${
            link.options.length === 1 ? "option" : "options"
          }.`
        : "Poll set up from the link."
    );
    // Once, when the saved rounds are in: replaceDraft reads the store itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const pickCustom = (c: CustomPreset) => {
    if (readOnly) return;
    if (draft.customId === c.id) return;
    replaceDraft({ ...c.draft, customId: c.id }, `Set up “${c.name}” in place of your round`);
    announce(`${c.name} set up.`);
  };

  const change = (patch: Partial<RoundDraft>) => {
    if (readOnly) return;
    setDraft({ ...freshDraft(draft), ...patch });
  };

  /** Change the options list with Undo (Amr's suggestions, a list from the backlog). */
  const changeOptions = (next: (current: string) => string, label: string) => {
    if (readOnly) return;
    const before = freshDraft(draft);
    const text = next(before.optionsText);
    if (text === before.optionsText) {
      announce("Those options are already in the list.");
      return;
    }
    undoable({
      label,
      kind: "success",
      apply: () => setDraft({ ...freshDraft(before), optionsText: text }),
      // The notices of two adds can be open at once, and the host may have typed since.
      revert: () => {
        const cur = freshDraft(before);
        setDraft({
          ...cur,
          optionsText: undoListChange(cur.optionsText, before.optionsText, text),
        });
      },
    });
  };

  const maxOptions =
    preset.kind === "rank" ? VOTE_LIMITS.maxRankOptions : VOTE_LIMITS.maxChoiceOptions;

  const addOptions = (list: string[]) =>
    changeOptions(
      (current) => addToList(current, list, maxOptions),
      list.length === 1 ? `Added the option “${list[0]}”` : `Added ${list.length} options`
    );

  const fillFromList = (list: string[], from: string) =>
    changeOptions(() => addToList("", list, maxOptions), `Filled the options from ${from}`);

  /** 2×2 and XY plot: the items to place, from the backlog or the retro board, with Undo. */
  const fillItems = (list: string[], from: string) => {
    if (readOnly) return;
    const before = freshDraft(draft);
    const text = addToList("", list, preset.grid?.maxItems ?? list.length, ITEM_MAX);
    if (text === before.itemsText) {
      announce("Those items are already in the list.");
      return;
    }
    undoable({
      label: `Filled the items from ${from}`,
      kind: "success",
      id: "quick-vote-items",
      apply: () => setDraft({ ...freshDraft(before), itemsText: text }),
      revert: () => {
        const cur = freshDraft(before);
        setDraft({
          ...cur,
          itemsText: undoListChange(cur.itemsText, before.itemsText, text, ITEM_MAX),
        });
      },
    });
  };

  /**
   * 2×2 and XY plot: one tap sets both questions to a ready-made pair. Two
   * questions the host typed come back with Undo.
   */
  const setAxes = (id: string) => {
    if (readOnly) return;
    const axes = XY_AXES.find((a) => a.id === id);
    if (!axes) return;
    const before = freshDraft(draft);
    const next = { ...before, acrossText: axes.across, upText: axes.up };
    const typed =
      !xyAxesOf(before.acrossText, before.upText) &&
      (before.acrossText.trim() !== "" || before.upText.trim() !== "");
    if (!typed) {
      setDraft(next);
    } else {
      undoable({
        label: `Asked about ${axes.name.toLowerCase()} in place of your questions`,
        id: "quick-vote-axes",
        apply: () => setDraft({ ...freshDraft(before), acrossText: axes.across, upText: axes.up }),
        // A question typed over the ready-made one since then stays.
        revert: () => {
          const cur = freshDraft(before);
          const ready = xyAxesOf(cur.acrossText, cur.upText) !== undefined;
          setDraft({
            ...cur,
            acrossText:
              ready || cur.acrossText === axes.across ? before.acrossText : cur.acrossText,
            upText: ready || cur.upText === axes.up ? before.upText : cur.upText,
          });
        },
      });
      // The Undo toast says what changed.
      return;
    }
    announce(`Across: ${axes.across} Up: ${axes.up}`);
  };

  const startOver = () => {
    if (readOnly) return;
    replaceDraft(baseOf(freshDraft(draft)), "Started the round over");
    log(QUICK_VOTE_ACTIONS.ROUND_RESET, { preset: preset.id });
    announce("Back to the format's own question and answers.");
  };

  const saveFormat = (name: string) => {
    if (readOnly) return;
    const id = `qvf-${nanoid(8)}`;
    const saved: CustomPreset = {
      id,
      name,
      createdAt: new Date().toISOString(),
      draft: { ...freshDraft(draft), customId: id },
    };
    updateCustomPresets((list) => [...list, saved]);
    setDraft(saved.draft);
    log(QUICK_VOTE_ACTIONS.POLL_SAVED, { preset: saved.draft.presetId, kind: preset.kind });
    announce(`Saved “${name}” under Your formats.`);
  };

  const deleteFormat = (c: CustomPreset) => {
    if (readOnly) return;
    const index = customPresets.findIndex((x) => x.id === c.id);
    removeWithUndo<CustomPreset>({
      label: `Deleted the format “${c.name}”`,
      update: updateCustomPresets,
      match: (x) => x.id === c.id,
    });
    if (draft.customId === c.id) setDraft({ ...freshDraft(draft), customId: null });
    log(QUICK_VOTE_ACTIONS.POLL_REMOVED, { preset: c.draft.presetId });
    // The pressed button went with its row: the next format's delete takes
    // focus, or, with none left, the format set up now.
    focusAfterRemoval(
      formatsRef,
      DELETE_FORMAT_SELECTOR,
      Math.max(0, index),
      () =>
        gridRef.current?.querySelector<HTMLElement>('button[aria-pressed="true"]') ??
        gridRef.current?.querySelector<HTMLElement>("button")
    );
  };

  /* ── Results ────────────────────────────────────────────────────────── */

  /** File a closed round; returns the saved result, or null when it can't be kept. */
  const fileResult = (result: RoundResult): SavedResult | null => {
    if (preview) {
      toast.error("Clear the example first: nothing from it is saved.");
      return null;
    }
    const saved = savedFromRound(result, preset.id);
    if (!saved) {
      toast.error("This round couldn't be saved here.");
      return null;
    }
    updateResults((list) => [saved, ...list]);
    // Counts only, as everywhere a round goes: never who answered what.
    log(QUICK_VOTE_ACTIONS.RESULT_SAVED, {
      preset: saved.presetId,
      kind: resultKind(saved.result),
      ballots: saved.result.ballots,
      source: saved.result.source,
    });
    if (showsAgreement(saved)) cheer("quick-vote", "agreed");
    announce(`Saved. ${resultSummary(saved)}`);
    return saved;
  };
  const unfile = (id: string) => updateResults((list) => list.filter((x) => x.id !== id));

  /** The kit's Save round: the kit shows "Saved the round" with Undo. */
  const saveRound = (result: RoundResult): false | (() => void) => {
    const saved = fileResult(result);
    return saved ? () => unfile(saved.id) : false;
  };

  /** Count hands' Save round: no kit toast, so the Undo is ours. */
  const saveCounts = (result: ChoiceRoundResult, onUndone: () => void): boolean => {
    const saved = fileResult(result);
    if (!saved) return false;
    undoable({
      label: "Saved the round",
      kind: "success",
      // Filed just above, with its history line and Amr's moment in the same tick.
      apply: () => {},
      // The count form drops its "Saved" line and takes its counts back.
      revert: () => {
        unfile(saved.id);
        onUndone();
      },
    });
    return true;
  };

  const deleteResult = (saved: SavedResult) => {
    if (readOnly) return;
    const index = results.findIndex((x) => x.id === saved.id);
    removeWithUndo<SavedResult>({
      label: `Deleted the result “${saved.result.title}”`,
      update: updateResults,
      match: (x) => x.id === saved.id,
    });
    // The next row's delete takes focus, or, with none left, Load an example.
    focusAfterRemoval(resultsRef, DELETE_RESULT_SELECTOR, Math.max(0, index), () =>
      exportRef.current?.querySelector<HTMLElement>("button")
    );
  };

  const getLinks = (id: string) => quickVoteState().results.find((x) => x.id === id)?.sentTo;
  const setLinks = (
    id: string,
    update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]
  ) => {
    if (preview) return;
    updateResults((list) =>
      list.map((x) => (x.id === id ? { ...x, sentTo: update(x.sentTo) } : x))
    );
  };

  const realAnswer = (saved: SavedResult, typed: string): string | null => {
    if (readOnly) return "Clear the example first.";
    if (!typed.trim()) return "Type the real answer.";
    if (hasDecimalComma(typed)) return "Use a point for decimals, like 14.5.";
    const n = typedNumber(typed);
    if (n === undefined || !Number.isFinite(n) || Math.abs(n) > 1e9) {
      return "The real answer needs to be a number.";
    }
    updateResults((list) => list.map((x) => (x.id === saved.id ? { ...x, realAnswer: n } : x)));
    announce(guessVerdict(saved.result as StoredNumberResult, n));
    return null;
  };

  const saveValue = (saved: SavedResult, value: number) => {
    if (readOnly || !saved.backlogItemId) return;
    const item = (ws().backlogItems ?? []).find((x) => x.id === saved.backlogItemId);
    if (!item) {
      toast.error("That backlog item has since been deleted, so nothing was saved.");
      return;
    }
    const marked = { ...saved, valueSaved: value };
    const next = { ...item, businessValue: value, updatedAt: new Date().toISOString() };
    undoable({
      label: `Set the business value of “${item.name}” to ${value}`,
      kind: "success",
      apply: () => {
        ws().upsertBacklogItem(next);
        updateResults((list) =>
          list.map((x) => (x.id === saved.id ? { ...x, valueSaved: value } : x))
        );
      },
      // The value only: what was changed on the item since stays, a value
      // saved again included, and one deleted since stays gone.
      revert: () => {
        const now = (ws().backlogItems ?? []).find((x) => x.id === item.id);
        if (now)
          ws().upsertBacklogItem(putBack(now, item, next, undefined, keptNote(`“${now.name}”`)));
        updateResults((list) =>
          list.map((x) => (x.id === saved.id ? putBack(x, saved, marked) : x))
        );
      },
    });
  };

  const itemName = (id: string) => sources.items.find((x) => x.id === id)?.name ?? null;

  /* ── Export and prompts ─────────────────────────────────────────────── */

  const markdown = useMemo(() => toMarkdown(results, customPresets), [results, customPresets]);
  const csvData = useMemo(
    () => ({
      headers: ["Saved", "Format", "Question", "People", "How", "Result"],
      rows: results.map((s) => [
        savedDay(s.savedAt),
        presetName(s),
        s.result.title,
        s.result.ballots,
        s.result.source === "live" ? "Live room" : "Counted by hand",
        resultSummary(s),
      ]),
    }),
    [results]
  );
  const promptConfig = useMemo(
    () => ({ toolName: "Quick Vote", prompts: generateQuickVotePrompts({ results }) }),
    [results]
  );

  const blockedReason = preview
    ? "Clear the example to run a round with your team."
    : !ready
      ? "Loading your saved rounds…"
      : firstProblem
        ? `Finish setting up the round first: ${firstProblem}`
        : usesOwnPicture && !ownPicture
          ? "Choose your picture first, under Picture above."
          : null;

  return (
    <ToolPageWrapper
      toolId="quick-vote"
      title="Quick Vote"
      description="Quick polls for any meeting, live in a room or on hold-up phone cards."
      nextStep={{ preview }}
    >
      {preview && (
        <div>
          <ExampleNotice onClear={() => setExample(null)} readOnly />
          <p className="-mt-2 mb-4 text-xs text-sub">
            Example: a week of meetings&apos; votes, totals only. It&apos;s a read-only preview:
            nothing is saved.
          </p>
        </div>
      )}

      <ActionRow>
        <AiPromptGenerator config={promptConfig} />
        <ExportButton
          filename="quick-vote"
          csvData={csvData}
          jsonData={{ results, customPresets }}
          markdown={markdown}
          targetRef={exportRef}
        />
      </ActionRow>

      <p className="mb-4 text-sm font-medium text-text" data-testid="quick-vote-verdict">
        {latestVerdict(results)}
      </p>

      {!ready ? (
        <WorkspaceLoading about="Quick Vote runs a fast vote in any meeting: live, by hand or on phone cards.">
          Loading your saved rounds…
        </WorkspaceLoading>
      ) : (
        <div className="space-y-4">
          <SectionCard title="Pick a format" icon={Hand}>
            <PresetPicker
              presetId={draft.presetId}
              customId={draft.customId}
              customPresets={customPresets}
              onPick={pick}
              onPickCustom={pickCustom}
              onDeleteCustom={deleteFormat}
              readOnly={readOnly}
              gridRef={gridRef}
              formatsRef={formatsRef}
            />
          </SectionCard>

          <SectionCard title={`Set up: ${preset.name}`} icon={PenLine} contentClassName="space-y-4">
            <RoundComposer
              key={`${draft.presetId}:${draft.customId ?? ""}`}
              draft={draft}
              preset={preset}
              errors={errors}
              onChange={change}
              onAddOptions={addOptions}
              onUseList={fillFromList}
              onUseItems={fillItems}
              onSetAxes={setAxes}
              ownPicture={ownPicture}
              onPickPicture={pickPicture}
              onStartOver={startOver}
              sources={sources}
              readOnly={readOnly}
            />
            <SaveFormatForm
              taken={customPresets.map((c) => c.name)}
              roundProblem={firstProblem}
              full={customPresets.length >= MAX_CUSTOM_PRESETS}
              disabled={readOnly}
              onSave={saveFormat}
            />
          </SectionCard>

          <SectionCard title="Run it" icon={Radio}>
            <RunRound
              preset={preset}
              round={roundToRun}
              blockedReason={blockedReason}
              onSave={saveRound}
              onSaveCounts={saveCounts}
              onCards={() =>
                log(QUICK_VOTE_ACTIONS.ROUND_STARTED, {
                  preset: preset.id,
                  kind: preset.kind,
                  mode: "cards",
                })
              }
              onRoomChange={setRoomOpen}
              pictureUrl={ownPicture?.url ?? null}
              readOnly={readOnly}
            />
          </SectionCard>

          <div ref={exportRef}>
            <SectionCard title="Results" icon={BarChart3}>
              {results.length === 0 ? (
                <EmptyState
                  picture={AMR_QUICK_VOTE}
                  icon={BarChart3}
                  action={<LoadExampleButton onLoad={() => setExample(buildExample())} />}
                >
                  Run a round and press Save round: only its totals are kept, never who answered
                  what. Or load an example to see a week of results.
                </EmptyState>
              ) : (
                <ResultsList
                  listRef={resultsRef}
                  results={results}
                  readOnly={readOnly}
                  itemName={itemName}
                  onDelete={deleteResult}
                  onLinksChange={setLinks}
                  getLinks={getLinks}
                  onRealAnswer={realAnswer}
                  onSaveValue={saveValue}
                />
              )}
            </SectionCard>
          </div>
        </div>
      )}
    </ToolPageWrapper>
  );
}
