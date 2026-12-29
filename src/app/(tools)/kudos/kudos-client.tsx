"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "@/components/motion/transition-link";
import { Check, MessageSquarePlus, Settings, Sparkles, Tv, Wifi, WifiOff } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ExportButton } from "@/components/shared/export-button";
import { EmptyState } from "@/components/shared/empty-state";
import { SessionShareButton } from "@/components/collab/session-share-button";
import { useAnnounce } from "@/components/a11y/live-announcer";
import {
  ExampleNotice,
  LoadExampleButton,
  hasExampleItems,
  isExampleId,
} from "@/components/tool-frame/example-data";
import { Button } from "@/components/ui/button";
import { getHandoffRoute } from "@/lib/handoffs/registry";
import { lastDaysWindow, notThanked, sprintWindow, RECENT_DAYS } from "@/lib/kudos/recognition";
import { screenShownPayload } from "@/lib/kudos/screen";
import { RETRO_CURRENT_ID } from "@/lib/retro/board";
import { useSelectedSprint } from "@/lib/sprints/use-selected-sprint";
import { toast } from "@/lib/utils/toast";
import { undoable } from "@/lib/utils/undoable";
import { kudosCardText, kudosOnBoard, KUDOS_TOOL } from "@/app/(tools)/retro/kudos";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { useAuthOptional } from "@/lib/auth/auth-provider";
import { useOwnerState } from "@/lib/auth/use-is-owner";
import { isRealtimeAvailable } from "@/lib/realtime/supabase-client";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { useHistoryStore } from "@/lib/history/history-store";
import { KUDOS_ACTIONS } from "@/lib/history/event-actions";
import { emit } from "@/lib/sonification/emit";
import { OnSearchParams } from "@/components/shared/on-search-params";
import { part } from "@/components/shared/page-part";
import { useToday } from "@/hooks/use-today";
import { parseEp } from "@/lib/comics/entry";
import { cardImage, cardImageName, downloadBlob } from "@/lib/kudos/card-image";
import { episodeCard } from "@/lib/kudos/print-cards";
import { generateKudosPrompts } from "@/lib/ai-prompts/kudos";
import { usePredictedDefault } from "@/lib/predictions/use-predicted-default";
import {
  analyseSentiment,
  detectDuplicate,
  computeFairness,
  installFairnessInvalidator,
  primeRecipientSuggestion,
  type FairnessResult,
} from "@/lib/kudos/llm";
import { dispatch as dispatchGamification } from "@/lib/gamification/engine";
import { recordOutcome } from "@/lib/gamification/ledger";
import { AMR_WELL_PLAYED } from "@/lib/mascot/pictures/well-played";
import { useKudosSettingsStore } from "@/lib/stores/kudos-settings-store";
import type { Kudos, Workspace } from "@/lib/stores/workspace-types";
import { KudosForm, type RecipientOption } from "./components/kudos-form";
import { KudosWall } from "./components/kudos-wall";
import { KudosBeacon } from "./components/kudos-beacon";
import { KudosSettings } from "./components/kudos-settings";
import { KudosReceived } from "./components/kudos-received";
import { KudosHowTo } from "./components/kudos-how-to";
import { useKudosRoom, useOwnerKudosRoomKey } from "./use-kudos-room";
import { useKudosReactions } from "./use-kudos-reactions";
import { KUDOS_ENTITY_ID, KUDOS_TOOL_ID } from "./types";
import { EXAMPLE_ROSTER, buildExample } from "./example";
import { kudosCsv, kudosToMarkdown } from "./markdown";
import { NotThankedSection, type WindowMode } from "./not-thanked-section";

// The owner's screen (its picker and the wall view) loads on the first
// click of Show on a screen: visitors never download it.
const KudosScreen = dynamic(
  part(() => import("./components/kudos-screen").then((m) => m.KudosScreen)),
  {
    ssr: false,
  }
);

/**
 * Owner-side Kudos client.
 *
 * Owns the realtime room (host=true). State source-of-truth lives in
 * `useKudosRoom` which reads from the workspace store; we never touch
 * `s.kudos` directly here so the persistence mode (workspace vs
 * ephemeral) stays the hook's concern.
 *
 * The recipient picker shows squad profiles + workspace team members
 * + free-text. Squad profiles are fetched on mount across ALL of the
 * owner's squads via `/api/squads` + `/api/squads/[id]/profiles`.
 *
 * Visitors (anyone but the verified owner) get the same wall, kept in
 * this browser: no squad fetch, no realtime room, no reaction POSTs.
 */
interface SquadOption {
  id: string;
  name: string;
}
interface ProfileSummary {
  id: string;
  displayName: string;
  color?: string;
}

