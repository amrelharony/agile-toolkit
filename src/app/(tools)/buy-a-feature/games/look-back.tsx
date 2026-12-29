"use client";

/**
 * A future look-back: people imagine a day in the future, when the product
 * has been out a while, and say what it did for them. The answers (typed,
 * or collected from the room) are grouped into themes: pick some and
 * Group as a theme, or let Amr (or the shared-words rule, without AI)
 * draft themes to keep. A theme goes to the Hypothesis Tracker to test, or
 * to the backlog.
 *
 * The grouping reads the question and the answers' text only, from the
 * saved game, never a room's post and never who wrote it.
 */

import { useId, useRef, useState } from "react";
import { MessageSquareQuote, Pencil, Plus, Tags, Trash2 } from "lucide-react";
import { AiButton, AiSuggestions } from "@/components/ai";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { notePaper } from "@/components/boards/board-art";
import { MERGED_ROOM, MergedEdges } from "@/components/collab/wall-room/wall-art";
import { PaperClip } from "@/components/ink/paper-clip";
import { BlurTextarea } from "@/components/shared/blur-fields";
import { SendToMenu } from "@/components/handoff/send-to-menu";
import { IconButton } from "@/components/ui/icon-button";
import { clusterTask } from "@/lib/ai/tasks/audience-wall.lite";
import { useToolAi } from "@/lib/ai/use-tool-ai";
import type { AiSource } from "@/lib/ai/task-types";
import {
  PRODUCT_ANSWER_MAX,
  PRODUCT_QUESTION_MAX,
  THEMES_FULL,
  THEME_ANSWERS_TAKEN,
  THEME_NAME_MAX,
  addAnswers,
  addThemes,
  answerRemoval,
  cutLine,
  dayInWords,
  editAnswer,
  groupAsTheme,
  lookBackQuestion,
  plural,
  removeAnswer,
  removeThemes,
  renameTheme,
  restoreAnswer,
  restoreThemes,
  sendProblem,
  sentRoute,
  themeLinks,
  themeProblem,
  themesFromCluster,
  unthemed,
  type LookBackTheme,
} from "@/lib/buy-a-feature/product-games";
import { BUY_FEATURE_ACTIONS } from "@/lib/history/event-actions";
import { LOOK_BACK_AI_SENDS } from "@/lib/site/workshop-disclosure";
import {
  TOOL_LIST_MAX,
  type HandoffLink,
  type HandoffRouteId,
  type ProductGameItem,
} from "@/lib/stores/workspace-types";
import { lookBackClusterInput } from "./look-back-ai";
import { FutureStamp } from "./box-art";
import { TextForm } from "./text-form";
import { short, writeWithUndo, type GameHandle } from "./handle";
import { cn } from "@/lib/utils";

const PAPER = notePaper(undefined);

/** The source tool, written as a constant so the hand-off scan finds every send. */
const BAF_TOOL = "buy-a-feature";

/** Where a theme can go: a hypothesis to test, or the backlog. */
const THEME_ROUTES: readonly HandoffRouteId[] = ["hypothesis", "backlog-story"];

type Draft = { name: string; answerIds: string[] };

