"use client";

/**
 * Know Each Other: how each teammate likes to work. People sit at the top
 * (Add a person, Remove with Undo, the entries of people who left), then
 * four tabs: User manuals, Personal maps, Johari and Game. Each tab's body
 * loads with next/dynamic when it is first opened; the Game tab stays
 * mounted once opened, so switching tabs never ends a game.
 *
 * Everything about a person is one `KnowProfile` row (workspace.knowProfiles,
 * no CRUD: Amr reads names and counts only), read through `readKnowProfiles`
 * everywhere, `?person=` included. Every write goes through the page's
 * handle: read clean, change, read clean again, check the size, store, and
 * stamp `updatedAt` (store writes stamp nothing). Example rows carry
 * example ids: Clear example removes them, they are never sent or counted,
 * and changes to them aren't logged. History holds counts, parts and kinds,
 * never a name or what anyone wrote.
 *
 * `?tab=manuals|maps|johari|game` opens a tab and `?person=<id>` a person
 * (the Working Agreement's link back to a rule's manual); a person who has
 * been removed says so.
 */

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BookUser, Dices, Eye, Network, UsersRound } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ActionRow } from "@/components/shared/action-row";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { OnSearchParams, dropSearchParam } from "@/components/shared/on-search-params";
import { WorkspaceLoading } from "@/components/shared/workspace-loading";
import { focusAfterClearingExample } from "@/components/tool-frame/after-clear-example";
import {
  ExampleNotice,
  LoadExampleButton,
  exampleId,
  hasExampleItems,
  isExampleId,
} from "@/components/tool-frame/example-data";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useClientToday } from "@/hooks/use-client-today";
import { generateKnowEachOtherPrompts } from "@/lib/ai-prompts/know-each-other";
import { useOwnerState } from "@/lib/auth/use-is-owner";
import { KNOW_EACH_OTHER_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import {
  KNOW_GAME_NAME,
  KNOW_PART_HEADINGS,
  KNOW_PART_NAMES,
  partInSentence,
} from "@/lib/know-each-other/credit";
import { newKnowProfileId } from "@/lib/know-each-other/ids";
import { registerKnowLive } from "@/lib/know-each-other/live";
import {
  KNOW_GONE,
  KNOW_TOO_BIG,
  checkPerson,
  findKnowProfile,
  fitsKnowRow,
  newKnowProfile,
  partSize,
  partsHeld,
  readKnowProfile,
  readKnowProfiles,
  type PersonValues,
} from "@/lib/know-each-other/model";
import { KNOW_SETTINGS_INITIAL, normalizeKnowSettings } from "@/lib/know-each-other/state";
import { hydrateKnowSettings, useKnowSettings } from "@/lib/know-each-other/store";
import {
  KNOW_EXPORT_NOTE,
  KNOW_KEPT_TEXT_OWNER,
  KNOW_KEPT_TEXT_VISITOR,
  KNOW_REMOVE_ALL_TEXT_OWNER,
  KNOW_REMOVE_ALL_TEXT_VISITOR,
  KNOW_REMOVE_TEXT_OWNER,
  KNOW_REMOVE_TEXT_VISITOR,
} from "@/lib/site/know-disclosure";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { KnowProfile, TeamMember } from "@/lib/stores/workspace-types";
import { useTeamRoster, useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { undoable } from "@/lib/utils/undoable";
import { unitAfter } from "@/lib/utils/unit-after";
import { buildExample } from "./example";
import { KNOW_TAB } from "./fields";
import type { KnowPageHandle } from "./know-handle";
import { knowToMarkdown } from "./markdown";
import { PeoplePanel, addField } from "./people-panel";

const TOOL_ID = "know-each-other";
const NONE: readonly unknown[] = [];

export const KNOW_TABS = ["manuals", "maps", "johari", "game"] as const;
export type KnowTab = (typeof KNOW_TABS)[number];

// Every name of a part comes from credit.ts, so a rename (D4: "Life maps")
// or the game's (D7) is one field there.
const PAGE_DESCRIPTION = `${KNOW_PART_NAMES.manual}, ${partInSentence(KNOW_PART_NAMES.map)}, a ${KNOW_PART_HEADINGS.words} and a game: ${KNOW_GAME_NAME}.`;

const loadingLine = (what: string) =>
  function Loading() {
    return (
      <p role="status" className="text-sm text-sub">
        Loading {what}…
      </p>
    );
  };

const ManualsTab = dynamic(() => import("./manuals-tab").then((m) => m.ManualsTab), {
  ssr: false,
  loading: loadingLine(`the ${partInSentence(KNOW_PART_NAMES.manual)}`),
});
const MapsTab = dynamic(() => import("./maps-tab").then((m) => m.MapsTab), {
  ssr: false,
  loading: loadingLine(`the ${partInSentence(KNOW_PART_NAMES.map)}`),
});
const JohariTab = dynamic(() => import("./johari-tab").then((m) => m.JohariTab), {
  ssr: false,
  loading: loadingLine(`the ${KNOW_PART_HEADINGS.words}`),
});
const GameTab = dynamic(() => import("./game-tab").then((m) => m.GameTab), {
  ssr: false,
  loading: loadingLine(`the ${partInSentence(KNOW_PART_NAMES.facts)}`),
});
const FillLinkPanel = dynamic(() => import("./fill-link").then((m) => m.FillLinkPanel), {
  ssr: false,
});
const ReplyImport = dynamic(() => import("./reply-import").then((m) => m.ReplyImport), {
  ssr: false,
});

const ws = () => useWorkspaceStore.getState();
const nowIso = () => new Date().toISOString();
const isTab = (v: string | null): v is KnowTab => (KNOW_TABS as readonly unknown[]).includes(v);

/** What would end: a game on everyone's phones, one on this screen, or a Johari tally. */
type Busy = "game" | "play" | "tally";

const BUSY_ASK: Record<Busy, { title: string; description: string; confirm: string }> = {
  game: {
    title: "End the game for everyone?",
    description: "The game on everyone's phones ends now, and every phone hears that it ended.",
    confirm: "End the game",
  },
  play: {
    title: "Stop the game?",
    description: "The score so far is lost.",
    confirm: "Stop the game",
  },
  tally: {
    title: "Stop this round?",
    description: "The picks so far are dropped.",
    confirm: "Stop the round",
  },
};

export function KnowEachOtherClient() {
  const hydrated = useWorkspaceHydrated();
  const stored = useWorkspaceStore((s) => s.knowProfiles) ?? NONE;
  const profiles = useMemo(() => readKnowProfiles(stored), [stored]);
  const roster = useTeamRoster();
  // A rule deleted in the Working Agreement un-marks its answer as sent.
  useWorkspaceStore((s) => s.workingAgreements);
  const rawSettings = useKnowSettings();
  const [settingsReady, setSettingsReady] = useState(false);
  useEffect(() => {
    let live = true;
    void hydrateKnowSettings().then(() => {
      if (live) setSettingsReady(true);
    });
    return () => {
      live = false;
    };
  }, []);
  // The first render shows the starter lists, as the server render did.
  const settings = useMemo(
    () => normalizeKnowSettings(settingsReady ? rawSettings : KNOW_SETTINGS_INITIAL),
    [rawSettings, settingsReady]
  );
  const owner = useOwnerState();
  const today = useClientToday();
  const { log } = useHistoryLogger(TOOL_ID);
  const announce = useAnnounce();

  const [tab, setTab] = useState<KnowTab>("manuals");
  const [gameOpened, setGameOpened] = useState(false);
  const [personId, setPersonId] = useState<string | null>(null);
  /** A `?person=` that waits for the workspace, and whether it named someone removed. */
  const [askedPerson, setAskedPerson] = useState<{ id: string; tab: boolean } | null>(null);
  const [gone, setGone] = useState(false);
  const [live, setLive] = useState<{ profileIds: readonly string[] } | null>(null);
  const [playing, setPlaying] = useState(false);
  const [tally, setTally] = useState(false);
  const endRoomRef = useRef<(() => Promise<void>) | null>(null);
  const [pending, setPending] = useState<{ busy: Busy; go: () => void } | null>(null);
  const addRef = useRef<HTMLDivElement>(null);
  /** `profileId:part` already logged as `entries_saved` in this visit. */
  const savedParts = useRef(new Set<string>());

  const realCount = profiles.filter((p) => !isExampleId(p.id)).length;
  const example = hasExampleItems(profiles);
  const inGame = useMemo(() => new Set(live?.profileIds ?? []), [live]);

  // Amr's remove_person reads the live game from here.
  useEffect(() => {
    registerKnowLive(live ? { kind: "game", profileIds: live.profileIds } : null);
  }, [live]);
  useEffect(() => () => registerKnowLive(null), []);

  const handle: KnowPageHandle = useMemo(
    () => ({
      read: (id) => findKnowProfile(ws().knowProfiles, id),
      write: (id, fn) => {
        const cur = findKnowProfile(ws().knowProfiles, id);
        if (!cur) return KNOW_GONE;
        const out = fn(cur, nowIso());
        if (!out) return null;
        if ("ok" in out && !out.ok) return out.problem;
        const next = readKnowProfile("ok" in out ? out.profile : out);
        if (!next) return KNOW_GONE;
        if (!fitsKnowRow(next)) return KNOW_TOO_BIG;
        ws().upsertKnowProfile(next);
        return null;
      },
      log: (id, action, payload) => {
        if (!isExampleId(id)) log(action, payload);
      },
      saved: (id, part) => {
        if (isExampleId(id)) return;
        const key = `${id}:${part}`;
        if (savedParts.current.has(key)) return;
        const p = findKnowProfile(ws().knowProfiles, id);
        if (!p) return;
        savedParts.current.add(key);
        log(KNOW_EACH_OTHER_ACTIONS.ENTRIES_SAVED, { part, count: partSize(p, part) });
      },
    }),
    [log]
  );

  /** Run `go`, or ask first when it would end a game or a tally. */
  const guard = useCallback(
    (go: () => void) => {
      const busy: Busy | null = live ? "game" : playing ? "play" : tally ? "tally" : null;
      if (busy) setPending({ busy, go });
      else go();
    },
    [live, playing, tally]
  );

  const openTab = useCallback((next: KnowTab) => {
    setTab(next);
    if (next === "game") setGameOpened(true);
  }, []);

  const changeTab = (next: KnowTab) => {
    // Leaving the Johari tab mid-tally drops its picks: ask first.
    if (tab === "johari" && tally && next !== "johari")
      setPending({ busy: "tally", go: () => openTab(next) });
    else openTab(next);
  };

  const fromUrl = useCallback(
    (params: URLSearchParams) => {
      const asked = params.get("tab");
      if (asked !== null) {
        dropSearchParam("tab");
        if (isTab(asked)) openTab(asked);
      }
      const person = params.get("person");
      if (person !== null) {
        dropSearchParam("person");
        setAskedPerson({ id: person, tab: asked === null });
      }
    },
    [openTab]
  );

  // `?person=` once the workspace has loaded: their manual, or "Those entries were removed."
  useEffect(() => {
    if (!hydrated || !askedPerson) return;
    const p = profiles.find((x) => x.id === askedPerson.id);
    if (p) {
      setPersonId(p.id);
      setGone(false);
      if (askedPerson.tab) openTab("manuals");
    } else {
      setGone(true);
    }
    setAskedPerson(null);
  }, [hydrated, askedPerson, profiles, openTab]);

  const choosePerson = useCallback((id: string) => {
    setPersonId(id);
    setGone(false);
  }, []);

  const addPerson = (values: PersonValues) => {
    const p = newKnowProfile(values, newKnowProfileId(), nowIso());
    ws().upsertKnowProfile(p);
    log(KNOW_EACH_OTHER_ACTIONS.PERSON_ADDED, { people: realCount + 1 });
    choosePerson(p.id);
    announce(`Added ${p.name}.`);
  };

  const addMember = (m: TeamMember) => {
    const checked = checkPerson(m.name, profiles, roster);
    if (!checked.ok) {
      announce(checked.text);
      return;
    }
    addPerson(checked.values);
  };

  /** A reply's new person (the fill-in part): written as the add form writes. */
  const addFromReply = (p: KnowProfile): string | null => {
    const checked = checkPerson(p.name, profiles, roster);
    if (!checked.ok) return checked.text;
    const row = readKnowProfile(p);
    if (!row) return KNOW_GONE;
    if (!fitsKnowRow(row)) return KNOW_TOO_BIG;
    ws().upsertKnowProfile(row);
    log(KNOW_EACH_OTHER_ACTIONS.PERSON_ADDED, { people: realCount + 1 });
    return null;
  };

  /** After a remove: focus the next person's options, or the add field when nobody is left. */
  const focusAfter = (nextId: string | null) =>
    setTimeout(() => {
      const row = nextId
        ? document.querySelector<HTMLElement>(`[data-person-options="${nextId}"]`)
        : null;
      (row ?? addField(addRef))?.focus();
    }, 0);

  const remove = (p: KnowProfile) => {
    if (inGame.has(p.id)) return;
    const at = profiles.findIndex((x) => x.id === p.id);
    const next = profiles[at + 1] ?? profiles[at - 1] ?? null;
    const saved = (ws().knowProfiles ?? []).find((x) => x?.id === p.id) ?? p;
    const real = !isExampleId(p.id);
    const held = partsHeld(p);
    undoable({
      id: `know-remove-${p.id}-${Date.now()}`,
      label: `Removed ${p.name}'s entries`,
      description: (owner.visitor ? KNOW_REMOVE_TEXT_VISITOR : KNOW_REMOVE_TEXT_OWNER).replace(
        /\{name\}/g,
        p.name
      ),
      apply: () => {
        ws().removeKnowProfile(p.id);
        if (real) log(KNOW_EACH_OTHER_ACTIONS.PERSON_REMOVED, { people: realCount - 1, ...held });
      },
      revert: () => {
        if (!(ws().knowProfiles ?? []).some((x) => x?.id === p.id)) ws().upsertKnowProfile(saved);
      },
    });
    if (personId === p.id) setPersonId(next?.id ?? null);
    focusAfter(next?.id ?? null);
  };

  const removeEveryone = () => {
    if (live) return;
    const before = [...(ws().knowProfiles ?? [])];
    const removed = realCount;
    undoable({
      id: `know-remove-everyone-${Date.now()}`,
      label: `Removed everyone's entries`,
      description:
        removed > 0
          ? (owner.visitor ? KNOW_REMOVE_ALL_TEXT_VISITOR : KNOW_REMOVE_ALL_TEXT_OWNER).replace(
              /\{people\}/g,
              `${removed} ${unitAfter(removed, "people")}`
            )
          : undefined,
      apply: () => {
        for (const p of before) if (p?.id) ws().removeKnowProfile(p.id);
        if (removed > 0) log(KNOW_EACH_OTHER_ACTIONS.ENTRIES_CLEARED, { people: removed });
      },
      revert: () => {
        const kept = ws().knowProfiles ?? [];
        for (const p of before) if (!kept.some((x) => x?.id === p?.id)) ws().upsertKnowProfile(p);
      },
    });
    setPersonId(null);
  };

  const loadExample = () =>
    guard(() => {
      for (const p of buildExample()) ws().upsertKnowProfile(p);
      choosePerson(exampleId("know-maya"));
    });

  const clearExample = () =>
    guard(() => {
      let removed: KnowProfile[] = [];
      undoable({
        id: `know-clear-example-${Date.now()}`,
        label: "Cleared the example",
        apply: () => {
          removed = (ws().knowProfiles ?? []).filter((p) => p && isExampleId(p.id));
          for (const p of removed) ws().removeKnowProfile(p.id);
        },
        revert: () => {
          const kept = ws().knowProfiles ?? [];
          for (const p of removed) if (!kept.some((x) => x?.id === p.id)) ws().upsertKnowProfile(p);
        },
      });
      focusAfterClearingExample();
    });

  const keptLine = owner.isOwner
    ? KNOW_KEPT_TEXT_OWNER
    : owner.visitor
      ? KNOW_KEPT_TEXT_VISITOR
      : null;

  const markdown = knowToMarkdown(stored, { today, manualPrompts: settings.manualPrompts });
  const promptConfig = useMemo(
    () => ({
      toolName: "Know Each Other",
      prompts: generateKnowEachOtherPrompts({
        teamSize: roster.filter((m) => !isExampleId(m.id)).length,
        people: realCount,
        manual: settings.manualPrompts,
        map: settings.mapBranches,
      }),
    }),
    [roster, realCount, settings]
  );

  const onTabLog = useCallback(
    (action: string, payload?: Record<string, unknown>) => log(action, payload),
    [log]
  );

  return (
    <ToolPageWrapper
      toolId="know-each-other"
      title="Know Each Other"
      description={PAGE_DESCRIPTION}
    >
      <OnSearchParams onChange={fromUrl} />
      {!hydrated ? (
        <WorkspaceLoading>Loading the people…</WorkspaceLoading>
      ) : (
        <div className="space-y-5">
          {example && <ExampleNotice onClear={clearExample} />}
          {gone && (
            <p role="status" className="text-sm text-sub">
              Those entries were removed.
            </p>
          )}

          <ActionRow>
            <AiPromptGenerator config={promptConfig} />
            <div className="flex min-w-0 flex-col gap-1 sm:max-w-md sm:items-end">
              <ExportButton filename="know-each-other" markdown={markdown} />
              <p className="text-xs text-sub sm:text-right">{KNOW_EXPORT_NOTE}</p>
            </div>
          </ActionRow>

          {profiles.length === 0 && (
            <EmptyState
              icon={UsersRound}
              action={<LoadExampleButton onLoad={loadExample} className="mt-4" />}
            >
              Nobody here yet. Add a person, send a fill-in link, or load an example.
            </EmptyState>
          )}

          <PeoplePanel
            profiles={profiles}
            roster={roster}
            manualPrompts={settings.manualPrompts}
            keptLine={keptLine}
            inGame={inGame}
            gameLive={live !== null}
            onAdd={addPerson}
            onRemove={remove}
            onRemoveEveryone={removeEveryone}
            onOpen={(p, next) => {
              choosePerson(p.id);
              changeTab(next);
            }}
            addRef={addRef}
          >
            <FillLinkPanel settings={settings} log={onTabLog} />
            <ReplyImport
              profiles={profiles}
              roster={roster}
              settings={settings}
              handle={handle}
              onAdd={addFromReply}
            />
          </PeoplePanel>

          <Tabs value={tab} onValueChange={(v) => changeTab(v as KnowTab)}>
            {/* Four equal columns fit a 375 px phone (a long label wraps); the
                selected tab is outlined in the accent and bold, which a
                high-contrast theme still shows. */}
            <TabsList className="grid h-auto w-full grid-cols-4 gap-1 border border-border bg-surface-deep">
              <TabsTrigger value="manuals" className={KNOW_TAB}>
                <BookUser className="hidden h-4 w-4 shrink-0 sm:block" aria-hidden="true" />
                {KNOW_PART_NAMES.manual}
              </TabsTrigger>
              <TabsTrigger value="maps" className={KNOW_TAB}>
                <Network className="hidden h-4 w-4 shrink-0 sm:block" aria-hidden="true" />
                {KNOW_PART_NAMES.map}
              </TabsTrigger>
              <TabsTrigger value="johari" className={KNOW_TAB}>
                <Eye className="hidden h-4 w-4 shrink-0 sm:block" aria-hidden="true" />
                {KNOW_PART_NAMES.words}
              </TabsTrigger>
              <TabsTrigger value="game" className={KNOW_TAB}>
                <Dices className="hidden h-4 w-4 shrink-0 sm:block" aria-hidden="true" />
                {live ? `${KNOW_PART_NAMES.facts} · live` : KNOW_PART_NAMES.facts}
              </TabsTrigger>
            </TabsList>

            <TabsContent value="manuals" className="mt-4">
              <ManualsTab
                profiles={profiles}
                roster={roster}
                settings={settings}
                personId={personId}
                onPersonChange={choosePerson}
                handle={handle}
                onAddMember={addMember}
                onLog={onTabLog}
              />
            </TabsContent>
            <TabsContent value="maps" className="mt-4">
              <MapsTab
                profiles={profiles}
                settings={settings}
                personId={personId}
                onPersonChange={choosePerson}
                handle={handle}
                onLog={onTabLog}
              />
            </TabsContent>
            <TabsContent value="johari" className="mt-4">
              <JohariTab
                profiles={profiles}
                personId={personId}
                onPersonChange={choosePerson}
                settings={settings}
                handle={handle}
                onTallyChange={setTally}
              />
            </TabsContent>
            {/* Mounted from its first opening on, so a game runs on whatever tab is shown. */}
            <TabsContent
              value="game"
              className="mt-4"
              forceMount={gameOpened || undefined}
              hidden={gameOpened ? tab !== "game" : undefined}
            >
              {gameOpened && (
                <GameTab
                  profiles={profiles}
                  settings={settings}
                  handle={handle}
                  onLiveChange={setLive}
                  endRoomRef={endRoomRef}
                  onPlayingChange={setPlaying}
                />
              )}
            </TabsContent>
          </Tabs>

          <ConfirmDialog
            open={pending !== null}
            onOpenChange={(open) => {
              if (!open) setPending(null);
            }}
            title={pending ? BUSY_ASK[pending.busy].title : ""}
            description={pending ? BUSY_ASK[pending.busy].description : undefined}
            confirmLabel={pending ? BUSY_ASK[pending.busy].confirm : "End it"}
            cancelLabel="Keep going"
            onConfirm={() => {
              const go = pending?.go;
              if (!go) return;
              const end = pending?.busy === "game" ? endRoomRef.current : null;
              if (pending?.busy === "play") setPlaying(false);
              if (pending?.busy === "tally") setTally(false);
              if (!end) {
                go();
                return;
              }
              // End the room first, so every phone hears "The host ended the
              // room"; then go on (after 3 s whatever happens).
              let done = false;
              const once = () => {
                if (done) return;
                done = true;
                go();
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
