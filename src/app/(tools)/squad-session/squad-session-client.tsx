"use client";

import { useEffect, useState } from "react";
import Link from "@/components/motion/transition-link";
import { useRouter } from "next/navigation";
import { BookOpenText, ListChecks, Pencil, Play, Send, Trash2, Users } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { SendToMenu } from "@/components/handoff/send-to-menu";
import { PersonBadge } from "@/components/ink/person-badge";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ActionRow } from "@/components/shared/action-row";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";
import { SectionCard } from "@/components/shared/section-card";
import {
  ExampleNotice,
  LoadExampleButton,
  hasExampleItems,
  isExampleId,
} from "@/components/tool-frame/example-data";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EpisodeNotes } from "@/app/(tools)/comics/components/episode-notes";
import { RightsNotice } from "@/app/(tools)/comics/components/rights-notice";
import { durationText } from "@/app/(tools)/ceremony-timer/agenda";
import { StepTimerPanel } from "@/app/(tools)/liberating-structures/components/step-timer-panel";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { EVENT_SCENES } from "@/components/agent/mascot/engine/scenes";
import { playEventScene, useVisitOnce } from "@/lib/agent/mascot/event-scenes";
import type { BookEpisode } from "@/lib/comics/book-episodes";
import { liveLink } from "@/lib/handoffs/registry";
import { sendHandoffBatch } from "@/lib/handoffs/send";
import type { HandoffLink, HandoffSource } from "@/lib/handoffs/types";
import { AMR_OPEN_BOOK } from "@/lib/mascot/pictures/open-book";
import { useDockTimer } from "@/lib/timer/dock-timer";
import { currentStep, runSeconds } from "@/lib/timer/step-timer";
import { editedOver } from "@/lib/utils/edited-over";
import { cn } from "@/lib/utils";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";
import { removeWithUndo } from "@/lib/utils/undoable";
import { ActionEditForm, ActionFields } from "./action-form";
import { EXAMPLE_EP, buildExample } from "./example";
import { toMarkdown, type SessionEpisode } from "./markdown";
import { SessionPlan } from "./session-plan";
import {
  SESSION_STEPS,
  SQUAD_SESSION_PATH,
  advanceSession,
  runIsLive,
  startSession,
  stopSession,
  useSquadRun,
} from "./session";
import {
  EMPTY_ACTION,
  normalizeActions,
  setActions,
  useSquadSessionStore,
  validateAction,
  type ActionDraft,
  type SquadAction,
} from "./store";

/** The retro-action hand-off, as every tool sends it. */
function handoffSource(action: SquadAction): HandoffSource {
  return {
    title: action.title,
    owner: action.owner || undefined,
    sourceRef: { tool: "squad-session", id: action.id, doc: String(action.ep) },
  };
}

function updateLinks(
  id: string,
  fn: (links: readonly HandoffLink[] | undefined) => HandoffLink[]
): void {
  setActions((list) => list.map((a) => (a.id === id ? { ...a, sentTo: fn(a.sentTo) } : a)));
}

const linksOf = (id: string): HandoffLink[] | undefined =>
  normalizeActions(useSquadSessionStore.getState().actions).find((a) => a.id === id)?.sentTo;

/**
 * A timed 15-minute team session on one episode of the book: read the story in
 * the book, discuss its question, agree actions, and send those to Retro
 * Actions. Only the posters' panels are online, and the full story is in the
 * book, so it runs on their printed text.
 */
