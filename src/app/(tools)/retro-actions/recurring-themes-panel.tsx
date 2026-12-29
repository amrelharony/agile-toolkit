"use client";

/**
 * Recurring themes across the past retros (up to 52): what came up in three
 * or more of them, and what came back after its last action was done.
 * The words the cards share make the themes without AI; Ask Amr names them
 * by meaning instead, read against the boards the same way (three retros
 * or more, real cards only). Below three past retros there's nothing to
 * say yet. Nothing here changes a retro.
 */

import { useMemo, useRef, useState } from "react";
import { Repeat } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { AiButton } from "@/components/ai";
import { NotEnoughData } from "@/components/shared/not-enough-data";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { retroActionsThemesTask } from "@/lib/ai/tasks/retro-actions.lite";
import type { AiSource } from "@/lib/ai/task-types";
import type { RetroBoard } from "@/lib/stores/workspace-types";
import { pastRetros } from "@/app/(tools)/retro/archive";
import { timeOf, type FollowThroughOptions } from "@/lib/retro/actions";
import { isOverallRetro } from "@/lib/retro/overall-format";
import {
  RECURRING_MIN_RETROS,
  archivedCards,
  archivedRetroCount,
  themesFromAi,
  themesInput,
  type RecurringTheme,
} from "@/lib/retro/recurring-themes";
import { LINE_RETROS, ThemeLine, themeLine } from "./theme-line";

/** "3 Nov" for a done date: a day alone (an impediment's) is that day wherever it's read. */
function dayOf(iso: string): string {
  const d = new Date(timeOf(iso));
  return Number.isFinite(d.getTime())
    ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })
    : iso.slice(0, 10);
}

