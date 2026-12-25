"use client";

import { useRef, useState } from "react";
import { MessageCircleQuestion, Trash2 } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { AiButton, AiSuggestions } from "@/components/ai";
import { SendToMenu } from "@/components/handoff/send-to-menu";
import { SectionCard } from "@/components/shared/section-card";
import { IconButton } from "@/components/ui/icon-button";
import type { AiSource } from "@/lib/ai/task-types";
import { flowGamesDebriefTask, type FlowDebriefInput } from "@/lib/ai/tasks/flow-games.lite";
import { useToolAi } from "@/lib/ai/use-tool-ai";
import { EXAMPLE_NOT_SENT } from "@/lib/flow-games/model";
import type { DebriefLine, FlowGameRun } from "@/lib/flow-games/state";
import { FLOW_GAMES_AI_LINE } from "@/lib/site/flow-games-disclosure";
import type { HandoffLink } from "@/lib/stores/workspace-types";
import { isExampleId } from "@/lib/utils/example-id";

export interface DebriefActions {
  /**
   * Keep lines (with Undo). False when none could be kept (the reason
   * shows on the page); else the indexes of `texts` the 8-line cap left
   * out (empty when every line was kept or already there).
   */
  accept: (texts: string[], via: AiSource) => readonly number[] | false;
  /** Remove a line, with Undo. */
  remove: (line: DebriefLine) => void;
  /** False when the link couldn't be written (lib/handoffs/send takes the send back). */
  links: (
    lineId: string,
    update: (l: readonly HandoffLink[] | undefined) => HandoffLink[]
  ) => false | void;
  getLinks: (lineId: string) => readonly HandoffLink[] | undefined;
  canLink: (lineId: string) => boolean;
}

interface Suggestion {
  key: string;
  text: string;
  takeaway: boolean;
}

/** "3 debrief lines below. Keep the ones that fit." (one line reads in the singular) */
export const foundLine = (n: number) =>
  n === 1
    ? "1 debrief line below. Keep it if it fits."
    : `${n} debrief lines below. Keep the ones that fit.`;

/**
 * The debrief: Ask Amr for questions and a takeaway (or Suggest without
 * AI, from our own templates with the round numbers), keep the ones that
 * fit, and send a kept line to Retro Actions or the Working Agreement.
 * Example games keep their lines but never send.
 */
export function DebriefPanel({
  run,
  input,
  actions,
}: {
  run: FlowGameRun;
  /** What the ask sends (lib/flow-games/model `debriefInputFor`); null before a round. */
  input: FlowDebriefInput | null;
  actions: DebriefActions;
}) {
  const announce = useAnnounce();
  const ai = useToolAi(flowGamesDebriefTask);
  const example = isExampleId(run.id);
  const lines = run.debrief ?? [];
  const [found, setFound] = useState<{ items: Suggestion[]; source: AiSource } | null>(null);
  const askRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const askButton = () =>
    askRef.current?.querySelector<HTMLElement>('[data-testid="ai-button"]') ?? null;

  const removeLine = (line: DebriefLine, index: number) => {
    actions.remove(line);
    // Focus the next line's Remove, else the one before, else the ask button.
    requestAnimationFrame(() => {
      const buttons = listRef.current?.querySelectorAll<HTMLElement>("[data-remove-line]");
      const target = buttons?.[Math.min(index, (buttons?.length ?? 1) - 1)];
      (target ?? askButton())?.focus();
    });
  };

  return (
    <SectionCard title="Debrief" icon={MessageCircleQuestion} contentClassName="space-y-3">
      {!example && input && (
        <div ref={askRef} className="space-y-2">
          <AiButton
            task={flowGamesDebriefTask}
            input={() => input}
            label="Ask Amr for debrief questions"
            fallbackLabel="Suggest without AI"
            variant="outline"
            onResult={(data, meta) => {
              const items: Suggestion[] = [
                ...data.questions.map((q, i) => ({ key: `q${i}`, text: q, takeaway: false })),
                ...(data.takeaway ? [{ key: "t", text: data.takeaway, takeaway: true }] : []),
              ];
              setFound({ items, source: meta.source });
              announce(foundLine(items.length));
            }}
          />
          {/* Said only while the button sends to the AI service (or may, while
              that is still being worked out): without AI nothing leaves. */}
          {(ai.available || ai.reason === "loading") && (
            <p className="text-xs text-sub">{FLOW_GAMES_AI_LINE}</p>
          )}
        </div>
      )}
      {!example && !input && (
        <p className="text-sm text-sub">
          Play or simulate a round, then ask for debrief questions.
        </p>
      )}
      {found && (
        <AiSuggestions
          items={found.items}
          itemKey={(s) => s.key}
          source={found.source}
          title="Debrief questions"
          acceptLabel="Keep"
          render={(s) => ({ title: s.text, detail: s.takeaway ? "Takeaway" : undefined })}
          onAccept={(s) => actions.accept([s.text], found.source) !== false}
          onAcceptAll={(all) => {
            // The lines the cap left out stay on offer, as all of them do on a refusal.
            const left = actions.accept(
              all.map((s) => s.text),
              found.source
            );
            return left === false ? all.map((_, i) => i) : left;
          }}
          onDismiss={() => setFound(null)}
          returnFocus={askButton}
        />
      )}
      {lines.length > 0 ? (
        <ul ref={listRef} className="space-y-2" aria-label="Debrief lines">
          {lines.map((line, i) => (
            <li
              key={line.id}
              className="flex min-w-0 flex-wrap items-start gap-2 rounded-md border border-border p-2"
            >
              <p className="min-w-0 flex-1 basis-56 break-words text-sm text-text">{line.text}</p>
              <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1">
                <SendToMenu
                  routes={["retro-action", "agreement-rule"]}
                  item={{
                    title: line.text,
                    tone: "question",
                    sourceRef: { tool: "flow-games", id: line.id, doc: run.id },
                  }}
                  sentTo={line.sentTo}
                  onLinksChange={(update) => actions.links(line.id, update)}
                  getLinks={() => actions.getLinks(line.id)}
                  canLink={() => actions.canLink(line.id)}
                  disabled={example}
                  disabledReason={example && i === 0 ? EXAMPLE_NOT_SENT : null}
                />
                {!example && (
                  <IconButton
                    label={`Remove “${line.text.length > 60 ? `${line.text.slice(0, 59)}…` : line.text}”`}
                    icon={<Trash2 aria-hidden="true" />}
                    variant="ghost"
                    size="icon"
                    data-remove-line=""
                    onClick={() => removeLine(line, i)}
                  />
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        !found && (
          <p className="text-sm text-sub">
            Kept lines show here, ready to send to Retro Actions or the Working Agreement.
          </p>
        )
      )}
    </SectionCard>
  );
}
