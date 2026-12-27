"use client";

/**
 * Know Each Other: how each teammate likes to work. People sit at the top
 * (Add a person, Remove with Undo, the entries of people who left), then
 * four tabs: User manuals, Personal maps, Johari and Game. Each tab's body
 * loads with next/dynamic when it is first opened; the Game tab stays
 * mounted once opened, so switching tabs never ends a game.
 *
 * Everything about a person is one `KnowProfile` row (workspace.knowProfiles,
 * no CRUD: a connected AI agent reads names and counts only), read through `readKnowProfiles`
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
import { part } from "@/components/shared/page-part";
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
import { AMR_KNOW_EACH_OTHER } from "@/lib/mascot/pictures/know-each-other";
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
import { KNOW_TAB } from "./fields";
import type { KnowPageHandle, KnowStopRef } from "./know-handle";
import { knowToMarkdown } from "./markdown";
import { PeoplePanel, addField } from "./people-panel";
import { cantLoad } from "@/lib/utils/cant-load";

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

const ManualsTab = dynamic(
  part(() => import("./manuals-tab").then((m) => m.ManualsTab)),
  {
    ssr: false,
    loading: loadingLine(`the ${partInSentence(KNOW_PART_NAMES.manual)}`),
  }
);
const MapsTab = dynamic(
  part(() => import("./maps-tab").then((m) => m.MapsTab)),
  {
    ssr: false,
    loading: loadingLine(`the ${partInSentence(KNOW_PART_NAMES.map)}`),
  }
);
const JohariTab = dynamic(
  part(() => import("./johari-tab").then((m) => m.JohariTab)),
  {
    ssr: false,
    loading: loadingLine(`the ${KNOW_PART_HEADINGS.words}`),
  }
);
const GameTab = dynamic(
  part(() => import("./game-tab").then((m) => m.GameTab)),
  {
    ssr: false,
    loading: loadingLine(`the ${partInSentence(KNOW_PART_NAMES.facts)}`),
  }
);
const FillLinkPanel = dynamic(
  part(() => import("./fill-link").then((m) => m.FillLinkPanel)),
  {
    ssr: false,
  }
);
const ReplyImport = dynamic(
  part(() => import("./reply-import").then((m) => m.ReplyImport)),
  {
    ssr: false,
  }
);

const ws = () => useWorkspaceStore.getState();
const nowIso = () => new Date().toISOString();
const isTab = (v: string | null): v is KnowTab => (KNOW_TABS as readonly unknown[]).includes(v);

/** What would end: a game on everyone's phones, one on this screen, or a Johari tally. */
type Busy = "game" | "play" | "tally";

/** In this order: the first running one asks, and the others are named after it (`also`). */
const BUSY_ORDER: readonly Busy[] = ["game", "play", "tally"];

const BUSY_ASK: Record<
  Busy,
  { title: string; description: string; confirm: string; also: string }
> = {
  game: {
    title: "End the game for everyone?",
    description: "The game on everyone's phones ends now, and every phone hears that it ended.",
    confirm: "End the game",
    also: "The game on everyone's phones ends too.",
  },
  play: {
    title: "Stop the game?",
    description: "The score so far is lost.",
    confirm: "Stop the game",
    also: "The game on this screen stops too, and its score is lost.",
  },
  tally: {
    title: "Stop this round?",
    description: "The picks so far are dropped.",
    confirm: "Stop the round",
    also: "The Johari round stops too, and its picks so far are dropped.",
  },
};