export function SquadSessionClient({
  episodes,
  ep,
}: {
  episodes: readonly BookEpisode[];
  /** The episode in the address, if any. */
  ep: number | null;
}) {
  const router = useRouter();
  const announce = useAnnounce();
  const { refFor, returnTo } = useReturnFocus();

  // ── Saved actions ─────────────────────────────────────────
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    void Promise.resolve(useSquadSessionStore.persist.rehydrate()).finally(() => setHydrated(true));
  }, []);
  const stored = useSquadSessionStore((s) => s.actions);
  const allActions = hydrated ? normalizeActions(stored) : [];
  const actions = allActions.filter((a) => a.ep === ep);

  // ── The clock ─────────────────────────────────────────────
  const run = useSquadRun((s) => s.run);
  const runEp = useSquadRun((s) => s.ep);
  const dock = useDockTimer((s) => s.timer);
  const ownTimer = dock?.href === SQUAD_SESSION_PATH ? dock : null;
  const live = runIsLive(run, dock);
  const liveRun = live ? run : null;
  // A run belongs to one episode. The page can show another (the picker, or a link
  // back from Retro Actions), and that episode's story and actions stay its own: the
  // clock stays with its episode, and this page says where it is, because the shell
  // hides its pill here.
  const runHere = liveRun && runEp === ep ? liveRun : null;
  const runElsewhere = liveRun && !liveRun.finished && runEp !== ep ? liveRun : null;

  // Another page's timer has the dock and stopped this one. The live region only
  // reaches a screen reader, so the page says it too, for as long as that's true.
  const [clockNotice, setClockNotice] = useState<string | null>(null);
  const otherTimer = dock !== null && dock.href !== SQUAD_SESSION_PATH;
  useEffect(() => {
    if (!otherTimer) setClockNotice(null);
  }, [otherTimer]);
  const clockBusy = (message: string) => {
    setClockNotice(message);
    announce(message);
  };

  const [runReady, setRunReady] = useState(false);
  useEffect(() => {
    const persist = useSquadRun.persist;
    void Promise.resolve(persist.hasHydrated() ? undefined : persist.rehydrate()).finally(() =>
      setRunReady(true)
    );
  }, []);

  // Stopped from the pill on another page: the run is over.
  useEffect(() => {
    if (runReady && run && !live) useSquadRun.setState({ ep: null, run: null });
  }, [runReady, run, live]);

  // The pill links here without a query: back to the episode that's running.
  useEffect(() => {
    if (runReady && live && ep === null && runEp !== null) {
      router.replace(`${SQUAD_SESSION_PATH}?ep=${runEp}`);
    }
  }, [runReady, live, ep, runEp, router]);

  const pick = (next: string) => router.push(`${SQUAD_SESSION_PATH}?ep=${next}`);
  const startOnce = useVisitOnce("squad-session-start");

  const book = episodes.find((e) => e.ep === ep) ?? null;
  const episode: SessionEpisode | null = book
    ? {
        ep: book.ep,
        title: book.title,
        lesson: book.lesson,
        question: book.question,
      }
    : null;

  const start = () => {
    if (!episode) return;
    const claim = startSession(episode.ep, episode.title);
    if (!claim.ok) {
      clockBusy(`The ${claim.holder.label} timer is running. Stop it before starting this one.`);
      return;
    }
    const step = currentStep(claim.run);
    announce(`Session started. Step 1 of 3: ${step?.label}, ${durationText(step?.seconds ?? 0)}.`);
    returnTo("timer:controls");
    // The clock is running: Amr opens his conversation kit (X021), once a visit.
    startOnce(() => playEventScene(EVENT_SCENES.squadKit));
  };

  const next = () => {
    const claim = advanceSession();
    if (!claim) return;
    if (!claim.ok) {
      clockBusy(`The ${claim.holder.label} timer took the clock. Stop it to carry on.`);
      return;
    }
    const step = currentStep(claim.run);
    if (claim.run.finished || !step) {
      announce("All three steps done.");
      returnTo("timer:close");
    } else {
      announce(`Step ${claim.run.index + 1} of 3: ${step.label}, ${durationText(step.seconds)}.`);
    }
  };

  const stop = () => {
    const wasLive = Boolean(run && !run.finished);
    stopSession();
    if (wasLive) announce("Session stopped.");
    returnTo("session:start");
  };

  // ── Example ───────────────────────────────────────────────
  const loadExample = () => {
    setActions((list) => [...list.filter((a) => !isExampleId(a.id)), ...buildExample()]);
    router.push(`${SQUAD_SESSION_PATH}?ep=${EXAMPLE_EP}`);
  };
  const clearExample = () =>
    removeWithUndo<SquadAction>({
      label: "Cleared the example",
      update: setActions,
      match: (a) => isExampleId(a.id),
    });

  // ── Actions ───────────────────────────────────────────────
  const form = useItemForm<ActionDraft, ActionDraft, keyof ActionDraft>({
    initial: EMPTY_ACTION,
    validate: validateAction,
    onSave: (values) => {
      if (ep === null) return;
      setActions((list) => [...list, { id: crypto.randomUUID(), ep, ...values }]);
    },
  });

  const removeAction = (action: SquadAction) =>
    removeWithUndo<SquadAction>({
      label: "Action removed",
      description: action.title,
      update: setActions,
      match: (a) => a.id === action.id,
    });

  /** The action whose form is open in its row. */
  const [editingId, setEditingId] = useState<string | null>(null);
  const closeEdit = (id: string) => {
    setEditingId(null);
    returnTo(`edit:${id}`);
  };
  const saveAction = (id: string, values: ActionDraft, opened: ActionDraft) => {
    setActions((list) =>
      list.map((a) =>
        a.id === id
          ? { ...a, ...editedOver({ title: a.title, owner: a.owner }, opened, values) }
          : a
      )
    );
    closeEdit(id);
  };

  const unsent = actions.filter((a) => !isExampleId(a.id) && !liveLink(a.sentTo, "retro-action"));
  const sendAll = () => {
    sendHandoffBatch(
      "retro-action",
      unsent.map((action) => ({
        src: handoffSource(action),
        links: {
          getLinks: () => linksOf(action.id),
          setLinks: (fn) => updateLinks(action.id, fn),
        },
      })),
      "Added to Retro Actions"
    );
    // The button goes with nothing left to send: on to the actions it sent.
    returnTo("actions:list");
  };

  return (
    <ToolPageWrapper
      toolId="squad-session"
      title="Squad Session Kit"
      description="Fifteen minutes on one episode of the book: read the story, discuss its question and agree what to do about it."
      showInsights={false}
      showHistory={false}
      nextStep={{ preview: hasExampleItems(allActions) }}
    >
      <ActionRow>
        <ExportButton
          filename="squad-session"
          markdown={toMarkdown({
            episode,
            steps: SESSION_STEPS,
            actions,
            sent: (a) => Boolean(liveLink(a.sentTo, "retro-action")),
          })}
        />
      </ActionRow>

      {hasExampleItems(allActions) && <ExampleNotice onClear={clearExample} />}

      <div className="space-y-4">
        <Field label="Episode" className="max-w-md">
          {(control) => (
            <Select value={ep === null ? undefined : String(ep)} onValueChange={pick}>
              <SelectTrigger {...control}>
                <SelectValue placeholder="Pick an episode" />
              </SelectTrigger>
              <SelectContent>
                {episodes.map((e) => (
                  <SelectItem key={e.ep} value={String(e.ep)}>
                    {e.ep}. {e.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>

        {!episode ? (
          <EmptyState
            picture={AMR_OPEN_BOOK}
            icon={BookOpenText}
            padding="xl"
            action={<LoadExampleButton onLoad={loadExample} label="Load an example session" />}
          >
            <p className="font-semibold text-text">Pick an episode to start</p>
            <p className="mt-1">
              Any of the 26 episodes in the book works, and the session takes{" "}
              {durationText(runSeconds({ steps: [...SESSION_STEPS] }))}.
            </p>
          </EmptyState>
        ) : (
          <>
            {clockNotice ? (
              <p className="rounded-lg border border-border p-3 text-sm text-text">{clockNotice}</p>
            ) : null}
            {runHere ? (
              <StepTimerPanel
                run={runHere}
                timer={ownTimer}
                refFor={refFor}
                onPause={() => useDockTimer.getState().pause()}
                onResume={() => useDockTimer.getState().resume()}
                onNext={next}
                onStop={stop}
              />
            ) : runElsewhere ? (
              <SectionCard title="The session" icon={Users}>
                <p className="text-sm text-text">
                  A session is running on episode {runEp}: {runElsewhere.title}.
                </p>
                <Button asChild variant="outline" className="mt-4">
                  <Link href={`${SQUAD_SESSION_PATH}?ep=${runEp}`} prefetch={false}>
                    Back to that session
                  </Link>
                </Button>
              </SectionCard>
            ) : (
              <SectionCard title="The session" icon={Users}>
                <SessionPlan steps={SESSION_STEPS} />
                <Button
                  ref={refFor("session:start")}
                  type="button"
                  className="mt-4 gap-1"
                  onClick={start}
                >
                  <Play aria-hidden="true" />
                  Start the session
                </Button>
              </SectionCard>
            )}

            <EpisodeNotes
              lesson={episode.lesson}
              question={episode.question}
              bookPage={book?.bookPage}
            />
            <RightsNotice />

            <SectionCard
              title="Agreed actions"
              icon={ListChecks}
              actions={
                unsent.length > 0 ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="gap-1"
                    onClick={sendAll}
                  >
                    <Send aria-hidden="true" />
                    Send all to Retro Actions
                  </Button>
                ) : null
              }
            >
              {/* Disabled until hydration: text typed earlier would be lost. */}
              <ReadyFieldset>
                <ItemForm form={form} submitLabel="Add action">
                  <ActionFields form={form} />
                </ItemForm>
              </ReadyFieldset>

              {actions.length === 0 ? (
                <p className="mt-4 text-sm text-sub">
                  Nothing agreed yet. Add what the team decides in the last step.
                </p>
              ) : (
                <ul
                  ref={refFor("actions:list")}
                  tabIndex={-1}
                  aria-label="Agreed actions"
                  className="mt-4 list-none space-y-3 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {actions.map((action) => (
                    <li
                      key={action.id}
                      className={cn(
                        "ink-note flex flex-wrap items-center gap-2 p-3",
                        // Plain paper while it is edited: Save is too faint on a dark theme's paint.
                        editingId === action.id && "[--note:var(--card)]"
                      )}
                    >
                      {editingId === action.id ? (
                        <ActionEditForm
                          action={action}
                          onSave={(values, opened) => saveAction(action.id, values, opened)}
                          onCancel={() => closeEdit(action.id)}
                        />
                      ) : (
                        <>
                          <span className="flex min-w-0 flex-1 basis-48 items-center gap-2.5">
                            {action.owner ? (
                              <PersonBadge name={action.owner} className="h-8 w-8" />
                            ) : null}
                            <span className="min-w-0 flex-1 break-words text-sm text-text">
                              {action.title}
                              <span className="flex flex-wrap items-center gap-x-2 text-xs text-sub">
                                {action.owner ? (
                                  <span className="min-w-0">{action.owner}</span>
                                ) : null}
                                {/* The send button's name says it too. */}
                                {liveLink(action.sentTo, "retro-action") ? (
                                  <span className="ink-stamp mt-2 text-success" aria-hidden="true">
                                    Sent
                                  </span>
                                ) : null}
                              </span>
                            </span>
                          </span>
                          <span className="flex items-center gap-2">
                            <SendToMenu
                              routes={["retro-action"]}
                              disabled={isExampleId(action.id)}
                              item={handoffSource(action)}
                              sentTo={action.sentTo}
                              getLinks={() => linksOf(action.id)}
                              onLinksChange={(fn) => updateLinks(action.id, fn)}
                            />
                            <IconButton
                              ref={refFor(`edit:${action.id}`)}
                              label={`Edit ${action.title}`}
                              icon={<Pencil aria-hidden="true" />}
                              onClick={() => setEditingId(action.id)}
                            />
                            <IconButton
                              label={`Remove ${action.title}`}
                              icon={<Trash2 aria-hidden="true" />}
                              data-remove-row=""
                              onClick={(e) =>
                                removeFocusedRow(
                                  e.currentTarget,
                                  () => removeAction(action),
                                  () => form.formRef.current?.querySelector("input")
                                )
                              }
                            />
                          </span>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </SectionCard>
          </>
        )}
      </div>
    </ToolPageWrapper>
  );
}