export function RecurringThemesPanel({
  boards,
  themes: keywordThemes,
  retroName,
  shortName,
  finished,
  preview = false,
}: {
  boards: readonly RetroBoard[];
  /** The shared-word themes (`recurringThemes`), which the page's export holds too. */
  themes: readonly RecurringTheme[];
  /** A retro's name for the list: its sprint, else its format and date. */
  retroName: (boardId: string) => string;
  /** The same in a word or two, for the ends of a theme's line. */
  shortName: (boardId: string) => string;
  /** How an action sent to another tool ended there, for Amr's themes. */
  finished: FollowThroughOptions;
  /** The page shows its example: no AI on it. */
  preview?: boolean;
}) {
  const count = archivedRetroCount(boards);
  const announce = useAnnounce();
  const [ai, setAi] = useState<{
    themes: RecurringTheme[];
    source: AiSource;
    /** Set when Amr was asked and couldn't answer; absent when the no-AI path was chosen. */
    reason?: string;
  } | null>(null);
  const [showAi, setShowAi] = useState(true);
  const textOf = useMemo(
    () => new Map(archivedCards(boards).map(({ card, board }) => [card.id, { card, board }])),
    [boards]
  );
  // The team's own retros, oldest first, as the themes are found in them.
  const retros = useMemo(
    () =>
      pastRetros(boards)
        .filter((b) => !isOverallRetro(b))
        .slice(0, count)
        .reverse(),
    [boards, count]
  );
  const fromAi = ai !== null && showAi;
  const themes = fromAi ? ai.themes : keywordThemes;
  const lines = useMemo(
    () => themes.map((t) => themeLine(t, retros, (id) => textOf.get(id)?.board.id)),
    [themes, retros, textOf]
  );
  // What Amr was sent, built when he's asked: its short ids map his answer
  // back, even if the boards change while he thinks.
  const asked = useRef<ReturnType<typeof themesInput> | null>(null);

  if (count < RECURRING_MIN_RETROS) {
    return (
      <section aria-label="Recurring themes">
        <SectionCard title="Recurring themes" icon={Repeat}>
          <NotEnoughData
            have={count}
            need={RECURRING_MIN_RETROS}
            unit={["past retro", "past retros"]}
            action="Hold"
            what="the themes that keep coming up"
          />
        </SectionCard>
      </section>
    );
  }

  const cameBack = themes.filter((t) => t.cameBack).length;
  const ends = retros.slice(-LINE_RETROS);

  return (
    <section aria-label="Recurring themes">
      <SectionCard
        title="Recurring themes"
        icon={Repeat}
        actions={
          !preview && textOf.size > 0 ? (
            <AiButton
              task={retroActionsThemesTask}
              input={() => {
                asked.current = themesInput(boards);
                return asked.current.input;
              }}
              label="Ask Amr to name the themes"
              fallbackLabel="Find themes without AI"
              variant="outline"
              onResult={(data, meta) => {
                const ids = asked.current?.ids ?? themesInput(boards).ids;
                const found = themesFromAi(boards, ids, data.themes, finished);
                setAi({
                  themes: found,
                  source: meta.source,
                  ...(meta.reason ? { reason: meta.reason } : {}),
                });
                setShowAi(true);
                // The list below changes in place: say what came back.
                announce(
                  found.length === 0
                    ? `Nothing came up in ${RECURRING_MIN_RETROS} or more retros.`
                    : `${found.length} ${found.length === 1 ? "theme" : "themes"} below.`
                );
              }}
            />
          ) : undefined
        }
      >
        <div className="space-y-3">
          <p className="text-xs text-sub">
            {fromAi
              ? ai.source === "ai"
                ? `Grouped by Amr across your last ${count} retros, kept where the cards span ${RECURRING_MIN_RETROS} or more.`
                : // Amr's outage only when he was asked: "without AI" was a choice.
                  `Words the cards share across your last ${count} retros (${ai.reason ? "Amr wasn't available" : "without AI"}).`
              : `Words the cards share across your last ${count} retros, kept where they come up in ${RECURRING_MIN_RETROS} or more.`}
            {cameBack > 0 &&
              ` ${cameBack} came back after the last action on ${cameBack === 1 ? "it" : "them"} was done.`}
          </p>
          {/* Only Amr's themes have shared words to switch to: without AI both are the same. */}
          {ai && ai.source === "ai" && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={() => setShowAi((s) => !s)}
            >
              {showAi ? "Show the shared words instead" : "Show Amr's themes"}
            </Button>
          )}
          {themes.length === 0 ? (
            <p role="status" className="text-sm text-sub">
              Nothing came up in {RECURRING_MIN_RETROS} or more retros. Each retro raised something
              different.
            </p>
          ) : (
            <ul className="space-y-2">
              {themes.map((t, i) => (
                <li
                  key={`${t.name}:${t.cardIds[0]}`}
                  className="grid gap-x-6 rounded-lg border border-border bg-bg px-3 py-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:grid-rows-[auto_1fr]"
                >
                  <div className="min-w-0">
                    <p className="text-sm text-text">
                      <span className="font-semibold">{t.name}</span>{" "}
                      <span className="text-xs text-sub">
                        · {t.boardIds.length} retros · {t.cardIds.length}{" "}
                        {t.cardIds.length === 1 ? "card" : "cards"}
                      </span>
                    </p>
                    <p className="text-xs text-sub">{t.boardIds.map(retroName).join(", ")}</p>
                    {t.cameBack && (
                      <p className="mt-1 text-xs font-medium text-warning">
                        Came back after done: “{t.cameBack.actionText}” was done on{" "}
                        {dayOf(t.cameBack.doneAt)}, and it came up again in{" "}
                        {retroName(t.cameBack.boardId)}.
                      </p>
                    )}
                  </div>
                  <ThemeLine
                    line={lines[i]}
                    first={shortName(ends[0].id)}
                    middle={ends.length === 3 ? shortName(ends[1].id) : undefined}
                    last={shortName(ends[ends.length - 1].id)}
                    className="mt-3 sm:col-start-2 sm:row-span-2 sm:row-start-1 sm:mt-1"
                  />
                  <details className="mt-1 min-w-0">
                    <summary
                      aria-label={`The cards for “${t.name}”`}
                      className="cursor-pointer py-1 text-xs font-medium text-accent pointer-coarse:min-h-11 pointer-coarse:py-3"
                    >
                      The cards
                    </summary>
                    <ul className="mt-1 space-y-0.5 text-xs text-sub">
                      {t.cardIds.map((id) => {
                        const hit = textOf.get(id);
                        if (!hit) return null;
                        return (
                          <li key={id} className="break-words">
                            {hit.card.text}{" "}
                            <span className="opacity-80">· {retroName(hit.board.id)}</span>
                          </li>
                        );
                      })}
                    </ul>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </div>
      </SectionCard>
    </section>
  );
}