/** The ask for what's running: the first one's question, then what else stops. */
function busyAsk(busy: readonly Busy[]) {
  const [lead, ...rest] = busy;
  const ask = BUSY_ASK[lead];
  return {
    title: ask.title,
    description: [ask.description, ...rest.map((b) => BUSY_ASK[b].also)].join(" "),
    confirm: ask.confirm,
  };
}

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
  /**
   * A `?tab=` / `?person=` link waiting for the workspace: the tab it asks
   * for, the person, and whether a found person opens their manual (no
   * `?tab=` given).
   */
  const [linked, setLinked] = useState<{
    tab: KnowTab | null;
    person: string | null;
    manuals: boolean;
  } | null>(null);
  const [gone, setGone] = useState(false);
  // What the tabs run, as they report it; the page never writes these for them.
  const [live, setLive] = useState<{ profileIds: readonly string[] } | null>(null);
  const [playing, setPlaying] = useState(false);
  const [tally, setTally] = useState(false);
  // How the page ends each of them on a confirmed ask.
  const endRoomRef = useRef<(() => Promise<void>) | null>(null);
  const stopPlayRef: KnowStopRef = useRef<(() => void) | null>(null);
  const stopTallyRef: KnowStopRef = useRef<(() => void) | null>(null);
  const [pending, setPending] = useState<{ busy: readonly Busy[]; go: () => void } | null>(null);
  const addRef = useRef<HTMLDivElement>(null);
  /** `profileId:part` already logged as `entries_saved` in this visit. */
  const savedParts = useRef(new Set<string>());

  const realCount = profiles.filter((p) => !isExampleId(p.id)).length;
  const example = hasExampleItems(profiles);
  const inGame = useMemo(() => new Set(live?.profileIds ?? []), [live]);
  /** The person the tabs show: the chosen one, or else the first here. */
  const shownId = profiles.some((p) => p.id === personId) ? personId : (profiles[0]?.id ?? null);
  const shownRef = useRef(shownId);
  useEffect(() => {
    shownRef.current = shownId;
  }, [shownId]);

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

  /**
   * Run `go`, or ask first when it would end something running: by default
   * any of a game on everyone's phones, one on this screen and a Johari
   * round; `only` narrows that (a person switch ends only the round). On
   * yes, each is stopped through its own handle (the tab reports it ended),
   * then `go` runs.
   */
  const guard = (go: () => void, only?: readonly Busy[]) => {
    const running = { game: live !== null, play: playing, tally };
    const busy = BUSY_ORDER.filter((b) => running[b] && (!only || only.includes(b)));
    if (busy.length > 0) setPending({ busy, go });
    else go();
  };
  /** Run `go`, asking first while a Johari round runs (it would end the round). */
  const guardRound = (go: () => void) => guard(go, ["tally"]);

  const openTab = useCallback((next: KnowTab) => {
    setTab(next);
    if (next === "game") setGameOpened(true);
  }, []);

  const choosePerson = useCallback((id: string) => {
    setPersonId(id);
    setGone(false);
  }, []);

  // Leaving the Johari tab mid-round drops its picks: ask first.
  const changeTab = (next: KnowTab) => {
    if (next === "johari") openTab(next);
    else guardRound(() => openTab(next));
  };

  /** Show another person in the tabs; mid-round that ends the round, so ask first. */
  const switchPerson = (id: string) => {
    if (id === personId) choosePerson(id);
    else guardRound(() => choosePerson(id));
  };

  /**
   * A round's subject is the person shown when it starts: hold it in
   * `personId` (the shown person may only be the first here), so a removal
   * meanwhile reads as one, not as a switch to whoever is first now.
   */
  const onTallyChange = useCallback((busy: boolean) => {
    setTally(busy);
    if (busy) setPersonId(shownRef.current);
  }, []);

  // A link only records what it asks for; the effect below applies it.
  const fromUrl = useCallback((params: URLSearchParams) => {
    const asked = params.get("tab");
    const person = params.get("person");
    if (asked !== null) dropSearchParam("tab");
    if (person !== null) dropSearchParam("person");
    if (asked === null && person === null) return;
    setLinked({ tab: isTab(asked) ? asked : null, person, manuals: asked === null });
  }, []);

  // A `?tab=` / `?person=` link once the workspace has loaded: the tab, the
  // person (their manual when no tab was asked for), or "Those entries were
  // removed." One that would end a Johari round (another tab or another
  // person) asks first, like a click.
  useEffect(() => {
    if (!hydrated || !linked) return;
    setLinked(null);
    let nextTab = linked.tab;
    let nextPerson: string | null = null;
    if (linked.person !== null) {
      if (profiles.some((p) => p.id === linked.person)) {
        nextPerson = linked.person;
        if (linked.manuals) nextTab = "manuals";
      } else {
        setGone(true);
      }
    }
    const go = () => {
      if (nextPerson !== null) choosePerson(nextPerson);
      if (nextTab !== null) openTab(nextTab);
    };
    const endsRound =
      tally &&
      ((nextTab !== null && nextTab !== "johari") ||
        (nextPerson !== null && nextPerson !== personId));
    if (endsRound) setPending({ busy: ["tally"], go });
    else go();
  }, [hydrated, linked, profiles, tally, personId, choosePerson, openTab]);

  const addPerson = (values: PersonValues) => {
    const p = newKnowProfile(values, newKnowProfileId(), nowIso());
    ws().upsertKnowProfile(p);
    log(KNOW_EACH_OTHER_ACTIONS.PERSON_ADDED, { people: realCount + 1 });
    // Mid-round the round keeps its subject: the new person is added, not shown.
    if (!tally) choosePerson(p.id);
    announce(`Added ${p.name}.`);
  };

  /** "Not yet in"'s Add: why they can't be added (the card shows it), or null once added. */
  const addMember = (m: TeamMember): string | null => {
    const checked = checkPerson(m.name, profiles, roster);
    if (!checked.ok) return checked.text;
    addPerson(checked.values);
    return null;
  };

  /**
   * A reply's new person (the fill-in part): written as the add form writes,
   * with the Team page's spelling and member id when the name is there (so
   * "People who left" can find them later), then announced and shown.
   */
  const addFromReply = (p: KnowProfile): string | null => {
    const checked = checkPerson(p.name, profiles, roster);
    if (!checked.ok) return checked.text;
    // The member id comes from the roster match only, never from the reply.
    const row = readKnowProfile({
      ...p,
      name: checked.values.name,
      memberId: checked.values.memberId,
    });
    if (!row) return KNOW_GONE;
    if (!fitsKnowRow(row)) return KNOW_TOO_BIG;
    ws().upsertKnowProfile(row);
    log(KNOW_EACH_OTHER_ACTIONS.PERSON_ADDED, { people: realCount + 1 });
    if (!tally) choosePerson(row.id);
    announce(`Added ${row.name}.`);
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

  // Removing a Johari round's subject ends the round: ask first.
  const remove = (p: KnowProfile) => {
    if (inGame.has(p.id)) return;
    if (p.id === personId) guardRound(() => removeNow(p));
    else removeNow(p);
  };

  const removeNow = (p: KnowProfile) => {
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

  /** After the People panel's own ask, which says a Johari round stops too (`removeEveryoneAlso`). */
  const removeEveryone = () => {
    if (live) return;
    if (tally) stopTallyRef.current?.();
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

  // The example loads on click, so no visit downloads it otherwise.
  const loadExample = () =>
    guard(() => {
      void import("./example").then(({ buildExample }) => {
        for (const p of buildExample()) ws().upsertKnowProfile(p);
        choosePerson(exampleId("know-maya"));
      }, cantLoad("the example"));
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

  const ask = pending ? busyAsk(pending.busy) : null;

  return (
    <ToolPageWrapper
      toolId="know-each-other"
      title="Know Each Other"
      description={PAGE_DESCRIPTION}
      nextStep={{ preview: example }}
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

          {/* Both buttons on one row, as on the other tools; the export's note under it. */}
          <div className="space-y-1">
            <ActionRow className="mb-0">
              <AiPromptGenerator config={promptConfig} />
              <ExportButton filename="know-each-other" markdown={markdown} />
            </ActionRow>
            <p className="text-xs text-sub sm:ml-auto sm:max-w-md sm:text-right">
              {KNOW_EXPORT_NOTE}
            </p>
          </div>

          {profiles.length === 0 && (
            <EmptyState
              picture={AMR_KNOW_EACH_OTHER}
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
            removeEveryoneAlso={tally ? BUSY_ASK.tally.also : null}
            onOpen={(p, next) => {
              // Another person and another tab: mid-round, nothing changes until the yes.
              const go = () => {
                choosePerson(p.id);
                openTab(next);
              };
              guardRound(go);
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
                onPersonChange={switchPerson}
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
                onPersonChange={switchPerson}
                handle={handle}
                onLog={onTabLog}
              />
            </TabsContent>
            <TabsContent value="johari" className="mt-4">
              <JohariTab
                profiles={profiles}
                personId={personId}
                onPersonChange={switchPerson}
                settings={settings}
                handle={handle}
                onTallyChange={onTallyChange}
                stopTallyRef={stopTallyRef}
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
                  stopPlayRef={stopPlayRef}
                />
              )}
            </TabsContent>
          </Tabs>

          <ConfirmDialog
            open={pending !== null}
            onOpenChange={(open) => {
              if (!open) setPending(null);
            }}
            title={ask?.title ?? ""}
            description={ask?.description}
            confirmLabel={ask?.confirm ?? "End it"}
            cancelLabel="Keep going"
            onConfirm={() => {
              if (!pending) return;
              const { busy, go } = pending;
              // Stop what the ask named, through each tab's own handle: the
              // tab then reports that it ended. Then go on.
              if (busy.includes("play")) stopPlayRef.current?.();
              if (busy.includes("tally")) stopTallyRef.current?.();
              const end = busy.includes("game") ? endRoomRef.current : null;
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
