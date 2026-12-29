"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "@/components/motion/transition-link";
import {
  Blocks,
  Gauge,
  Import,
  Network,
  Pencil,
  Plus,
  ScanSearch,
  Trash2,
  Workflow,
} from "lucide-react";
import { useLoadedInstruments } from "@/components/assessments/use-loaded-instruments";
import { CellBoard } from "@/components/boards/cell-board";
import type { EndLiveRoomRef } from "@/components/collab/vote-room/host-vote-room";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { WorkspaceLoading } from "@/components/shared/workspace-loading";
import { ActionRow } from "@/components/shared/action-row";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { OnSearchParams, dropSearchParam } from "@/components/shared/on-search-params";
import { part } from "@/components/shared/page-part";
import { SectionCard } from "@/components/shared/section-card";
import { ExampleNotice, LoadExampleButton } from "@/components/tool-frame/example-data";
import { Button } from "@/components/ui/button";
import { useClientToday } from "@/hooks/use-client-today";
import type { AiSource } from "@/lib/ai/task-types";
import type { ReviewSuggestion } from "@/lib/ai/tasks/team-topologies.lite";
import {
  newAssessmentRoundId,
  type AssessmentRoundDraft,
  type AssessmentSaveMeta,
} from "@/lib/assessments/rounds";
import type { BoardCard } from "@/lib/boards/model";
import { cheer } from "@/lib/celebrate/cheer";
import { TEAM_TOPOLOGIES_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { AMR_TEAM_TYPES } from "@/lib/mascot/pictures/team-types";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  TEAM_TOPOLOGY_MAX,
  type AssessmentRound,
  type OrgTeam,
  type OrgTeamWatch,
  type TeamInteraction,
} from "@/lib/stores/workspace-types";
import { readOrgTeams } from "@/lib/org/teams";
import {
  TEAM_TOPOLOGIES_TOOL,
  TEAM_TYPES_CREDIT,
  TEAM_TYPE_BOARD,
} from "@/lib/team-topologies/labels";
import {
  TEAM_LOAD_INSTRUMENT_ID,
  fitsRow,
  linkChipText,
  linkText,
  loadReading,
  loadRoundName,
  loadRounds,
  newTeamId,
  peopleText,
  readTeamMap,
  teamCards,
  teamRemoval,
  teamSize,
  topologyGaps,
  typeOfColumn,
  withWatch,
} from "@/lib/team-topologies/model";
import { newOrgTeam } from "@/lib/org/teams";
import { nameKey } from "@/lib/team/names";
import { useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { isExampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";
import { toast } from "@/lib/utils/toast";
import { undoable } from "@/lib/utils/undoable";
import { BOARD_ART, Knots, TeamCardArt } from "./card-art";
import { TeamForm } from "./fields";
import { Interactions, linkRowId } from "./interactions";
import { LoadSection, TOO_BIG } from "./load-section";
import { LookAt } from "./look-at";
import { markdownFilename, topologyToMarkdown } from "./markdown";
import { cantLoad } from "@/lib/utils/cant-load";

const TITLE = "Team Types";
const DESCRIPTION = "Your teams by type, how each pair works together, and each team's load.";

/** The map's picture, loaded on first use. */
const TeamMap = dynamic(
  part(() => import("./components/team-map").then((m) => m.TeamMap)),
  {
    loading: () => <p className="text-sm text-sub">Drawing the map…</p>,
  }
);

/** "Add teams from other tools" (and PI Planning's store behind it), loaded on first use. */
const ImportTeamsDialog = dynamic(
  part(() => import("./import-teams-dialog").then((m) => m.ImportTeamsDialog)),
  { ssr: false }
);

/** Said when a load check's team was removed while it ran. */
export const TEAM_GONE = "That team was removed, so the result wasn't saved.";

/**
 * What the page asks before a change ends the running round: the live
 * room's words (phones hear the end), or the phone round's, which nothing
 * broadcasts (its words as the run panel's own Close the round).
 */
export const END_ROUND_ASK = {
  room: {
    title: "End the live round?",
    description:
      "The load check that's running ends: phones hear that the host ended it, and answers not saved are dropped.",
    confirmLabel: "End the round",
  },
  device: {
    title: "Close the phone round?",
    description: "The phone round closes, and any answers it holds that aren't saved are dropped.",
    confirmLabel: "Close the round",
  },
} as const;

/** The Undo toasts' ids, so no two actions' toasts merge. */
export const TOAST_IDS = {
  teamRemoved: "team-topologies-team-removed",
  imported: "team-topologies-teams-imported",
  exampleCleared: "team-topologies-example-cleared",
  linkRemoved: "team-topologies-link-removed",
  notesAdded: "team-topologies-notes-added",
  noteRemoved: "team-topologies-note-removed",
} as const;

const LOAD_IDS = [TEAM_LOAD_INSTRUMENT_ID] as const;

/** A team card's own element id, for links and focus. */
export const teamCardId = (id: string) => `tt-team-${id}`;
/** A team card's Edit button, where focus goes back when its form is cancelled. */
export const teamEditId = (id: string) => `tt-edit-${id}`;
/** The team form's heading, and the Add a team button. */
/** The four types two by two where one row of them would be cut off. */
const TYPES_WRAP =
  "@container md:[&_.scroll-x-snap]:!grid-cols-2 md:@[50rem]:[&_.scroll-x-snap]:!grid-cols-4";
const FORM_HEADING_ID = "tt-form-heading";
const ADD_TEAM_ID = "tt-add-team";

const ws = () => useWorkspaceStore.getState();
const storedTeam = (id: string) => (ws().orgTeams ?? []).find((t) => t.id === id);

/** Change only a team's notes to look at, on the team as it is now: an Undo keeps the edits since. */
function writeWatch(teamId: string, change: (watch: OrgTeamWatch[]) => OrgTeamWatch[]) {
  const team = storedTeam(teamId);
  if (!team) return;
  const { watch: was = [], ...rest } = team;
  const watch = change(was);
  ws().upsertOrgTeam({
    ...rest,
    ...(watch.length > 0 ? { watch } : {}),
    updatedAt: new Date().toISOString(),
  });
}

/** The fields the team form and the link form own: a save replaces them, keeping any other field. */
const TEAM_FORM_KEYS = [
  "name",
  "type",
  "purpose",
  "members",
  "size",
  "areas",
  "offers",
  "contact",
  "ours",
] as const;
const LINK_FORM_KEYS = ["from", "to", "mode", "status", "purpose", "until"] as const;

/** `stored` without `keys`, then `next` over it: a field the form cleared stays cleared. */
function replaceFields<T extends object>(
  stored: T | undefined,
  keys: readonly string[],
  next: T
): T {
  if (!stored) return next;
  const rest = { ...stored } as Record<string, unknown>;
  for (const k of keys) delete rest[k];
  return { ...rest, ...next } as T;
}

/** "Payments, 2 links and 3 load checks" (the parts that are there). */
function withParts(name: string, links: number, rounds: number): string {
  const parts = [
    ...(links > 0 ? [`${links} ${links === 1 ? "link" : "links"}`] : []),
    ...(rounds > 0 ? [`${rounds} ${rounds === 1 ? "load check" : "load checks"}`] : []),
  ];
  if (parts.length === 0) return name;
  return `${name}, ${parts.join(" and ")}`;
}

/** Scroll an element into view and focus it, once the page has drawn it. */
function goTo(id: string) {
  requestAnimationFrame(() => {
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView?.({ block: "center", behavior: "smooth" });
    el.focus({ preventScroll: true });
  });
}

/**
 * Team Types: the teams on a board by type (stream-aligned, platform,
 * enabling, complicated subsystem, or no type yet), how pairs of teams work
 * together and until when, a picture of the map, a load check per team on
 * the assessment engine (live on phones, as counts or on one phone passed
 * round; totals only), and what to look at, from the map's own checks or
 * Amr's review. Every write goes through the workspace store, with Undo on
 * every delete and accepted note.
 *
 * The load check's team stays put while a round is live or a phone round
 * holds answers: the picker waits, and Load an example, Clear example,
 * deleting that team, Check load on another card and a ?round= link ask
 * first, then end the room with the signed end.
 */
export function TeamTopologiesClient() {
  const hydrated = useWorkspaceHydrated();
  const rawTeams = useWorkspaceStore((s) => s.orgTeams);
  const rawLinks = useWorkspaceStore((s) => s.teamInteractions);
  const rawRounds = useWorkspaceStore((s) => s.assessmentRounds);
  const map = useMemo(() => readTeamMap(rawTeams, rawLinks), [rawTeams, rawLinks]);
  const rounds = useMemo(() => loadRounds(rawRounds), [rawRounds]);
  const today = useClientToday();
  const loaded = useLoadedInstruments(LOAD_IDS);
  const inst = loaded.instruments[0] ?? null;
  const gaps = useMemo(
    () => topologyGaps(map, rawRounds, today, inst),
    [map, rawRounds, today, inst]
  );
  const example =
    map.teams.some((t) => isExampleId(t.id)) ||
    map.links.some((l) => isExampleId(l.id)) ||
    rounds.some((r) => isExampleId(r.id));
  const { log: record } = useHistoryLogger(TEAM_TOPOLOGIES_TOOL);
  const log = useCallback(
    (action: string, payload: Record<string, unknown>) => record(action, payload),
    [record]
  );
  const teamOf = (id: string) => map.teams.find((t) => t.id === id);
  const nameOf = (id: string) => teamOf(id)?.name ?? "";

  /* ── The load check's team, and the room ───────────────────────────── */

  const [pickedId, setPickedId] = useState<string | null>(null);
  const [shownRoundId, setShownRoundId] = useState<string | null>(null);
  const pickedRef = useRef(pickedId);
  pickedRef.current = pickedId;
  const [live, setLive] = useState<{ minN: number; unsaved: boolean } | null>(null);
  const [device, setDevice] = useState<{ unsaved: boolean } | null>(null);
  const busy = live !== null || device !== null;
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const endRoomRef: EndLiveRoomRef = useRef(null);
  const [panelKey, setPanelKey] = useState(0);
  /** The team the running round is about, held from its start. */
  const subjectRef = useRef<string | null>(null);
  const roomOpen = useRef(false);
  const deviceOpen = useRef(false);
  const pickerRef = useRef<HTMLSelectElement>(null);

  const onLiveChange = useCallback((room: { minN: number; unsaved: boolean } | null) => {
    // One room brings several calls: only the first after none is its start.
    if (room && !roomOpen.current) subjectRef.current = pickedRef.current;
    roomOpen.current = room !== null;
    setLive(room);
  }, []);
  const onDeviceChange = useCallback((round: { unsaved: boolean } | null) => {
    if (round && !deviceOpen.current) subjectRef.current = pickedRef.current;
    deviceOpen.current = round !== null;
    setDevice(round);
  }, []);

  // A picked team that has gone (deleted, cleared, synced away) is no longer picked.
  useEffect(() => {
    if (pickedId && hydrated && !map.teams.some((t) => t.id === pickedId) && !busy) {
      setPickedId(null);
    }
  }, [pickedId, hydrated, map.teams, busy]);

  /** A change that would end the running round, waiting on the host's answer. */
  const [ask, setAsk] = useState<{ go: () => void } | null>(null);
  /**
   * The words to ask it in, as the round stood when asked (and kept while
   * the dialog closes): the live room's, or the phone round's, which
   * broadcasts nothing.
   */
  const [askWords, setAskWords] = useState<(typeof END_ROUND_ASK)[keyof typeof END_ROUND_ASK]>(
    END_ROUND_ASK.room
  );
  const guard = (needed: boolean, go: () => void) => {
    if (needed && busyRef.current) {
      setAskWords(roomOpen.current ? END_ROUND_ASK.room : END_ROUND_ASK.device);
      setAsk({ go });
    } else go();
  };
  const endAndGo = async () => {
    const go = ask?.go;
    setAsk(null);
    try {
      await endRoomRef.current?.();
    } catch {
      // The room ends on its own when the panel goes; nothing to undo here.
    }
    roomOpen.current = false;
    deviceOpen.current = false;
    subjectRef.current = null;
    setLive(null);
    setDevice(null);
    setPanelKey((k) => k + 1);
    go?.();
  };

  const showLoad = (teamId: string, roundId: string | null = null) => {
    setPickedId(teamId);
    setShownRoundId(roundId);
    goTo("tt-load-heading");
  };
  const checkLoad = (teamId: string) => guard(teamId !== pickedRef.current, () => showLoad(teamId));

  /* ── Writes: teams ─────────────────────────────────────────────────── */

  /** The team form: the team it edits (null to add one), and the button that opened it. */
  const [form, setForm] = useState<{ team: OrgTeam | null; opener: string } | null>(null);
  /** Where focus goes once the page has drawn: the first of these ids on the page. */
  const [focusTo, setFocusTo] = useState<readonly string[] | null>(null);
  useEffect(() => {
    if (!focusTo) return;
    setFocusTo(null);
    const id = focusTo.find((x) => document.getElementById(x));
    if (id) goTo(id);
  }, [focusTo]);
  // The form opens above the board: go to it, so a press low on the page shows something.
  const openForm = (team: OrgTeam | null, opener: string) => {
    setForm({ team, opener });
    setFocusTo([FORM_HEADING_ID]);
  };
  // Cancel goes back to the button that opened the form (Add a team when that has gone).
  const closeForm = () => {
    const back = form?.opener;
    setForm(null);
    setFocusTo(back ? [back, ADD_TEAM_ID] : [ADD_TEAM_ID]);
  };
  const [importOpen, setImportOpen] = useState(false);
  const [hint, setHint] = useState<ReadonlyMap<string, number>>(new Map());
  const cards = useMemo(() => teamCards(map.teams, hint), [map.teams, hint]);

  const saveTeam = (team: OrgTeam, added: boolean) => {
    // The form owns its own fields only: the stored row's notes (accepted or
    // removed while the form was open) and its first stamp stay as stored.
    const stored = storedTeam(team.id);
    const row = stored
      ? { ...replaceFields(stored, TEAM_FORM_KEYS, team), createdAt: stored.createdAt }
      : team;
    if (!fitsRow(row)) {
      toast.error("This team is too big to save. Shorten or remove some lines. Nothing was saved.");
      return;
    }
    ws().upsertOrgTeam(row);
    log(added ? TEAM_TOPOLOGIES_ACTIONS.TEAM_ADDED : TEAM_TOPOLOGIES_ACTIONS.TEAM_UPDATED, {
      type: team.type ?? "none",
    });
    setForm(null);
    setFocusTo([teamCardId(team.id)]);
  };

  const setType = (next: BoardCard[], moved: string) => {
    setHint(new Map(next.map((c) => [c.id, c.order])));
    const card = next.find((c) => c.id === moved);
    const stored = storedTeam(moved);
    if (!card || !stored) return;
    const type = typeOfColumn(card.col);
    if (type === stored.type) return;
    const { type: was, ...rest } = stored;
    void was;
    ws().upsertOrgTeam({
      ...rest,
      ...(type ? { type } : {}),
      updatedAt: new Date().toISOString(),
    });
    log(TEAM_TOPOLOGIES_ACTIONS.TYPE_SET, { type: type ?? "none" });
  };

  const removeTeam = (team: OrgTeam) => {
    const go = () => {
      const stored = storedTeam(team.id);
      if (!stored) return;
      const gone = teamRemoval(team.id, ws().teamInteractions ?? [], ws().assessmentRounds ?? []);
      undoable({
        label: `Deleted ${withParts(team.name, gone.links.length, gone.rounds.length)}`,
        id: TOAST_IDS.teamRemoved,
        apply: () => {
          for (const l of gone.links) ws().removeTeamInteraction(l.id);
          for (const r of gone.rounds) ws().removeAssessmentRound(r.id);
          ws().removeOrgTeam(stored.id);
        },
        revert: () => {
          if (!storedTeam(stored.id)) ws().upsertOrgTeam(stored);
          for (const l of gone.links) ws().upsertTeamInteraction(l);
          for (const r of gone.rounds) ws().upsertAssessmentRound(r);
        },
      });
      log(TEAM_TOPOLOGIES_ACTIONS.TEAM_REMOVED, {
        links: gone.links.length,
        rounds: gone.rounds.length,
      });
      if (form?.team?.id === team.id) setForm(null);
      if (map.teams.length <= 1) goTo("tt-empty");
    };
    guard(subjectRef.current === team.id, go);
  };

  const importTeams = (names: string[]) => {
    const at = new Date().toISOString();
    const taken = readOrgTeams(ws().orgTeams).length;
    const added = names
      .slice(0, Math.max(0, TEAM_TOPOLOGY_MAX.teams - taken))
      .map((n) => newOrgTeam(n, newTeamId(), at));
    if (added.length === 0) return;
    undoable({
      label: `Added ${added.length} ${added.length === 1 ? "team" : "teams"} from other tools`,
      id: TOAST_IDS.imported,
      apply: () => {
        for (const t of added) ws().upsertOrgTeam(t);
      },
      revert: () => {
        for (const t of added) ws().removeOrgTeam(t.id);
      },
    });
    log(TEAM_TOPOLOGIES_ACTIONS.TEAMS_IMPORTED, { count: added.length });
  };

  /* ── Writes: how teams work together ──────────────────────────────── */

  const saveLink = (link: TeamInteraction, added: boolean) => {
    const stored = (ws().teamInteractions ?? []).find((l) => l.id === link.id);
    ws().upsertTeamInteraction(replaceFields(stored, LINK_FORM_KEYS, link));
    log(TEAM_TOPOLOGIES_ACTIONS.INTERACTION_SET, { mode: link.mode, created: added });
  };
  const endLink = (link: TeamInteraction) => {
    const stored = (ws().teamInteractions ?? []).find((l) => l.id === link.id);
    if (!stored || stored.status === "ended") return;
    ws().upsertTeamInteraction({ ...stored, status: "ended", updatedAt: new Date().toISOString() });
    log(TEAM_TOPOLOGIES_ACTIONS.INTERACTION_ENDED, { mode: link.mode });
  };
  const removeLink = (link: TeamInteraction) => {
    const stored = (ws().teamInteractions ?? []).find((l) => l.id === link.id);
    if (!stored) return;
    undoable({
      label: `Deleted the link: ${linkText(link, nameOf)}`,
      id: TOAST_IDS.linkRemoved,
      apply: () => ws().removeTeamInteraction(stored.id),
      revert: () => {
        if (!(ws().teamInteractions ?? []).some((l) => l.id === stored.id)) {
          ws().upsertTeamInteraction(stored);
        }
      },
    });
    log(TEAM_TOPOLOGIES_ACTIONS.INTERACTION_REMOVED, { mode: link.mode });
  };

  /* ── Writes: load checks ───────────────────────────────────────────── */

  const saveRound = (
    draft: AssessmentRoundDraft,
    meta: AssessmentSaveMeta
  ): (() => void) | false => {
    // Filed under the team the round started with, whatever is picked now.
    const team = meta.subjectKey
      ? readOrgTeams(ws().orgTeams).find((t) => t.id === meta.subjectKey)
      : undefined;
    if (!team || isExampleId(team.id)) {
      toast.error(TEAM_GONE);
      return false;
    }
    const now = new Date().toISOString();
    const row: AssessmentRound = {
      ...draft,
      id: newAssessmentRoundId(),
      toolId: TEAM_TOPOLOGIES_TOOL,
      name: loadRoundName(team.name),
      date: todayLocalISO(),
      subject: team.id,
      createdAt: now,
      updatedAt: now,
    };
    if (!fitsRow(row)) {
      toast.error(TOO_BIG);
      return false;
    }
    ws().upsertAssessmentRound(row);
    log(TEAM_TOPOLOGIES_ACTIONS.LOAD_RECORDED, { source: row.source, responses: row.responses });
    cheer(TEAM_TOPOLOGIES_TOOL, "result");
    if (pickedRef.current === team.id) setShownRoundId(row.id);
    return () => ws().removeAssessmentRound(row.id);
  };

  /* ── Writes: notes to look at ─────────────────────────────────────── */

  const acceptNotes = (items: readonly ReviewSuggestion[], source: AiSource): number[] => {
    const at = new Date().toISOString();
    const from: OrgTeamWatch["from"] = source === "ai" ? "ai" : "rules";
    const before = new Map<string, OrgTeam>();
    const after = new Map<string, OrgTeam>();
    const refused: number[] = [];
    let added = 0;
    items.forEach((item, i) => {
      const current = after.get(item.teamId) ?? storedTeam(item.teamId);
      if (!current) {
        refused.push(i);
        return;
      }
      const next = withWatch(current, [{ text: item.text, from }], at);
      if (next.left > 0 || !fitsRow(next.team)) {
        refused.push(i);
        return;
      }
      // A note the team already keeps changes nothing: it leaves the list, with no write.
      if (next.added === 0) return;
      if (!before.has(item.teamId)) before.set(item.teamId, current);
      after.set(item.teamId, next.team);
      added += next.added;
    });
    if (added > 0) {
      undoable({
        label: added === 1 ? "Added a note to look at" : `Added ${added} notes to look at`,
        id: TOAST_IDS.notesAdded,
        apply: () => {
          for (const t of Array.from(after.values())) ws().upsertOrgTeam(t);
        },
        revert: () => {
          for (const t of Array.from(after.values())) {
            const had = new Set((before.get(t.id)?.watch ?? []).map((w) => w.id));
            const ours = new Set((t.watch ?? []).map((w) => w.id).filter((id) => !had.has(id)));
            writeWatch(t.id, (watch) => watch.filter((w) => !ours.has(w.id)));
          }
        },
      });
      log(TEAM_TOPOLOGIES_ACTIONS.NOTES_ACCEPTED, { source: from, count: added });
    }
    return refused;
  };

  const removeNote = (team: OrgTeam, note: OrgTeamWatch) => {
    const at = (storedTeam(team.id)?.watch ?? []).findIndex((w) => w.id === note.id);
    if (at < 0) return;
    undoable({
      label: `Removed a note from ${team.name}`,
      id: TOAST_IDS.noteRemoved,
      apply: () => writeWatch(team.id, (watch) => watch.filter((w) => w.id !== note.id)),
      revert: () => {
        const now = storedTeam(team.id)?.watch ?? [];
        // Accepted again since, from a new review: it's back already.
        if (now.some((w) => w.id === note.id || nameKey(w.text) === nameKey(note.text))) return;
        if (now.length >= TEAM_TOPOLOGY_MAX.watch) {
          toast.error(
            `${team.name} already keeps ${TEAM_TOPOLOGY_MAX.watch} notes to look at, so this one wasn't put back.`
          );
          return;
        }
        writeWatch(team.id, (watch) => [...watch.slice(0, at), note, ...watch.slice(at)]);
      },
    });
  };

  /* ── The example ───────────────────────────────────────────────────── */

  const loadExample = () =>
    guard(true, () => {
      void import("./example").then(({ buildExample }) => {
        const ex = buildExample(todayLocalISO());
        for (const t of ex.teams) ws().upsertOrgTeam(t);
        for (const l of ex.links) ws().upsertTeamInteraction(l);
        for (const r of ex.rounds) ws().upsertAssessmentRound(r);
        const shown = ex.rounds[ex.rounds.length - 2] ?? ex.rounds[0];
        if (shown?.subject) {
          setPickedId(shown.subject);
          setShownRoundId(null);
        }
      }, cantLoad("the example"));
    });

  const clearExample = () =>
    guard(true, () => {
      let teams: OrgTeam[] = [];
      let links: TeamInteraction[] = [];
      let gone: AssessmentRound[] = [];
      undoable({
        label: "Cleared the example",
        id: TOAST_IDS.exampleCleared,
        apply: () => {
          teams = (ws().orgTeams ?? []).filter((t) => isExampleId(t.id));
          // An example link, or any link with an example team on a side: none is left pointing at nothing.
          links = (ws().teamInteractions ?? []).filter(
            (l) => isExampleId(l.id) || isExampleId(l.from) || isExampleId(l.to)
          );
          // The engine's collection is shared: only this tool's example rounds go.
          gone = (ws().assessmentRounds ?? []).filter(
            (r) => isExampleId(r.id) && r.toolId === TEAM_TOPOLOGIES_TOOL
          );
          for (const l of links) ws().removeTeamInteraction(l.id);
          for (const r of gone) ws().removeAssessmentRound(r.id);
          for (const t of teams) ws().removeOrgTeam(t.id);
        },
        revert: () => {
          for (const t of teams) if (!storedTeam(t.id)) ws().upsertOrgTeam(t);
          for (const l of links) ws().upsertTeamInteraction(l);
          for (const r of gone) ws().upsertAssessmentRound(r);
        },
      });
      // A form open on an example team closes with it: its Save would write that team back.
      setForm((f) => (f?.team && isExampleId(f.team.id) ? null : f));
      const left = readOrgTeams(ws().orgTeams).length;
      goTo(left > 0 ? "tt-board-heading" : "tt-empty");
    });

  /* ── Links: ?team= shows a team, ?round= a load check ─────────────── */

  const [pendingTeam, setPendingTeam] = useState<string | null>(null);
  const [pendingRound, setPendingRound] = useState<string | null>(null);
  const onQuery = useCallback((q: URLSearchParams) => {
    const team = q.get("team");
    if (team !== null) {
      dropSearchParam("team");
      setPendingTeam(team);
    }
    const round = q.get("round");
    if (round !== null) {
      dropSearchParam("round");
      setPendingRound(round);
    }
  }, []);
  useEffect(() => {
    if (!pendingTeam || !hydrated) return;
    if (map.teams.some((t) => t.id === pendingTeam)) {
      // Its card, and (unless a round is running) its load in "Which team?", as
      // Reteaming's "Check … load after the change" asks.
      if (!busyRef.current) {
        setPickedId(pendingTeam);
        setShownRoundId(null);
      }
      goTo(teamCardId(pendingTeam));
    }
    setPendingTeam(null);
  }, [pendingTeam, hydrated, map.teams]);
  useEffect(() => {
    if (!pendingRound || !hydrated) return;
    const round = rounds.find((r) => r.id === pendingRound);
    setPendingRound(null);
    if (!round?.subject || !map.teams.some((t) => t.id === round.subject)) return;
    const teamId = round.subject;
    guard(teamId !== pickedRef.current, () => showLoad(teamId, round.id));
    // guard and showLoad read refs and set state only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingRound, hydrated, rounds, map.teams]);

  /* ── The export ────────────────────────────────────────────────────── */

  const markdown = useMemo(
    () =>
      map.teams.length > 0
        ? topologyToMarkdown({
            teams: map.teams,
            links: map.links,
            rounds,
            today,
            inst,
            gaps,
          })
        : "",
    [map, rounds, today, inst, gaps]
  );

  if (!hydrated) {
    return (
      <ToolPageWrapper toolId="team-topologies" title={TITLE} description={DESCRIPTION}>
        <WorkspaceLoading about="Team Types helps you see how your teams are set up: what type each team is, how pairs of teams work together and until when, and how much each one carries.">
          Loading the team map…
        </WorkspaceLoading>
      </ToolPageWrapper>
    );
  }

  const latestBand = (teamId: string): string | null => {
    if (!inst) return null;
    const own = rounds.filter((r) => r.subject === teamId);
    const last = own[own.length - 1];
    return last ? (loadReading(inst, last).band?.label ?? null) : null;
  };

  return (
    <ToolPageWrapper
      toolId="team-topologies"
      title={TITLE}
      description={DESCRIPTION}
      nextStep={{ preview: example }}
    >
      <OnSearchParams onChange={onQuery} />

      <ActionRow>
        <Button
          type="button"
          id={ADD_TEAM_ID}
          className="gap-1"
          onClick={() => openForm(null, ADD_TEAM_ID)}
        >
          <Plus aria-hidden="true" />
          Add a team
        </Button>
        <Button
          type="button"
          variant="outline"
          className="gap-1"
          onClick={() => setImportOpen(true)}
        >
          <Import aria-hidden="true" />
          Add teams from other tools
        </Button>
        {markdown && <ExportButton filename={markdownFilename(today)} markdown={markdown} />}
      </ActionRow>

      {example && <ExampleNotice onClear={clearExample} />}

      <div className="min-w-0 space-y-6">
        {form && (
          <SectionCard
            title={
              <span id={FORM_HEADING_ID} tabIndex={-1} className="outline-none">
                {form.team ? `Edit ${form.team.name}` : "Add a team"}
              </span>
            }
            icon={Pencil}
            contentClassName="space-y-3"
          >
            <TeamForm
              key={form.team?.id ?? "new"}
              // As it is now, not as it was when the form opened.
              team={form.team && (storedTeam(form.team.id) ?? form.team)}
              teams={map.teams}
              onSave={saveTeam}
              onCancel={closeForm}
            />
          </SectionCard>
        )}

        {map.teams.length === 0 ? (
          <div id="tt-empty" tabIndex={-1} className="outline-none">
            <EmptyState
              picture={AMR_TEAM_TYPES}
              icon={Blocks}
              action={<LoadExampleButton onLoad={loadExample} />}
            >
              No teams on the map yet. Press Add a team or Add teams from other tools, or load an
              example.
            </EmptyState>
          </div>
        ) : (
          <>
            <SectionCard
              title={
                <span id="tt-board-heading" tabIndex={-1} className="outline-none">
                  Teams by type
                </span>
              }
              icon={Blocks}
              contentClassName="space-y-3"
            >
              <p className="text-sm text-sub">
                Place each team with Move to… on its card, or drag it.
              </p>
              <CellBoard
                layout={TEAM_TYPE_BOARD}
                cards={cards}
                label="Teams by type"
                className={TYPES_WRAP}
                onChange={(next, { moved }) => setType(next, moved)}
                cardLabel={(c) => c.text}
                art={BOARD_ART}
                renderCard={(c) => {
                  const t = teamOf(c.id);
                  if (!t) return null;
                  const size = teamSize(t);
                  const band = latestBand(t.id);
                  const own = map.links.filter(
                    (l) => l.status !== "ended" && (l.from === t.id || l.to === t.id)
                  );
                  const look = t.watch?.length ?? 0;
                  return (
                    <div
                      id={teamCardId(t.id)}
                      tabIndex={-1}
                      className="min-w-0 space-y-1 outline-none"
                    >
                      <TeamCardArt size={size} band={band} inst={inst} />
                      <p className="text-xs text-sub">
                        {t.ours ? "Our team · " : ""}
                        {size !== null ? peopleText(size) : "Size not set"}
                        {band ? ` · Load: ${band}` : ""}
                        {look > 0 ? ` · ${look} to look at` : ""}
                      </p>
                      {(t.areas?.length ?? 0) > 0 && (
                        <ul
                          className="flex min-w-0 flex-wrap gap-1"
                          aria-label={`${t.name}'s areas`}
                        >
                          {(t.areas ?? []).map((a) => (
                            <li
                              key={a.id}
                              className="max-w-full break-words rounded-full border border-border px-2 py-0.5 text-xs text-sub"
                            >
                              {a.complexity && <Knots complexity={a.complexity} />}
                              {a.name}
                              {a.complexity ? ` (${a.complexity})` : ""}
                            </li>
                          ))}
                        </ul>
                      )}
                      {own.length > 0 && (
                        <ul
                          className="flex min-w-0 flex-wrap gap-1"
                          aria-label={`How ${t.name} works with other teams`}
                        >
                          {own.map((l) => (
                            <li
                              key={l.id}
                              className="max-w-full break-words rounded-full bg-accent/10 px-2 py-0.5 text-xs text-text"
                            >
                              {linkChipText(l, t.id, nameOf)}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                }}
                renderActions={(c) => {
                  const t = teamOf(c.id);
                  if (!t) return null;
                  // Narrow sides: "Plan a change" stays inside a lane on a small laptop.
                  return (
                    <>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="min-touch-coarse gap-1 px-1"
                        id={teamEditId(t.id)}
                        aria-label={`Edit ${t.name}`}
                        onClick={() => openForm(t, teamEditId(t.id))}
                      >
                        <Pencil aria-hidden="true" />
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="min-touch-coarse gap-1 px-1"
                        aria-label={`Check load: ${t.name}`}
                        onClick={() => checkLoad(t.id)}
                      >
                        <Gauge aria-hidden="true" />
                        Check load
                      </Button>
                      <Button
                        asChild
                        variant="ghost"
                        size="sm"
                        className="min-touch-coarse gap-1 px-1"
                      >
                        <Link
                          href={`/reteaming?team=${encodeURIComponent(t.id)}`}
                          aria-label={`Plan a change: ${t.name}`}
                        >
                          <Workflow aria-hidden="true" />
                          Plan a change
                        </Link>
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="min-touch-coarse gap-1 px-1 text-sub"
                        aria-label={`Delete ${t.name}`}
                        onClick={() => removeTeam(t)}
                      >
                        <Trash2 aria-hidden="true" />
                        Delete
                      </Button>
                    </>
                  );
                }}
              />
              <p className="text-xs text-sub">
                {TEAM_TYPES_CREDIT.text}{" "}
                <a
                  href={TEAM_TYPES_CREDIT.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="underline underline-offset-2"
                >
                  teamtopologies.com
                </a>
              </p>
            </SectionCard>

            <SectionCard
              title="How teams work together"
              icon={Network}
              contentClassName="space-y-3"
            >
              <Interactions
                teams={map.teams}
                links={map.links}
                today={today}
                onSave={saveLink}
                onEnd={endLink}
                onRemove={removeLink}
              />
            </SectionCard>

            <SectionCard title="Map" icon={Network} contentClassName="space-y-3">
              <TeamMap teams={map.teams} links={map.links} />
            </SectionCard>
          </>
        )}

        {/* One page-level section, never inside a card: it hosts the room. */}
        <SectionCard
          title={
            <span id="tt-load-heading" tabIndex={-1} className="outline-none">
              Check a team&apos;s load
            </span>
          }
          icon={Gauge}
          contentClassName="space-y-3"
          className={map.teams.length === 0 && !busy ? "hidden" : undefined}
        >
          <LoadSection
            teams={map.teams}
            rounds={rounds}
            inst={inst}
            instStatus={loaded.status}
            onRetry={loaded.status === "failed" ? loaded.retry : undefined}
            pickedId={pickedId}
            onPick={(id) => {
              if (busyRef.current) return;
              setPickedId(id);
              setShownRoundId(null);
            }}
            shownRoundId={shownRoundId}
            onShowRound={setShownRoundId}
            busy={busy}
            panelKey={panelKey}
            endRoomRef={endRoomRef}
            onLiveChange={onLiveChange}
            onDeviceChange={onDeviceChange}
            onSave={saveRound}
            log={log}
            pickerRef={pickerRef}
          />
        </SectionCard>

        {map.teams.length > 0 && (
          <SectionCard title="What to look at" icon={ScanSearch} contentClassName="space-y-3">
            <LookAt
              map={map}
              gaps={gaps}
              rounds={rawRounds}
              inst={inst}
              today={today}
              onShowTeam={(id) => goTo(teamCardId(id))}
              onShowLink={(id) => goTo(linkRowId(id))}
              onAccept={acceptNotes}
              onRemoveNote={removeNote}
            />
          </SectionCard>
        )}
      </div>

      {importOpen && (
        <ImportTeamsDialog
          open={importOpen}
          onOpenChange={setImportOpen}
          teams={map.teams}
          onAdd={importTeams}
        />
      )}

      <ConfirmDialog
        open={ask !== null}
        onOpenChange={(open) => {
          if (!open) setAsk(null);
        }}
        title={askWords.title}
        description={askWords.description}
        confirmLabel={askWords.confirmLabel}
        tone="danger"
        onConfirm={() => void endAndGo()}
      />
    </ToolPageWrapper>
  );
}
