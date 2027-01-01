"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { focusSoon } from "@/app/(tools)/sprint-goal/focus";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ActionRow } from "@/components/shared/action-row";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ExportButton } from "@/components/shared/export-button";
import { ResetButton } from "@/components/shared/reset-button";
import { ExampleNotice } from "@/components/tool-frame/example-data";
import { generateTeamMixerPrompts } from "@/lib/ai-prompts/team-mixer";
import { cheer } from "@/lib/celebrate/cheer";
import { TEAM_MIXER_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import {
  BROKEN_KINDS,
  MIXER_LIMITS,
  pairSizes,
  plural,
  roundGroupsText,
} from "@/lib/team-mixer/model";
import {
  addPeople,
  syncMixerRoster,
  addRule,
  latestRound,
  mixNow,
  movePerson,
  nameGroups,
  settingsPreview,
  settingsProblem,
  showCafeRound,
  type RuleDraft,
} from "@/lib/team-mixer/ops";
import {
  MIXER_INITIAL,
  hasExampleRows,
  normalizeMixerState,
  withExample,
  withoutExample,
  type MixerPersonRow,
  type MixerRound,
  type MixerRule,
  type MixerState,
} from "@/lib/team-mixer/state";
import {
  loadMixer,
  readMixer,
  updateMixer,
  useTeamMixerStore,
  writeMixer,
} from "@/lib/team-mixer/store";
import { useTeamRoster } from "@/lib/team/use-team-roster";
import { nameKey } from "@/lib/team/names";
import { removeWithUndo, undoable } from "@/lib/utils/undoable";
import { sameStored } from "@/lib/utils/put-back";
import { putBackDoc } from "@/lib/utils/put-back-doc";
import { keptNote, undoNote } from "@/lib/utils/undo-note";
import { CafeCard } from "./cafe-card";
import { buildExample } from "./example";
import { HistoryCard } from "./history-card";
import { LiveCard } from "./live-card";
import { toMarkdown } from "./markdown";
import { PeopleCard } from "./people-card";
import { RoundCard } from "./round-card";
import { RulesCard } from "./rules-card";
import { SettingsCard } from "./settings-card";

// The store's lists, changed through their checked copy (for removeWithUndo).
const updatePeople = (fn: (list: readonly MixerPersonRow[]) => MixerPersonRow[]) =>
  updateMixer((s) => ({ ...s, people: fn(s.people) }));
const updateRules = (fn: (list: readonly MixerRule[]) => MixerRule[]) =>
  updateMixer((s) => ({ ...s, rules: fn(s.rules) }));
const updateRounds = (fn: (list: readonly MixerRound[]) => MixerRound[]) =>
  updateMixer((s) => ({ ...s, rounds: fn(s.rounds) }));

const roundNow = (id: string) => readMixer().rounds.find((r) => r.id === id);
const groupOf = (round: MixerRound, who: string) =>
  round.groups.findIndex((g) => g.people.some((p) => nameKey(p) === nameKey(who)));

/**
 * Take one change to a round back (`was` before it, `saved` after). Nobody
 * touched the round since: it is as it was. Otherwise `own` takes back only
 * what the change did, or says it can't (false) and the round stays.
 */
function undoRound(
  was: MixerRound | undefined,
  saved: MixerRound | undefined,
  own: (now: MixerRound, was: MixerRound, saved: MixerRound) => boolean
) {
  const now = was && roundNow(was.id);
  if (!was || !saved || !now) return;
  if (sameStored(now, saved)) {
    updateRounds((list) => list.map((r) => (r.id === was.id ? was : r)));
  } else if (now.groups.length !== saved.groups.length || !own(now, was, saved)) {
    undoNote("Not undone: the groups have changed again since.");
  }
}

/**
 * Team Mixer: random groups and pairs, balanced by role or skill, with
 * keep-apart and keep-together rules, rounds that avoid earlier pairings,
 * World Café tables, and a live room where everyone finds their group.
 * Saved in the `team-mixer` tool store (lib/team-mixer/store); the mixing
 * itself is the pure, seeded lib/team-mixer that Amr's actions use too.
 */
export function TeamMixerClient() {
  const { log } = useHistoryLogger("team-mixer");
  const announce = useAnnounce();
  const raw = useTeamMixerStore();
  const roster = useTeamRoster();
  const state = useMemo(() => syncMixerRoster(normalizeMixerState(raw), roster), [raw, roster]);
  const [ready, setReady] = useState(false);
  const [peopleNotice, setPeopleNotice] = useState<string | null>(null);
  const [mixProblem, setMixProblem] = useState<string | null>(null);
  // Where focus goes when the control that had it is gone (Start over, the last round removed).
  const mixButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let live = true;
    void loadMixer().then(() => {
      if (live) setReady(true);
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const stored = readMixer();
    const linked = syncMixerRoster(stored, roster);
    if (linked !== stored) writeMixer(linked);
  }, [ready, roster, raw]);

  const latest = latestRound(state);
  const problem = settingsProblem(state);
  const preview = settingsPreview(state);

  // ── People ────────────────────────────────────────────────
  const addNames = (names: string[]) => {
    const r = addPeople(readMixer(), names, roster);
    writeMixer(r.state);
    const notice = r.left
      ? `Team Mixer mixes up to ${MIXER_LIMITS.people} people, so ${plural(r.left, "name")} didn't fit.`
      : names.length > 1
        ? r.added.length === 0
          ? "Everyone named is already in the mix."
          : `Added ${plural(r.added.length, "person", "people")}.`
        : null;
    setPeopleNotice(notice);
    if (notice) announce(notice);
  };

  const removePerson = (p: MixerPersonRow) =>
    removeWithUndo<MixerPersonRow>({
      label: `Took ${p.name} out of the mix`,
      update: updatePeople,
      match: (x) => x.id === p.id,
    });

  const clearPeople = () => {
    const before = readMixer().people;
    undoable({
      label: `Cleared ${plural(before.length, "person", "people")} from the mix`,
      apply: () => updateMixer((s) => ({ ...s, people: [] })),
      revert: () => updateMixer((s) => ({ ...s, people: [...before, ...s.people] })),
    });
    setPeopleNotice(null);
  };

  // ── Settings and mixing ───────────────────────────────────
  const changeSettings = (patch: Partial<MixerState>) => {
    updateMixer((s) => ({ ...s, ...patch }));
    setMixProblem(null);
  };

  const mix = () => {
    const current = readMixer();
    const step = mixNow(current, roster);
    if (!step.ok) {
      setMixProblem(step.error);
      announce(step.error);
      return;
    }
    setMixProblem(null);
    const prior = current.cafe;
    if (step.cafe && prior) {
      // A new plan replaces the old one: keep a way back.
      undoable({
        label: "Planned the café again",
        apply: () => writeMixer(step.state),
        revert: () => {
          if (readMixer().cafe?.id !== step.cafe?.id) {
            undoNote("Not undone: the café has been planned again since.");
            return;
          }
          updateMixer((s) => ({ ...s, cafe: prior }));
        },
      });
    } else {
      writeMixer(step.state);
    }
    const issues = step.round?.issues ?? step.cafe?.issues ?? [];
    const broken = issues.filter((i) => BROKEN_KINDS.has(i.kind)).length;
    if (step.round) {
      const sizes = step.round.groups.map((g) => g.people.length);
      log(TEAM_MIXER_ACTIONS.GROUPS_MIXED, {
        mode: step.round.mode,
        groups: sizes.length,
        size: Math.max(...sizes),
        balance: step.round.balance,
        round: step.round.number,
        rules: current.rules.length,
        broken,
      });
      announce(
        `Round ${step.round.number}: ${roundGroupsText(step.round.mode, sizes)}.${
          broken > 0 ? ` ${plural(broken, "rule")} couldn't be kept.` : ""
        }`
      );
    } else if (step.cafe) {
      log(TEAM_MIXER_ACTIONS.GROUPS_MIXED, {
        mode: "cafe",
        groups: step.cafe.rounds[0].length,
        rounds: step.cafe.rounds.length,
        balance: step.cafe.balance,
        rules: current.rules.length,
        broken,
      });
      announce(
        `World Café planned: ${plural(step.cafe.rounds[0].length, "table")}, ${plural(step.cafe.rounds.length, "round")}.`
      );
    }
    cheer("team-mixer", "result");
  };

  const move = (round: MixerRound, who: string, toGroup: number) => {
    // A move that changes nothing (already there) gets no Undo and no history line.
    const current = readMixer();
    if (movePerson(current, round.id, who, toGroup, roster) === current) return;
    const was = roundNow(round.id);
    let saved: MixerRound | undefined;
    undoable({
      label: `Moved ${who}`,
      apply: () => {
        updateMixer((s) => movePerson(s, round.id, who, toGroup, roster));
        saved = roundNow(round.id);
      },
      // Someone else moved since stays where they were put.
      revert: () =>
        undoRound(was, saved, (now, before, after) => {
          const from = groupOf(before, who);
          if (from < 0 || before.groups.length !== after.groups.length) return false;
          if (groupOf(now, who) !== groupOf(after, who)) return false;
          updateMixer((s) => movePerson(s, round.id, who, from, roster));
          return true;
        }),
    });
    log(TEAM_MIXER_ACTIONS.MIX_SAVED, { edit: "moved", groups: round.groups.length });
  };

  const name = (round: MixerRound, names: (string | null)[]) => {
    const count = names.filter((n) => n !== null).length;
    const was = roundNow(round.id);
    let saved: MixerRound | undefined;
    undoable({
      label: count === 1 ? "Named a group" : `Named ${plural(count, "group")}`,
      apply: () => {
        updateMixer((s) => nameGroups(s, round.id, names));
        saved = roundNow(round.id);
      },
      // A group named again since keeps that name; nobody moved since moves back.
      revert: () =>
        undoRound(was, saved, (now, before, after) => {
          const back = after.groups.map((g, i) =>
            g.name !== before.groups[i]?.name && now.groups[i].name === g.name
              ? (before.groups[i]?.name ?? "")
              : null
          );
          if (back.every((n) => n === null)) return false;
          updateMixer((s) => nameGroups(s, round.id, back));
          return true;
        }),
    });
    log(TEAM_MIXER_ACTIONS.MIX_SAVED, { edit: "named", named: count });
  };

  const removeRound = (round: MixerRound) =>
    removeWithUndo<MixerRound>({
      label: "Removed a round: its people can be mixed together again",
      update: updateRounds,
      match: (x) => x.id === round.id,
    });

  const startOver = () => {
    const before = readMixer();
    undoable({
      label: `Forgot ${plural(before.rounds.length, "round")}`,
      apply: () => updateMixer((s) => ({ ...s, rounds: [], seriesSeed: 0, seriesRound: 0 })),
      // Rounds mixed since go after the ones put back, numbered on from them.
      revert: () =>
        updateMixer((s) => ({
          ...s,
          rounds: [...before.rounds, ...s.rounds],
          seriesSeed: before.seriesSeed,
          seriesRound: before.seriesRound + s.seriesRound,
        })),
    });
    log(TEAM_MIXER_ACTIONS.MIXER_RESET, { what: "rounds", rounds: before.rounds.length });
    // The rounds card (and its Start over button) goes with the rounds.
    focusSoon(() => mixButtonRef.current);
  };

  // ── Rules ─────────────────────────────────────────────────
  const addOneRule = (rule: RuleDraft) => {
    const r = addRule(readMixer(), rule);
    if (!r.ok) {
      announce(r.error);
      return;
    }
    writeMixer(r.state);
    log(TEAM_MIXER_ACTIONS.RULE_ADDED, { kind: r.rule.kind });
  };

  const removeRule = (rule: MixerRule) => {
    removeWithUndo<MixerRule>({
      label: `Removed the rule for ${rule.a} and ${rule.b}`,
      update: updateRules,
      match: (x) => x.id === rule.id,
    });
    log(TEAM_MIXER_ACTIONS.RULE_REMOVED, { kind: rule.kind });
  };

  // ── Example and reset ─────────────────────────────────────
  const loadExample = () => {
    // The example's settings and rows join the person's own, never
    // pushing any of theirs out.
    writeMixer(withExample(readMixer(), buildExample(new Date())));
    setPeopleNotice(null);
  };
  const clearExample = () => updateMixer(withoutExample);

  // Not a ref: a clear made after this one would write over what its Undo needs.
  let beforeReset: MixerState | null = null;
  const resetAll = () => {
    beforeReset = readMixer();
    writeMixer(MIXER_INITIAL);
    log(TEAM_MIXER_ACTIONS.MIXER_RESET, { what: "everything" });
  };
  const undoReset = () => {
    const was = beforeReset;
    if (!was) return;
    // People added and rounds mixed since the reset stay, numbered on from
    // the ones that come back.
    let kept = false;
    const stays = () => {
      kept = true;
    };
    updateMixer((s) => {
      const back = putBackDoc({ ...s, seriesSeed: 0, seriesRound: 0 }, was, MIXER_INITIAL, stays);
      // Hosts are told apart by their table: one named since keeps the table.
      const tables = Math.max(was.hosts.length, s.hosts.length);
      const hosts = Array.from({ length: tables }, (_, t) => s.hosts[t] || was.hosts[t] || "");
      if (was.hosts.some((h, t) => h !== "" && h !== hosts[t])) stays();
      return {
        ...back,
        hosts,
        seriesSeed: was.seriesSeed || s.seriesSeed,
        seriesRound: was.seriesRound + s.seriesRound,
      };
    });
    if (kept) keptNote("the settings")();
  };

  // ── Export and prompts ────────────────────────────────────
  const markdown = useMemo(() => toMarkdown(state), [state]);
  const promptConfig = useMemo(
    () => ({
      toolName: "Team Mixer",
      prompts: generateTeamMixerPrompts({
        mode: state.mode,
        people: state.people.length,
        groups:
          state.mode === "cafe"
            ? state.tables
            : (latest?.groups.length ?? Math.max(1, Math.round(state.people.length / 2))),
        // In pairs: the newest round's sizes, else the split the settings make.
        sizes:
          state.mode !== "pairs"
            ? undefined
            : latest?.mode === "pairs"
              ? latest.groups.map((g) => g.people.length)
              : pairSizes(state.people.length, state.odd).sizes,
        rounds: state.cafeRounds,
        title: state.title,
      }),
    }),
    [state, latest]
  );
  const hasData =
    state.people.length > 0 ||
    state.rules.length > 0 ||
    state.rounds.length > 0 ||
    state.cafe !== null;

  return (
    <ToolPageWrapper
      toolId="team-mixer"
      title="Team Mixer"
      description="Random groups and pairs, balanced by role or skill, with keep-apart rules and fresh company every round."
      category="Workshops & Facilitation"
      nextStep={{ preview: hasExampleRows(state) }}
    >
      {!ready ? (
        <p role="status" className="text-sm text-sub">
          Loading Team Mixer…
        </p>
      ) : (
        <div className="space-y-6">
          {hasExampleRows(state) && <ExampleNotice onClear={clearExample} />}

          <ActionRow>
            <AiPromptGenerator config={promptConfig} />
            <ExportButton
              filename="team-mixer"
              markdown={markdown}
              jsonData={{
                people: state.people.map((p) => p.name),
                rules: state.rules,
                rounds: state.rounds,
                cafe: state.cafe,
              }}
            />
            {hasData && (
              <ResetButton
                title="Reset Team Mixer?"
                description="Everyone in the mix, the rules, the rounds so far and the World Café plan."
                confirmLabel="Reset Team Mixer"
                doneLabel="Reset Team Mixer"
                onReset={resetAll}
                onUndo={undoReset}
              />
            )}
          </ActionRow>

          <PeopleCard
            people={state.people}
            roster={roster}
            onAdd={addNames}
            onRemove={removePerson}
            onClear={clearPeople}
            onLoadExample={loadExample}
            notice={peopleNotice}
          />

          <SettingsCard
            state={state}
            onChange={changeSettings}
            onMix={mix}
            problem={mixProblem ?? problem}
            preview={preview}
            mixButtonRef={mixButtonRef}
          />

          <RulesCard
            rules={state.rules}
            people={state.people}
            onAdd={addOneRule}
            onRemove={removeRule}
          />

          {state.mode === "cafe" && state.cafe && (
            <CafeCard
              cafe={state.cafe}
              onShowRound={(i) => updateMixer((s) => showCafeRound(s, i))}
            />
          )}

          {state.mode !== "cafe" && latest && (
            <RoundCard
              // A new round starts with a fresh "move someone" form and names box.
              key={latest.id}
              round={latest}
              roster={roster}
              onMove={(who, to) => move(latest, who, to)}
              onName={(names) => name(latest, names)}
            />
          )}

          <LiveCard mode={state.mode} round={latest} cafe={state.cafe} />

          {state.rounds.length > 0 && (
            <HistoryCard
              rounds={state.rounds}
              onRemove={removeRound}
              onStartOver={startOver}
              focusWhenEmpty={() => mixButtonRef.current}
            />
          )}
        </div>
      )}
    </ToolPageWrapper>
  );
}