export function LookBack({ handle }: { handle: GameHandle }) {
  const { game, readOnly } = handle;
  const announce = useAnnounce();
  const ai = useToolAi(clusterTask);
  const [picked, setPicked] = useState<string[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  /** Why drafted themes stayed in the list (the cap, or their answers taken). */
  const [keepProblem, setKeepProblem] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ themes: Draft[]; source: AiSource; left: number } | null>(
    null
  );
  const questionId = useId();
  const groupRef = useRef<HTMLDivElement>(null);
  const answersRef = useRef<HTMLHeadingElement>(null);
  const editButtons = useRef(new Map<string, HTMLButtonElement | null>());
  const renameButtons = useRef(new Map<string, HTMLButtonElement | null>());

  const answers = game.answers ?? [];
  const themes = (game.themes ?? []) as LookBackTheme[];
  const free = unthemed(game);
  const byId = new Map(answers.map((a) => [a.id, a]));
  const themeOf = new Map(themes.flatMap((t) => t.answerIds.map((id) => [id, t.name] as const)));
  const pickedNow = picked.filter((id) => byId.has(id));
  const exampleReason = sendProblem(game);

  /* ── The question ───────────────────────────────────────────────── */

  const setQuestion = (text: string) => {
    const refused = handle.write((g) => ({
      ...g,
      // Emptied, it goes back to the template's question.
      question: cutLine(text, PRODUCT_QUESTION_MAX) || lookBackQuestion(g.title, g.date ?? ""),
    }));
    if (refused) setProblem(refused);
  };

  /* ── Answers ────────────────────────────────────────────────────── */

  const addOne = (text: string) => {
    let added = 0;
    const refused = handle.write((g) => {
      const r = addAnswers(g, [text]);
      added = r.added.length;
      return added > 0 ? r.game : (r.refused ?? "The look-back has that answer already.");
    });
    if (refused) return refused;
    if (added > 0) announce(`Added the answer “${short(text)}”.`);
    return null;
  };

  const edit = (a: ProductGameItem, text: string) => {
    const refused = handle.write((g) => {
      const r = editAnswer(g, a.id, text);
      return r.refused ?? r.game;
    });
    if (refused) return refused;
    setEditing(null);
    window.setTimeout(() => editButtons.current.get(a.id)?.focus(), 0);
    return null;
  };

  const remove = (a: ProductGameItem) => {
    const cur = handle.read();
    const removed = cur ? answerRemoval(cur, a.id) : null;
    if (!removed) return;
    const at = answers.findIndex((x) => x.id === a.id);
    const next = answers[at + 1] ?? answers[at - 1];
    const refused = writeWithUndo(handle, {
      label: `Deleted the answer “${short(a.text)}”`,
      what: "answer-removed",
      apply: (g) => removeAnswer(g, a.id),
      revert: (g) => restoreAnswer(g, removed),
    });
    if (refused) {
      setProblem(refused);
      return;
    }
    setPicked((p) => p.filter((id) => id !== a.id));
    // Focus the next answer's pick box, or the heading when the list empties.
    window.setTimeout(() => {
      const box = next ? document.getElementById(`${game.id}-pick-${next.id}`) : null;
      (box ?? answersRef.current)?.focus();
    }, 0);
  };

  /* ── Themes ─────────────────────────────────────────────────────── */

  const group = (name: string) => {
    if (pickedNow.length === 0) return "Pick the answers that go in this theme first.";
    let themeId: string | undefined;
    let saved: LookBackTheme[] = [];
    const before = handle.read();
    const refused = writeWithUndo(handle, {
      label: `Grouped ${plural(pickedNow.length, "answer")} as “${short(name, 30)}”`,
      what: "theme-grouped",
      apply: (g) => {
        const r = groupAsTheme(g, name, pickedNow);
        themeId = r.themeId;
        saved = (r.game.themes ?? []) as LookBackTheme[];
        return r.refused ?? r.game;
      },
      // The new theme goes and its answers go back to the themes they left. A
      // name given to one of those since stays, and so does an answer moved again.
      revert: (g) => {
        const without = themeId ? removeThemes(g, [themeId]) : g;
        const all = (without.themes ?? []) as LookBackTheme[];
        const lost = ((before?.themes ?? []) as LookBackTheme[])
          .map((t, index) => ({ theme: t, index }))
          .filter(({ theme }) => theme.answerIds.some((id) => pickedNow.includes(id)));
        const taken = new Set(all.flatMap((t) => t.answerIds));
        const themes = all.map((t) => {
          const was = lost.find((x) => x.theme.id === t.id)?.theme.answerIds;
          const back = was?.filter((id) => pickedNow.includes(id) && !taken.has(id)) ?? [];
          if (!was || back.length === 0) return t;
          const mine = was.filter((id) => t.answerIds.includes(id) || back.includes(id));
          return { ...t, answerIds: [...mine, ...t.answerIds.filter((id) => !was.includes(id))] };
        });
        return restoreThemes(
          { ...without, themes },
          lost.filter((x) => !saved.some((t) => t.id === x.theme.id))
        );
      },
    });
    if (refused) return refused;
    setPicked([]);
    announce(`Grouped ${plural(pickedNow.length, "answer")} as the theme “${short(name, 30)}”.`);
    return null;
  };

  /**
   * Keep drafted themes, with one Undo whose toast counts what really went
   * in. Returns the indexes of the drafts left out (every one when nothing
   * could go in), which stay in the list, and says why they were.
   */
  const keepThemes = (accepted: readonly Draft[], source: AiSource): number[] => {
    const every = accepted.map((_, i) => i);
    if (((handle.read()?.themes ?? []) as LookBackTheme[]).length >= TOOL_LIST_MAX.productThemes) {
      setKeepProblem(THEMES_FULL);
      return every;
    }
    const out = { added: [] as string[], skippedAt: [] as number[], full: false };
    const refused = writeWithUndo(handle, {
      // Read after the write: the drafts the cap or taken answers left out aren't counted.
      label: () => {
        const kept = accepted.filter((_, i) => !out.skippedAt.includes(i));
        return out.added.length === 1 && kept.length === 1
          ? `Added the theme “${short(kept[0].name, 30)}”`
          : `Added ${plural(out.added.length, "theme")}`;
      },
      what: "themes-kept",
      apply: (g) => {
        const r = addThemes(g, accepted);
        Object.assign(out, { added: r.added, skippedAt: r.skippedAt, full: r.full });
        if (r.added.length > 0) return r.game;
        return r.full ? THEMES_FULL : THEME_ANSWERS_TAKEN;
      },
      revert: (g) => removeThemes(g, out.added),
    });
    if (refused) {
      setKeepProblem(refused);
      return every;
    }
    handle.log(BUY_FEATURE_ACTIONS.THEMES_ACCEPTED, { source, themes: out.added.length });
    setKeepProblem(
      out.skippedAt.length === 0 ? null : out.full ? THEMES_FULL : THEME_ANSWERS_TAKEN
    );
    return out.skippedAt;
  };

  const removeTheme = (t: LookBackTheme) => {
    const index = themes.findIndex((x) => x.id === t.id);
    const refused = writeWithUndo(handle, {
      label: `Removed the theme “${short(t.name, 30)}”`,
      description: "Its answers stay, in no theme.",
      what: "theme-removed",
      apply: (g) => removeThemes(g, [t.id]),
      revert: (g) => restoreThemes(g, [{ theme: t, index }]),
    });
    if (refused) {
      setProblem(refused);
      return;
    }
    window.setTimeout(() => groupRef.current?.querySelector<HTMLElement>("input")?.focus(), 0);
  };

  const rename = (t: LookBackTheme, name: string) => {
    const refused = handle.write((g) => {
      const r = renameTheme(g, t.id, name);
      return r.refused ?? r.game;
    });
    if (refused) return refused;
    closeRename(t.id);
    return null;
  };

  /** Saved or cancelled: the form goes, and focus goes back to the theme's Rename. */
  const closeRename = (id: string) => {
    setRenaming(null);
    window.setTimeout(() => renameButtons.current.get(id)?.focus(), 0);
  };

  /** A theme's links changed (a send, or its Undo); a send is logged, by route and count only. */
  const themeLinksChange =
    (t: LookBackTheme) =>
    (update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]) => {
      let added: HandoffRouteId | null = null;
      handle.write((g) => ({
        ...g,
        themes: ((g.themes ?? []) as LookBackTheme[]).map((x) => {
          if (x.id !== t.id) return x;
          const next = update(x.sentTo);
          // By target: a send again after the hypothesis was deleted counts too.
          added = sentRoute(x.sentTo, next);
          return { ...x, sentTo: next };
        }),
      }));
      if (added)
        handle.log(BUY_FEATURE_ACTIONS.PRODUCT_ITEM_SENT, {
          kind: "future",
          route: added,
          count: 1,
        });
    };

  const forAi = lookBackClusterInput(game);
  const aiLine = ai.available || ai.reason === "loading";
  /** Why the grouping can't run yet: it needs room for a theme and two answers in none. */
  const groupReason =
    themes.length >= TOOL_LIST_MAX.productThemes
      ? THEMES_FULL
      : answers.length < 2
        ? "Add two answers or more first."
        : free.length < 2
          ? "Grouping needs two answers or more that aren't in a theme yet."
          : null;

  return (
    <div className="space-y-4">
      {/* A postcard from that day: its stamp and postmark carry the date. */}
      <section
        aria-labelledby={`${game.id}-question`}
        className="ink-box min-w-0 space-y-2 p-3 md:p-4"
      >
        <div className="flex min-w-0 items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h3
              id={`${game.id}-question`}
              className="flex items-center gap-1.5 text-sm font-semibold text-text"
            >
              <MessageSquareQuote className="h-4 w-4 text-accent" aria-hidden="true" />
              The question
            </h3>
            {game.date && (
              <p className="text-sm text-sub">Looking back from {dayInWords(game.date)}.</p>
            )}
          </div>
          <FutureStamp date={game.date} />
        </div>
        <label htmlFor={questionId} className="sr-only">
          Question
        </label>
        {readOnly ? (
          <p className="text-sm text-text">{game.question}</p>
        ) : (
          <BlurTextarea
            id={questionId}
            oneLine
            value={game.question ?? ""}
            maxLength={PRODUCT_QUESTION_MAX}
            onCommit={setQuestion}
          />
        )}
      </section>

      {!readOnly && (
        <TextForm
          label="New answer"
          placeholder="e.g. I paid in seconds on the bus"
          max={PRODUCT_ANSWER_MAX}
          blank="Write the answer."
          submitLabel="Add answer"
          submitIcon={<Plus aria-hidden="true" />}
          onSave={addOne}
        />
      )}

      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}

      <section aria-labelledby={`${game.id}-answers`} className="min-w-0 space-y-2">
        <h3
          id={`${game.id}-answers`}
          ref={answersRef}
          tabIndex={-1}
          className="text-sm font-semibold text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Answers ({answers.length} of {TOOL_LIST_MAX.productAnswers})
        </h3>
        {answers.length === 0 ? (
          <p className="text-sm text-sub">
            No answers yet. Type them in, or collect them from the room.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {answers.map((a) => (
              <li
                key={a.id}
                className="flex min-w-0 flex-wrap items-start gap-2 rounded-md border border-border bg-card px-2 py-1.5"
              >
                {editing === a.id ? (
                  <TextForm
                    className="flex-1 basis-64"
                    label={`Edit the answer ${short(a.text, 30)}`}
                    hideLabel
                    initial={a.text}
                    max={PRODUCT_ANSWER_MAX}
                    blank="Write the answer."
                    submitLabel="Save"
                    onSave={(t) => edit(a, t)}
                    onCancel={() => {
                      setEditing(null);
                      window.setTimeout(() => editButtons.current.get(a.id)?.focus(), 0);
                    }}
                  />
                ) : (
                  <>
                    {readOnly ? (
                      <AnswerText answer={a} theme={themeOf.get(a.id)} />
                    ) : (
                      // The whole line picks it: a 44 px tap on a phone.
                      <label className="flex min-h-11 min-w-0 flex-1 basis-40 cursor-pointer items-start gap-2 pointer-fine:md:min-h-9">
                        <input
                          id={`${game.id}-pick-${a.id}`}
                          type="checkbox"
                          className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
                          checked={pickedNow.includes(a.id)}
                          onChange={(e) =>
                            setPicked((p) =>
                              e.target.checked ? [...p, a.id] : p.filter((id) => id !== a.id)
                            )
                          }
                        />
                        <AnswerText answer={a} theme={themeOf.get(a.id)} />
                      </label>
                    )}
                    {!readOnly && (
                      <span className="flex items-center gap-1">
                        <IconButton
                          ref={(el) => {
                            editButtons.current.set(a.id, el);
                          }}
                          label={`Edit “${short(a.text, 60)}”`}
                          icon={<Pencil aria-hidden="true" />}
                          onClick={() => setEditing(a.id)}
                        />
                        <IconButton
                          label={`Delete “${short(a.text, 60)}”`}
                          icon={<Trash2 aria-hidden="true" />}
                          onClick={() => remove(a)}
                        />
                      </span>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby={`${game.id}-themes`} className="min-w-0 space-y-2">
        <h3
          id={`${game.id}-themes`}
          className="flex items-center gap-1.5 text-sm font-semibold text-text"
        >
          <Tags className="h-4 w-4 text-accent" aria-hidden="true" />
          Themes
        </h3>
        {themes.length === 0 ? (
          <p className="text-sm text-sub">
            No themes yet. Pick answers that say the same thing and group them, or ask Amr to group
            them.
          </p>
        ) : (
          // A theme is a clipped bundle: a sheet's edge for each answer under the first,
          // and room under those for the next bundle's clip.
          <ul className="grid gap-5 pt-3">
            {themes.map((t, i) => (
              <li
                key={t.id}
                className={cn("ink-note relative min-w-0 space-y-1 p-3", MERGED_ROOM)}
                style={PAPER}
              >
                <PaperClip className="-top-3.5 right-4" />
                {renaming === t.id ? (
                  <TextForm
                    label={`Rename ${t.name}`}
                    hideLabel
                    initial={t.name}
                    max={THEME_NAME_MAX}
                    blank="Name the theme."
                    problem={themeProblem}
                    submitLabel="Save"
                    onSave={(name) => rename(t, name)}
                    onCancel={() => closeRename(t.id)}
                  />
                ) : (
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="min-w-0 flex-1 basis-40 break-words text-sm font-medium text-text">
                      {t.name}{" "}
                      <span className="font-normal text-sub">
                        ({plural(t.answerIds.length, "answer")})
                      </span>
                    </span>
                    <span className="flex flex-wrap items-center gap-1">
                      <SendToMenu
                        routes={THEME_ROUTES}
                        item={{
                          title: t.name,
                          description: `A theme from the future look-back for ${game.title}: ${t.answerIds
                            .slice(0, 3)
                            .map((id) => `“${short(byId.get(id)?.text ?? "", 80)}”`)
                            .join(", ")}${t.answerIds.length > 3 ? " and more" : ""}.`,
                          sourceRef: { tool: BAF_TOOL, id: t.id, doc: game.id },
                        }}
                        sentTo={themeLinks(t)}
                        getLinks={() =>
                          themeLinks(
                            ((handle.read()?.themes ?? []) as LookBackTheme[]).find(
                              (x) => x.id === t.id
                            ) ?? t
                          )
                        }
                        onLinksChange={themeLinksChange(t)}
                        disabled={exampleReason !== null}
                        disabledReason={i === 0 ? exampleReason : null}
                      />
                      {!readOnly && (
                        <>
                          <IconButton
                            ref={(el) => {
                              renameButtons.current.set(t.id, el);
                            }}
                            label={`Rename ${t.name}`}
                            icon={<Pencil aria-hidden="true" />}
                            onClick={() => setRenaming(t.id)}
                          />
                          <IconButton
                            label={`Remove the theme ${t.name}`}
                            icon={<Trash2 aria-hidden="true" />}
                            onClick={() => removeTheme(t)}
                          />
                        </>
                      )}
                    </span>
                  </div>
                )}
                <ul className="space-y-0.5 border-l-2 border-sub pl-2 text-xs text-sub">
                  {t.answerIds.map((id) => (
                    <li key={id} className="break-words">
                      {byId.get(id)?.text}
                    </li>
                  ))}
                </ul>
                <MergedEdges count={t.answerIds.length - 1} />
              </li>
            ))}
          </ul>
        )}

        {!readOnly && (
          <div ref={groupRef} className="space-y-2">
            <TextForm
              label="Theme name"
              placeholder="e.g. Checkout takes seconds"
              hint={
                pickedNow.length > 0
                  ? `${plural(pickedNow.length, "answer")} picked.`
                  : "Pick the answers above that belong together, then name them."
              }
              max={THEME_NAME_MAX}
              blank="Name the theme."
              problem={themeProblem}
              submitLabel="Group as a theme"
              onSave={group}
            />
            <div className="space-y-1">
              <AiButton
                task={clusterTask}
                label="Ask Amr to group"
                fallbackLabel="Group by shared words"
                variant="outline"
                disabledReason={groupReason}
                input={() => forAi.input}
                onResult={(data, meta) => {
                  const drafted = themesFromCluster(data.themes, forAi.ids);
                  setDraft({ themes: drafted, source: meta.source, left: forAi.left });
                  setKeepProblem(null);
                  announce(
                    drafted.length === 0
                      ? "No themes to suggest."
                      : `${plural(drafted.length, "theme")} to review.`
                  );
                }}
              />
              {/* Said only while the button sends to the AI service (or may, while that is worked out). */}
              {aiLine && <p className="text-xs text-sub">{LOOK_BACK_AI_SENDS}</p>}
              {forAi.left > 0 && (
                <p className="text-xs text-sub">
                  {plural(forAi.left, "answer")} won&apos;t be sent: the grouping takes the most
                  upvoted that fit.
                </p>
              )}
            </div>
          </div>
        )}
        {draft && draft.themes.length > 0 && keepProblem && (
          <p role="alert" className="text-sm text-danger">
            {keepProblem}
          </p>
        )}
        {draft && draft.themes.length > 0 && (
          <AiSuggestions
            items={draft.themes}
            source={draft.source}
            title="Themes to keep"
            acceptLabel="Keep"
            itemKey={(d) => `${d.name}:${d.answerIds.join(",")}`}
            render={(d) => ({
              title: d.name,
              detail: `${plural(d.answerIds.length, "answer")}: ${d.answerIds
                .slice(0, 3)
                .map((id) => short(byId.get(id)?.text ?? "", 40))
                .join(" · ")}${d.answerIds.length > 3 ? " · …" : ""}`,
            })}
            // Left out (the cap, or its answers taken): it stays in the list.
            onAccept={(d) => keepThemes([d], draft.source).length === 0}
            onAcceptAll={(all) => keepThemes(all, draft.source)}
            onDismiss={() => {
              setDraft(null);
              setKeepProblem(null);
            }}
            returnFocus={() => groupRef.current?.querySelector<HTMLElement>("button")}
          />
        )}
        {draft && draft.themes.length === 0 && (
          <p role="status" className="text-sm text-sub">
            No themes to suggest: the answers don&apos;t share enough words.
          </p>
        )}
      </section>
    </div>
  );
}

/** An answer's words, its upvotes from the room and the theme it is in. */
function AnswerText({ answer, theme }: { answer: ProductGameItem; theme?: string }) {
  const facts = [
    answer.votes ? plural(answer.votes, "vote") : "",
    theme ? `In “${short(theme, 30)}”` : "",
  ].filter(Boolean);
  return (
    <span className="min-w-0 flex-1 basis-40">
      <span className="block break-words text-sm text-text">{answer.text}</span>
      {facts.length > 0 && <span className="block text-xs text-sub">{facts.join(" · ")}</span>}
    </span>
  );
}