export function KudosClient() {
  const auth = useAuthOptional();
  const { isOwner, settled: authSettled } = useOwnerState();

  // Per-field selectors — using a literal object in the selector body
  // defeats `useShallow` (the object is reference-inequal every call).
  // Subscribing to each field individually means we only re-render
  // when a field we actually read changes.
  const teamMembers = useWorkspaceStore((s) => s.teamMembers ?? EMPTY_TEAM_MEMBERS);
  const sprints = useWorkspaceStore((s) => s.sprints ?? EMPTY_SPRINTS);
  const stories = useWorkspaceStore((s) => s.stories ?? EMPTY_STORIES);
  const impediments = useWorkspaceStore((s) => s.impediments ?? EMPTY_IMPEDIMENTS);
  const risks = useWorkspaceStore((s) => s.risks ?? EMPTY_RISKS);
  const okrs = useWorkspaceStore((s) => s.okrs ?? EMPTY_OKRS);
  const decisions = useWorkspaceStore((s) => s.decisions ?? EMPTY_DECISIONS);
  const techDebt = useWorkspaceStore((s) => s.techDebt ?? EMPTY_TECH_DEBT);
  const maturityLevel = useWorkspaceStore((s) => s.maturityLevel);
  const teamName = useWorkspaceStore((s) => s.teamName);

  // Owner mode: persist via the workspace store (single source of
  // truth across reloads). The realtime channel is scoped by a room key
  // the server derives from the owner's id, so different workspaces don't
  // share it and nobody can guess it from the (non-secret) owner id.
  const ownerId = isOwner ? (auth?.user?.id ?? null) : null;
  const kudosRoomKey = useOwnerKudosRoomKey(ownerId);
  const room = useKudosRoom({
    isHost: true,
    roomKey: kudosRoomKey,
    persistence: "workspace",
    role: "editor",
  });
  const { log } = useHistoryLogger(KUDOS_TOOL_ID);

  // Sender identity for the form: display name, else the account's full
  // name, else a label (owner only: a visitor isn't the "Workspace owner").
  // A blank display_name falls through rather than signing as "". Never the
  // email address, whose local part used to be used: the name travels with
  // every kudos on the shared channel.
  const metaName =
    typeof auth?.user?.user_metadata === "object" && auth?.user?.user_metadata
      ? ((auth.user.user_metadata as Record<string, unknown>).full_name as string | undefined)
      : undefined;
  const fromName = isOwner ? auth?.profile?.display_name || metaName || "Workspace owner" : "";
  // A visitor types their own name; it lives only in this component.
  const [visitorName, setVisitorName] = useState("");
  const senderName = isOwner ? fromName : visitorName;

  // Fetch squad profiles across every squad the owner has. Each squad
  // gives its members; we aggregate + dedup by profile id so a person
  // who appears in multiple squads is offered once. Squads are owner-only
  // (the API 401s for visitors), and a sign-out drops the owner's list.
  const [squadProfiles, setSquadProfiles] = useState<ProfileSummary[]>([]);
  useEffect(() => {
    if (!isOwner) {
      setSquadProfiles((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const sqRes = await fetch("/api/squads");
        if (!sqRes.ok) return;
        const sqJson = (await sqRes.json()) as { squads?: SquadOption[] };
        const squads = Array.isArray(sqJson.squads) ? sqJson.squads : [];
        const perSquad = await Promise.all(
          squads.map(async (s) => {
            try {
              const r = await fetch(`/api/squads/${s.id}/profiles`);
              if (!r.ok) return [];
              const j = (await r.json()) as { profiles?: ProfileSummary[] };
              return Array.isArray(j.profiles) ? j.profiles : [];
            } catch {
              return [];
            }
          })
        );
        if (cancelled) return;
        const seen = new Set<string>();
        const flat: ProfileSummary[] = [];
        for (const list of perSquad) {
          for (const p of list) {
            if (seen.has(p.id)) continue;
            seen.add(p.id);
            flat.push(p);
          }
        }
        setSquadProfiles(flat);
      } catch {
        /* leave squad recipients empty — team-members + free-text remain */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOwner]);

  const recipients = useMemo<RecipientOption[]>(() => {
    const out: RecipientOption[] = [];
    for (const p of squadProfiles) {
      out.push({
        id: `squad:${p.id}`,
        displayName: p.displayName,
        profileId: p.id,
        source: "squad",
      });
    }
    for (const m of teamMembers) {
      // The member id rides on the kudos (toMemberId): a rename on the
      // Team page then still counts it for the same person.
      out.push({ id: `team:${m.id}`, displayName: m.name, memberId: m.id, source: "team" });
    }
    return out;
  }, [squadProfiles, teamMembers]);

  // Example kudos sit on the wall for a first look but are nobody's
  // recognition: the AI helpers and the sent-to-cloud paths never see them.
  const ownKudos = useMemo(() => room.kudos.filter((k) => !isExampleId(k.id)), [room.kudos]);
  const preview = hasExampleItems(room.kudos);

  // Memoise the Workspace shape for AI-prompt generation. The deps
  // are all stable references (the workspace-store selectors return
  // the same identity across renders when the field hasn't changed),
  // so this only rebuilds when a relevant field actually shifts.
  const workspace = useMemo<Workspace>(
    () => ({
      teamMembers,
      sprints,
      stories,
      impediments,
      risks,
      okrs,
      decisions,
      techDebt,
      maturityLevel,
      teamName,
    }),
    [
      teamMembers,
      sprints,
      stories,
      impediments,
      risks,
      okrs,
      decisions,
      techDebt,
      maturityLevel,
      teamName,
    ]
  );

  // ── Phase 3: LLM intelligence wiring ─────────────────────────────────
  //
  // Owner-only. Guests never run any of this — they don't have the
  // history context (RLS limits what they see) and they're not the
  // audience for the fairness-driven nudges anyway.
  //
  // Install the cache invalidator once on mount so a fresh kudos.sent
  // signal flushes the fairness cache; the next consumer recomputes.
  useEffect(() => {
    const uninstall = installFairnessInvalidator();
    return uninstall;
  }, []);

  // Compute fairness in the background. Input is redacted (no message
  // bodies); the helper caches for 1 h and is invalidated by the
  // installer above when a new kudos lands. We keep the result in
  // state so the inline hint above the form re-renders when it lands.
  const [fairness, setFairness] = useState<FairnessResult | null>(null);
  const recentKudos = ownKudos;
  const events = useHistoryStore((s) => s.events);
  // Phase 5 — device-local "Fairness suggestions" toggle. Subscribed
  // (not read via getState) because flipping it must re-run this effect.
  const aiFairness = useKudosSettingsStore((s) => s.aiFairness);
  useEffect(() => {
    // Feature off → no redacted recognition history leaves the device,
    // and any hint already on screen is dropped.
    if (!aiFairness) {
      setFairness(null);
      return;
    }
    if (squadProfiles.length === 0) return;
    const controller = new AbortController();
    const now = Date.now();
    const thirtyDaysMs = 30 * 86_400_000;
    const fourteenDaysMs = 14 * 86_400_000;
    // Redacted projection — fairness MUST NOT see message bodies.
    const recentKudosRedacted = recentKudos
      .filter((k) => {
        const t = Date.parse(k.sentAt);
        if (!Number.isFinite(t)) return false;
        return now - t <= thirtyDaysMs;
      })
      .filter((k) => !!k.toProfileId)
      .map((k) => ({
        toProfileId: k.toProfileId!,
        fromProfileId: k.fromProfileId,
        theme: typeof k.theme === "string" ? k.theme : k.theme.id,
        sentAt: k.sentAt,
        messageLength: k.message.length,
      }));
    // Activity signals — impediment.resolved, story status changes,
    // decision.recorded. Coarse: kind + actor + at.
    const recentSignals = events
      .filter((e) => {
        const t = Date.parse(e.occurredAt);
        if (!Number.isFinite(t)) return false;
        return now - t <= fourteenDaysMs;
      })
      .filter((e) => {
        return (
          (e.toolId === "impediments" && e.action.includes("resolve")) ||
          (e.toolId === "stories" && e.action.includes("status")) ||
          (e.toolId === "decision-log" && e.action.includes("record"))
        );
      })
      .map((e) => ({
        kind: `${e.toolId}.${e.action}`,
        profileId: e.squadProfileId ?? undefined,
        at: e.occurredAt,
      }));

    void (async () => {
      const result = await computeFairness(
        {
          squadProfiles: squadProfiles.map((p) => ({ id: p.id, displayName: p.displayName })),
          recentKudos: recentKudosRedacted,
          recentSignals,
        },
        controller.signal
      );
      if (controller.signal.aborted) return;
      setFairness(result);
    })();
    return () => {
      controller.abort();
    };
  }, [squadProfiles, recentKudos, events, aiFairness]);

  // Prime the LLM-based recipient suggestion. Populates the cache the
  // predictor reads from — once it lands `usePredictedDefault` returns
  // the top suggestion and the form pre-fills the To select.
  useEffect(() => {
    if (squadProfiles.length === 0) return;
    const controller = new AbortController();
    const sevenDaysMs = 7 * 86_400_000;
    const now = Date.now();
    const redactedEvents = events
      .filter((e) => {
        const t = Date.parse(e.occurredAt);
        return Number.isFinite(t) && now - t <= sevenDaysMs;
      })
      .slice(-80)
      .map((e) => ({
        id: e.id,
        toolId: e.toolId,
        action: e.action,
        // Payload summary kept terse on purpose — values vary by tool
        // and we don't want to ship arbitrary user data into the prompt.
        payloadSummary: Object.keys(e.payload).slice(0, 4).join(", "),
        occurredAt: e.occurredAt,
        squadProfileId: e.squadProfileId,
      }));
    void primeRecipientSuggestion(
      {
        recentHistoryEvents: redactedEvents,
        squadProfiles: squadProfiles.map((p) => ({ id: p.id, displayName: p.displayName })),
      },
      controller.signal
    );
    return () => {
      controller.abort();
    };
  }, [squadProfiles, events]);

  // Pull the predicted recipient via the registry. The predictor reads
  // from the cache primed above; before the LLM lands it returns
  // `confidence: "none"` and we ignore the value.
  const predicted = usePredictedDefault<string>("kudos", "recipient", "");
  const predictedRecipientId =
    predicted.confidence !== "none" && predicted.value ? predicted.value : undefined;

  // Find the first under-recognized teammate that matches a recipient
  // we can actually pick — drops phantom ids the model produced for
  // people who aren't in the form's recipient list (race against a
  // squad-profile refresh).
  const fairnessHintTarget = useMemo(() => {
    if (!fairness || fairness.underRecognised.length === 0) return null;
    for (const u of fairness.underRecognised) {
      const opt = recipients.find((r) => r.profileId === u.profileId);
      if (opt) return { opt, suggestion: u };
    }
    return null;
  }, [fairness, recipients]);

  // The prompts name the people the check found, as the beacon's list does.
  const promptConfig = useMemo(() => {
    const names = (fairness?.underRecognised ?? []).flatMap(
      (u) => recipients.find((r) => r.profileId === u.profileId)?.displayName ?? []
    );
    return { toolName: "Kudos", prompts: generateKudosPrompts(workspace, names) };
  }, [workspace, fairness, recipients]);

  // Map the fairness target to its score so we can stamp
  // `fairnessScoreAtSend` when the sender picks an under-recognized
  // recipient (a click on the hint button, or a manual pick of the
  // same person before the hint disappears).
  const fairnessScoreByProfileId = useMemo(() => {
    const m = new Map<string, number>();
    if (fairness) {
      for (const u of fairness.underRecognised) m.set(u.profileId, u.score);
    }
    return m;
  }, [fairness]);

  // The hint button stamps the recipient and emits the gamification
  // event with the `suggested: true` meta flag so the `fair-witness`
  // achievement unlocks. `emit()` doesn't accept a meta arg, so we
  // dispatch the canonical event name directly into the engine.
  //
  // `forcedRecipient` is passed to the form as `{id, token}`. Bumping
  // the token (monotonic) signals the form to override its one-shot
  // latch and snap the picker to the hinted recipient.
  const [forcedRecipient, setForcedRecipient] = useState<{ id: string; token: number } | null>(
    null
  );
  const handleFairnessPick = useCallback((opt: RecipientOption) => {
    setForcedRecipient((prev) => ({ id: opt.id, token: (prev?.token ?? 0) + 1 }));
    dispatchGamification({
      name: "tool:kudos:llm-suggested-pick",
      meta: { suggested: true, profileId: opt.profileId },
    });
  }, []);

  // Slot rendered above the compose form. Owner-only.
  const fairnessHintSlot = fairnessHintTarget ? (
    <div className="flex flex-wrap items-start gap-3 rounded-lg border border-accent/40 bg-accent/5 px-4 py-3">
      <Sparkles className="h-4 w-4 text-accent shrink-0 mt-0.5" aria-hidden="true" />
      <div className="min-w-0 flex-1 basis-36">
        <p className="text-sm text-text">
          <span className="font-semibold">{fairnessHintTarget.opt.displayName}</span>{" "}
          <span className="text-sub">
            {fairnessHintTarget.suggestion.reason || "looks under-recognized this month"}
          </span>
          {" — recognize them?"}
        </p>
      </div>
      <Button
        type="button"
        size="sm"
        onClick={() => handleFairnessPick(fairnessHintTarget.opt)}
        className="ml-auto h-auto max-w-full whitespace-normal bg-accent py-1.5 text-left font-semibold text-bg [overflow-wrap:anywhere] hover:bg-accent/80 md-fine:h-auto"
      >
        Send to {fairnessHintTarget.opt.displayName.split(/\s+/)[0]}
      </Button>
    </div>
  ) : null;

  const handleSubmit = async (kudos: Kudos, { keep }: { keep: boolean }) => {
    // A visitor's kudos leaves as its link and image (the form shows them).
    // Nothing is kept, not even in the history, unless they kept a copy.
    if (!keep) {
      emit("kudos", "sent");
      return;
    }
    // Phase 3 — sentiment + dedup BEFORE the room send so the stamped
    // values ride along with the optimistic write + broadcast. Both
    // helpers return null on any failure (no key, network, parse) so
    // missing AI never blocks the send.
    const recentForPair = ownKudos.filter(
      (k) =>
        k.toProfileId &&
        kudos.toProfileId &&
        k.toProfileId === kudos.toProfileId &&
        k.fromProfileId === kudos.fromProfileId
    );
    // Phase 5 — honour the device-local AI toggles. Read via getState so
    // the handler isn't re-created on every settings change; a disabled
    // feature resolves to `null`, which is the same value both helpers
    // return when there's no BYOK key, so everything downstream already
    // copes. Without this gate the message body was shipped to the
    // user's LLM provider even with the switches off.
    const { aiSentiment, aiDedup } = useKudosSettingsStore.getState();
    const [sentiment, dup] = await Promise.all([
      aiSentiment ? analyseSentiment({ message: kudos.message, theme: kudos.theme }) : null,
      aiDedup ? detectDuplicate({ candidate: kudos, recent: recentForPair }) : null,
    ]);
    const stamped: Kudos = { ...kudos };
    if (sentiment) stamped.sentiment = sentiment;
    if (dup?.isDup && dup.dupId) {
      // The first card's id is the group key, so the wall stacks this card
      // with it. A match that is a repeat itself hands on its own group:
      // its id would start a second stack.
      const matched = recentForPair.find((k) => k.id === dup.dupId);
      stamped.llmDedupGroup = matched?.llmDedupGroup ?? dup.dupId;
    }
    // Stamp fairness score at send time if the recipient was flagged.
    // Frozen on send so the audit log captures the signal that prompted
    // the sender, not its drift afterwards.
    if (kudos.toProfileId) {
      const score = fairnessScoreByProfileId.get(kudos.toProfileId);
      if (typeof score === "number") {
        stamped.fairnessScoreAtSend = score;
      }
    }

    room.sendKudos(stamped);
    log(KUDOS_ACTIONS.KUDOS_SENT, {
      kudosId: stamped.id,
      theme: typeof stamped.theme === "string" ? stamped.theme : stamped.theme.id,
      // A visitor's history keeps no names: the card is between them and its recipient.
      ...(isOwner ? { toName: stamped.toName } : {}),
      toProfileId: stamped.toProfileId,
      fromProfileId: stamped.fromProfileId,
      messageWords: stamped.message.split(/\s+/).filter(Boolean).length,
    });
    // Phase 2 — fan out to sonification + haptics + gamification. The
    // emit module already routes by tool id; the signal-bridge emits
    // `kudos.sent` on the workspace-store add so the cloud-sync layer
    // independently picks it up.
    emit("kudos", "sent");
    // XP only for a card that was kept, once per card. A recipient the
    // fairness hint flagged (stamped above) earns the suggested bonus.
    recordOutcome("kudos-sent", {
      key: `kudos:${stamped.id}`,
      meta: { suggested: typeof stamped.fairnessScoreAtSend === "number" },
    });
  };

  const [settingsOpen, setSettingsOpen] = useState(false);
  // Show on a screen: the owner's only. The picker mounts on the first click
  // and stays, so its screen can outlive the dialog; the picks are its own.
  const [screenLoaded, setScreenLoaded] = useState(false);
  const [screenPicker, setScreenPicker] = useState(false);
  const screenButtonRef = useRef<HTMLButtonElement>(null);
  const openScreenPicker = () => {
    setScreenLoaded(true);
    setScreenPicker(true);
  };
  // Subscribed: this one gates render, so it must re-render on change.
  const beaconAmbient = useKudosSettingsStore((s) => s.beaconAmbient);
  const { addReaction } = useKudosReactions();

  // Reply path piggybacks on the same realtime room — a reply is just
  // a Kudos with `replyTo` set. The wall builds the reply object; we
  // only forward to `room.sendKudos` and log it as a thread reply.
  const handleSendReply = async (reply: Kudos) => {
    room.sendKudos(reply);
    log(KUDOS_ACTIONS.KUDOS_REPLIED, {
      kudosId: reply.id,
      replyTo: reply.replyTo,
      toProfileId: reply.toProfileId,
    });
  };

  // On white, like the printed cards, whatever the page's theme. The form
  // doesn't wait on this, so a failure is said here, not left unhandled.
  const handleDownload = async (kudos: Kudos, el: HTMLDivElement) => {
    try {
      downloadBlob(await cardImage(el), cardImageName(kudos.toName));
    } catch {
      toast.error("Couldn't make the card image. Try again.");
    }
  };

  // /kudos?ep=NN opens on that book episode's printed card. A new episode in
  // the address (a client navigation) picks again; the counter tidying `src`
  // away leaves the same episode, which doesn't.
  const [initialEpisode, setInitialEpisode] = useState<{ ep: number; token: number }>();
  const onSearch = useCallback((params: URLSearchParams) => {
    const ep = parseEp(params.getAll("ep"));
    if (ep === null || !episodeCard(ep)) return;
    setInitialEpisode((prev) => (prev?.ep === ep ? prev : { ep, token: (prev?.token ?? 0) + 1 }));
  }, []);

  // "Send your own" from a received card: on to the form's To field (the
  // card picker, above it, can hold a select of its own).
  const composeRef = useRef<HTMLDivElement>(null);
  const focusCompose = () => {
    composeRef.current
      ?.querySelector<HTMLElement>("[data-kudos-to] input, [data-kudos-to] select")
      ?.focus();
  };

  // ── Not thanked yet ─────────────────────────────────────────────────
  //
  // Who no kudos has reached, over the sprint picked here (shared with the
  // sprint tools), the last 30 days, or all time. The window starts on
  // the sprint when one has dates, else the last 30 days, until a choice.
  // Names only, for the owner: nothing here counts or ranks kudos.
  const announce = useAnnounce();
  const today = useToday();
  const {
    sprints: sprintsNewest,
    selected: selectedSprint,
    select: selectSprint,
  } = useSelectedSprint();
  const datedSprints = useMemo(
    () => sprintsNewest.filter((s) => sprintWindow(s) !== null),
    [sprintsNewest]
  );
  const [windowChoice, setWindowChoice] = useState<WindowMode | null>(null);
  const selectedWindow = selectedSprint ? sprintWindow(selectedSprint) : null;
  const windowMode: WindowMode = windowChoice ?? (selectedWindow ? "sprint" : "recent");
  const sprintShown = windowMode === "sprint" && selectedSprint && selectedWindow;
  const recognitionWindow = sprintShown
    ? selectedWindow
    : windowMode === "all"
      ? null
      : lastDaysWindow(today);
  const windowLabel = sprintShown
    ? `in ${selectedSprint.name}`
    : windowMode === "all"
      ? "so far"
      : `in the last ${RECENT_DAYS} days`;
  const sprintNote =
    windowMode === "sprint" && !sprintShown
      ? `${selectedSprint ? `${selectedSprint.name} has no dates, so` : "No sprint picked:"} showing the last ${RECENT_DAYS} days. Pick a sprint with dates.`
      : undefined;

  // The panel is the owner's: a visitor's page neither shows it nor puts it
  // in the Markdown. While the example is shown the panel reads it (and its
  // own team), so the list has someone in it; the export stays yours.
  const showNotThanked = authSettled && isOwner;
  const roster = teamMembers;
  // At most 500 kudos (the store's cap): cheap enough to read each render.
  const ownNotThanked = notThanked(room.kudos, roster, recognitionWindow);
  const shownNotThanked = preview
    ? notThanked(
        room.kudos.filter((k) => isExampleId(k.id)),
        EXAMPLE_ROSTER,
        recognitionWindow,
        { includeExamples: true }
      )
    : ownNotThanked;
  const markdown = kudosToMarkdown(room.kudos, ownNotThanked, {
    windowLabel,
    rosterSize: showNotThanked ? roster.length : 0,
  });
  const wallRef = useRef<HTMLDivElement>(null);

  const recipientFor = (memberId: string) => recipients.find((r) => r.memberId === memberId);
  const sendTo = (memberId: string) => {
    const option = recipientFor(memberId);
    if (!option) return;
    setForcedRecipient((prev) => ({ id: option.id, token: (prev?.token ?? 0) + 1 }));
    announce(`Recipient set to ${option.displayName}`);
  };

  // ── Example ─────────────────────────────────────────────────────────
  //
  // Loaded through upsertKudos, never the room: example rows are skipped by
  // the signal bridge, cloud sync, backfill and the host snapshot, so
  // nothing is posted, broadcast or awarded XP.
  const loadExample = () => {
    const { upsertKudos } = useWorkspaceStore.getState();
    for (const k of buildExample()) upsertKudos(k);
    setWindowChoice("recent");
    announce("Loaded an example kudos wall");
  };
  const clearExample = () => {
    const rows = (useWorkspaceStore.getState().kudos ?? []).filter((k) => isExampleId(k.id));
    undoable({
      label: "Cleared the example",
      apply: () => {
        const { removeKudos } = useWorkspaceStore.getState();
        for (const k of rows) removeKudos(k.id);
      },
      revert: () => {
        const { upsertKudos } = useWorkspaceStore.getState();
        for (const k of rows) upsertKudos(k);
      },
    });
    setWindowChoice(null);
  };

  // ── Retro appreciations ─────────────────────────────────────────────
  //
  // A kudos goes to the current retro as an appreciation card, the same
  // card Retro's "Kudos from the sprint" adds (text and sourceRef), so it
  // is never on the board twice. "On the retro board" is read from the
  // board itself, not stored on the kudos.
  const retroBoards = useWorkspaceStore((s) => s.retroBoards);
  const onRetroBoard = useMemo(
    () => kudosOnBoard(retroBoards?.find((b) => b.id === RETRO_CURRENT_ID)?.cards ?? []),
    [retroBoards]
  );
  const addToRetro = (k: Kudos) => {
    if (isExampleId(k.id) || k.replyTo || onRetroBoard.has(k.id)) return;
    const route = getHandoffRoute("retro-topic");
    const title = kudosCardText(k);
    let cardId: string | null = null;
    undoable({
      label: route.doneLabel,
      description: `“${title}”`,
      apply: () => {
        cardId = route.send({
          title,
          tone: "appreciation",
          sourceRef: { tool: KUDOS_TOOL, id: k.id },
        });
      },
      revert: () => {
        if (cardId) route.remove(cardId);
      },
    });
    announce(`Added the kudos for ${k.toName} to the retro`);
  };
  const retroAction = (k: Kudos) => {
    // A reply whose kudos was removed shows as a card of its own, but it is
    // still a reply: not an appreciation for the retro.
    if (isExampleId(k.id) || k.replyTo) return null;
    if (onRetroBoard.has(k.id)) {
      return (
        <Link
          href="/retro"
          className="inline-flex min-h-8 items-center gap-1 rounded px-1 text-xs text-success hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
          On the retro board
        </Link>
      );
    }
    return (
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="gap-1 text-sub hover:text-text"
        aria-label={`Add the kudos for ${k.toName} to the retro`}
        onClick={() => addToRetro(k)}
      >
        <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
        Add to retro
      </Button>
    );
  };

  return (
    <ToolPageWrapper
      toolId={KUDOS_TOOL_ID}
      title="Kudos Wall"
      description={
        isOwner
          ? "Send Agile at Work kudos cards to your team, see who hasn't been thanked yet, and bring them to the retro. Live across your squad; downloadable as an image."
          : "Thank a colleague with an Agile at Work kudos card, and send it as a link or an image. Nothing is saved unless you keep a copy in this browser."
      }
      category="Outcomes & Pulse"
      nextStep={{ preview }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-2 text-xs">
          {/* Nothing until auth settles, so the owner doesn't see the
              visitor label flash on load. */}
          {!authSettled ? null : !isOwner ? (
            <span className="inline-flex items-center gap-1.5 text-sub">
              <WifiOff className="h-3 w-3" aria-hidden="true" />
              Private: nothing is saved unless you keep a copy
            </span>
          ) : room.isLocalOnly ? (
            <span className="inline-flex items-center gap-1.5 text-warning">
              <WifiOff className="h-3 w-3" aria-hidden="true" />
              {isRealtimeAvailable()
                ? "Local-only"
                : "Local-only — set Supabase env vars to share live"}
            </span>
          ) : room.isConnected ? (
            <span className="inline-flex items-center gap-1.5 text-success">
              <Wifi className="h-3 w-3" aria-hidden="true" />
              Live
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-sub">Connecting…</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AiPromptGenerator config={promptConfig} />
          <ExportButton
            filename="kudos-wall"
            markdown={markdown}
            clipboardText={markdown}
            csvData={kudosCsv(room.kudos)}
            jsonData={ownKudos}
            targetRef={wallRef}
          />
          {authSettled && isOwner && (
            <Button
              ref={screenButtonRef}
              type="button"
              variant="outline"
              size="sm"
              onClick={openScreenPicker}
              className="border-border text-sub hover:text-text gap-1.5"
            >
              <Tv className="h-4 w-4" aria-hidden="true" />
              Show on a screen
            </Button>
          )}
          <SessionShareButton
            toolId={KUDOS_TOOL_ID}
            entityId={KUDOS_ENTITY_ID}
            label="Invite squad"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setSettingsOpen(true)}
            className="border-border text-sub hover:text-text gap-1.5"
            aria-label="Open kudos settings"
          >
            <Settings className="h-4 w-4" aria-hidden="true" />
            Settings
          </Button>
        </div>
      </div>

      {preview && (
        <div>
          <ExampleNotice onClear={clearExample} />
          <p className="-mt-2 mb-4 text-xs text-sub">
            Example: a checkout team&apos;s last three weeks. It stays on this wall (and in your
            saved workspace) until you press Clear example, but it is never posted, shared with the
            room or sent to the retro, the Markdown, CSV and JSON exports leave it out, and your
            Team page stays as it is.
          </p>
        </div>
      )}

      <OnSearchParams onChange={onSearch} />
      <KudosReceived onSendYourOwn={focusCompose} />

      <div className="@container">
        <div className="grid gap-6 @[52rem]:grid-cols-[minmax(0,1fr)_360px]">
          <div ref={composeRef} className="min-w-0">
            <KudosForm
              defaultFromName={senderName}
              fromPlaceholder={isOwner ? undefined : "Your name"}
              onFromNameChange={isOwner ? undefined : setVisitorName}
              recipients={recipients}
              rosterRecipients
              plainRecipient={!isOwner}
              delivery={isOwner ? "room" : "link"}
              initialEpisode={initialEpisode}
              onSubmit={handleSubmit}
              onDownload={handleDownload}
              predictedRecipientId={predictedRecipientId}
              fairnessHintSlot={fairnessHintSlot}
              forcedRecipient={forcedRecipient ?? undefined}
            />
          </div>
          <div className="flex min-w-0 flex-col gap-2">
            <h2 className="text-sm font-semibold text-text">Recent kudos</h2>
            {room.kudos.length === 0 ? (
              <EmptyState
                picture={AMR_WELL_PLAYED}
                icon={Sparkles}
                action={<LoadExampleButton onLoad={loadExample} />}
              >
                No kudos yet. Send the first one with the form;{" "}
                {isOwner
                  ? "it appears here for everyone in the session."
                  : "keep a copy in this browser and it appears here, for you only."}
              </EmptyState>
            ) : (
              <div ref={wallRef}>
                <KudosWall
                  kudos={room.kudos}
                  viewerProfileId={ownerId ?? undefined}
                  onAddReaction={(id, emoji) => {
                    void addReaction(id, emoji);
                  }}
                  onSendReply={handleSendReply}
                  replyFromName={senderName.trim() || undefined}
                  cardActions={retroAction}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {showNotThanked && (
        <div className="mt-6">
          <NotThankedSection
            members={shownNotThanked}
            rosterSize={preview ? EXAMPLE_ROSTER.length : roster.length}
            windowLabel={windowLabel}
            mode={windowMode}
            onMode={setWindowChoice}
            sprints={datedSprints}
            selectedSprintId={selectedSprint?.id}
            onSelectSprint={selectSprint}
            sprintNote={sprintNote}
            onSendTo={preview ? undefined : sendTo}
            canSendTo={(memberId) => Boolean(recipientFor(memberId))}
          />
        </div>
      )}

      <div className="mt-6">
        <KudosHowTo isOwner={isOwner} />
      </div>

      <KudosSettings open={settingsOpen} onOpenChange={setSettingsOpen} />
      {screenLoaded && authSettled && isOwner && (
        <KudosScreen
          open={screenPicker}
          onOpenChange={setScreenPicker}
          kudos={room.kudos}
          sprintWindow={selectedWindow}
          onShown={(count, showFrom) =>
            log(KUDOS_ACTIONS.SCREEN_SHOWN, screenShownPayload(count, showFrom))
          }
          returnFocus={screenButtonRef}
        />
      )}
      {/* Ambient beacon — the settings dialog's "Ambient beacon" switch
          is the only thing that hides it; before this it rendered
          unconditionally and the toggle did nothing. */}
      {beaconAmbient && <KudosBeacon recipients={recipients} onSendTo={handleFairnessPick} />}
    </ToolPageWrapper>
  );
}

// Stable empty-array references — `s.field ?? []` allocates a new array
// on every selector call when the underlying field is undefined, which
// defeats Zustand's referential-equality short-circuit and causes
// re-renders on every unrelated store mutation.
const EMPTY_TEAM_MEMBERS: Workspace["teamMembers"] = [];
const EMPTY_SPRINTS: Workspace["sprints"] = [];
const EMPTY_STORIES: Workspace["stories"] = [];
const EMPTY_IMPEDIMENTS: Workspace["impediments"] = [];
const EMPTY_RISKS: Workspace["risks"] = [];
const EMPTY_OKRS: Workspace["okrs"] = [];
const EMPTY_DECISIONS: Workspace["decisions"] = [];
const EMPTY_TECH_DEBT: Workspace["techDebt"] = [];
