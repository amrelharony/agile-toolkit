"use client";

/**
 * What Talk it through and the practice share: the talk as a list of
 * lines, the inline "end the talk that's open?" ask, the support line, and
 * the notices under an AI button (what it sends, shown only while it will
 * send; a visitor's AI uses left today; the live-room line).
 */

import { useEffect, useRef } from "react";
import { LifeBuoy } from "lucide-react";
import { Balloon } from "@/components/ink/balloon";
import { InkArt } from "@/components/ink/ink-art";
import { PersonBadge } from "@/components/ink/person-badge";
import { Button } from "@/components/ui/button";
import { useAgentStore } from "@/lib/agent/store";
import { TOOL_AI_UNAVAILABLE_TEXT, type ToolAiUnavailableReason } from "@/lib/ai/use-tool-ai";
import type { InkDrawing } from "@/lib/ink/types";
import { COACHING_AI_PAUSED_LINE, COACHING_SUPPORT_LINE } from "@/lib/site/coaching-disclosure";
import { cn } from "@/lib/utils";
import { messagesLeft } from "@/lib/visitor-ai/allowance";

/** "1 line", "3 lines". */
export const countOf = (n: number, one: string, many = `${one}s`): string =>
  `${n} ${n === 1 ? one : many}`;

/** A small label on a line, and the face that goes with a mood. */
export type TalkTag = string | { text: string; art: InkDrawing };

/** One line of a talk as it shows. */
export interface TalkLine {
  key: string;
  /** Who said it: "You", "Amr", "Guide", or the other person's role. */
  who: string;
  /** Small labels after the speaker: the step, where it came from, a mood. */
  tags?: readonly TalkTag[];
  text: string;
  /** Your own line (set apart on the right). */
  mine: boolean;
  /**
   * Who a line that isn't yours comes from: the other person, or the book its
   * question stands in. Left out for Amr, who has a picture of his own.
   */
  from?: "person" | InkDrawing;
}

/** The talk so far, oldest first. */
export function TalkLines({ label, lines }: { label: string; lines: readonly TalkLine[] }) {
  if (lines.length === 0) return null;
  return (
    <ol aria-label={label} className="space-y-3">
      {lines.map((l) => (
        <li key={l.key} className={cn("min-w-0", l.mine ? "ml-6" : "mr-6")}>
          <div className={cn("flex min-w-0 items-center gap-1.5", l.mine && "justify-end pr-3")}>
            {l.from &&
              (l.from === "person" ? (
                <PersonBadge name={l.who.replace(/^(our|my|the|an?)\s+/i, "")} />
              ) : (
                <InkArt drawing={l.from} still prints className="ml-1 h-7 w-7 shrink-0" />
              ))}
            <p className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-sub">
              <span className="min-w-0 font-medium text-text">{l.who}</span>
              {l.tags?.map((t) => {
                const [text, art] = typeof t === "string" ? [t] : [t.text, t.art];
                return (
                  <span
                    key={text}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border border-border py-0.5 pr-2",
                      art ? "pl-1" : "pl-2"
                    )}
                  >
                    {art && <InkArt drawing={art} still prints className="h-5 w-5 shrink-0" />}
                    {text}
                  </span>
                );
              })}
            </p>
          </div>
          <Balloon
            up
            tail={l.mine ? "right" : l.from ? "left" : "none"}
            tone={l.mine ? "accent" : undefined}
            className={cn("mb-0 mt-2.5 w-fit max-w-full", l.mine && "ml-auto")}
          >
            <p className="whitespace-pre-wrap break-words text-sm text-text">{l.text}</p>
          </Balloon>
        </li>
      ))}
    </ol>
  );
}

/** The inline ask before a talk with lines is ended: its lines aren't saved. */
export function EndTalkAsk({ onEnd, onKeep }: { onEnd: () => void; onKeep: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <div
      ref={ref}
      role="group"
      aria-label="End the talk?"
      tabIndex={-1}
      className="space-y-2 rounded-lg border border-warning/40 bg-warning/10 p-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <p className="text-sm text-text">
        This ends the talk that&apos;s open. Its lines aren&apos;t saved.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" onClick={onEnd}>
          End it
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onKeep}>
          Keep it
        </Button>
      </div>
    </div>
  );
}

/** Where a talk may touch safety: the support line, and that the AI is paused. */
export function SupportNote({
  paused,
  pausedLine = COACHING_AI_PAUSED_LINE,
}: {
  /** The AI is paused for the rest of this talk. */
  paused: boolean;
  pausedLine?: string;
}) {
  return (
    <div className="flex min-w-0 items-start gap-2 rounded-lg border border-border bg-surface/40 p-3">
      <LifeBuoy className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
      <div className="min-w-0 space-y-1 text-sm text-text">
        <p>{COACHING_SUPPORT_LINE}</p>
        {paused && <p className="text-sub">{pausedLine}</p>}
      </div>
    </div>
  );
}

/** What an AI button's hook says about where a press goes. */
export interface AiReach {
  available: boolean;
  reason: ToolAiUnavailableReason | null;
  path: "owner" | "visitor" | null;
}

/**
 * Under a talk's AI button: what it sends (only while a press will send),
 * a visitor's AI uses left today (once the route has said), and why the AI
 * is off while a live room is open in this browser.
 */
export function AiNotices({
  ai,
  line,
  sending,
}: {
  ai: AiReach;
  /** What a press sends, word for word from the notice module. */
  line: string;
  /** The talk sends at all (not guide-only). */
  sending: boolean;
}) {
  const quota = useAgentStore((s) => s.visitorQuota);
  const left = sending && ai.path === "visitor" ? messagesLeft(quota) : null;
  const willSend = sending && (ai.available || ai.reason === "loading");
  if (!willSend && left === null && ai.reason !== "live_room") return null;
  return (
    <div className="space-y-1 text-xs text-sub">
      {willSend && <p>{line}</p>}
      {left !== null && (
        <p>{left === 1 ? "1 AI use left today." : `${left} AI uses left today.`}</p>
      )}
      {ai.reason === "live_room" && <p>{TOOL_AI_UNAVAILABLE_TEXT.live_room}</p>}
    </div>
  );
}
