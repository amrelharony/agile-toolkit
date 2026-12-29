"use client";

/**
 * One step of a coaching session, on the sectioned kit's card: its purpose,
 * what's been said (Enter adds a line, a line is edited in place, a delete
 * comes with Undo), the questions to ask, and More from Card Decks. An
 * action (the model's commitment step) takes a due day, shown as "by 12 Dec
 * 2026", with "Past its date" once that day has gone while the session is
 * open (a done one isn't chased, as dueActions). On a session about
 * your own situation, its Reality, Options and Will lines (GROW) or
 * Know-how and Action lines (OSKAR) can go on to an impediment or a retro
 * topic; an example's never do, and a session with someone you coach never
 * sends.
 *
 * Every change goes through the page's `write`, which refuses a row too
 * big to save; the card then shows the reason.
 */

import { Copy } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { SendToMenu } from "@/components/handoff/send-to-menu";
import { SectionItemsCard } from "@/components/sectioned/section-items-card";
import { DayInput } from "@/components/shared/day-input";
import { IconButton } from "@/components/ui/icon-button";
import { COACHING_STUDIO_ACTIONS } from "@/lib/history/event-actions";
import { fillFrame, type CoachStepDef } from "@/lib/coaching/models";
import {
  dayLabel,
  dayProblem,
  isPastDue,
  lineSendProblem,
  lineSource,
  shortText,
  stepItems,
  stepSends,
  withDue,
  withItemLinks,
  withStepItems,
} from "@/lib/coaching/model";
import {
  COACHING_MAX,
  type CoachingItem,
  type HandoffLink,
  type HandoffRouteId,
} from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { copyToClipboard } from "@/lib/utils/clipboard";
import { stepArt } from "@/lib/ink/drawings/options/coaching-studio";
import type { SessionHandle } from "./coaching-handle";
import { DeckCards } from "./deck-cards";

/** Where a coaching line can go. */
const SEND_ROUTES: readonly HandoffRouteId[] = ["impediment", "retro-topic"];

/** An action's due day: set or change it, read as "by 12 Dec 2026", flagged once it has passed. */
function DueField({
  item,
  today,
  disabled,
  onSet,
}: {
  item: CoachingItem;
  today: string;
  disabled: boolean;
  onSet: (day: string | null) => void;
}) {
  // A done session's actions aren't chased, as its header and next steps don't.
  const past = !disabled && isPastDue(item, today);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-sub">
      {!disabled && (
        <>
          <span aria-hidden="true">Due</span>
          <DayInput
            label={`Due day for “${shortText(item.text, 40) || "this action"}”`}
            value={item.due ?? ""}
            validate={dayProblem}
            onCommit={(day) => onSet(day || null)}
            inputClassName="h-11 w-auto pointer-fine:md:h-8"
          />
        </>
      )}
      {item.due && <span>by {dayLabel(item.due)}</span>}
      {past && (
        <span
          data-past-due
          className="rounded-full bg-warning/10 px-2 py-0.5 font-medium text-warning"
        >
          Past its date
        </span>
      )}
    </div>
  );
}

/** The step's questions; Clean Language's are filled with the word picked, each with Copy. */
function Questions({
  def,
  word,
  copyable,
}: {
  def: CoachStepDef;
  word: string;
  copyable: boolean;
}) {
  const announce = useAnnounce();
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-sub">Questions to ask</p>
      <ul aria-label={`Questions to ask: ${def.label}`} className="space-y-1">
        {def.questions.map((q) => {
          const text = copyable ? fillFrame(q, word) : q;
          return (
            <li key={q} className="flex min-w-0 items-start gap-1 text-sm text-text">
              <span className="min-w-0 flex-1 break-words py-1">{text}</span>
              {copyable && (
                <IconButton
                  label={`Copy “${text}”`}
                  icon={<Copy className="h-4 w-4" />}
                  variant="ghost"
                  onClick={() => {
                    void copyToClipboard(text).then((ok) =>
                      announce(
                        ok ? "Copied the question." : "Couldn't copy. Select the words instead."
                      )
                    );
                  }}
                />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * Why the example's lines can't be sent stands under Send and Delete, not between
 * them: at the right with them where a line has room for them beside its words.
 */
const REASON_UNDER =
  "@container [&_[data-slot=actions]>span]:order-last [&_[data-slot=actions]>span]:basis-full sm:[&_[data-slot=actions]]:max-w-full sm:@[25rem]:[&_[data-slot=actions]]:max-w-[max(45%,10rem)] sm:@[25rem]:[&_[data-slot=actions]]:justify-end sm:@[25rem]:[&_[data-slot=actions]>span]:text-right";

export function StepCard({
  handle,
  def,
  today,
  word = "",
  className,
}: {
  handle: SessionHandle;
  def: CoachStepDef;
  /** Today (YYYY-MM-DD), "" while the page hydrates. */
  today: string;
  /** Clean Language: the person's word the questions ask about. */
  word?: string;
  className?: string;
}) {
  const { record: s, write, log, example } = handle;
  const items = stepItems(s, def.id);
  const done = s.status === "done";
  const sends = stepSends(s, def.id);

  const onChange = (next: CoachingItem[]): string | void => {
    const before = stepItems(s, def.id).length;
    const w = write((cur, now) => withStepItems(cur, def.id, next, now));
    if (!w.ok) return w.message ?? undefined;
    if (next.length > before) {
      log(COACHING_STUDIO_ACTIONS.LINES_ADDED, {
        sessionId: s.id,
        step: def.id,
        count: next.length - before,
      });
    }
  };
  const update = (fn: (items: readonly CoachingItem[]) => CoachingItem[]): string | void => {
    const w = write((cur, now) => withStepItems(cur, def.id, fn(stepItems(cur, def.id)), now));
    if (!w.ok) return w.message ?? undefined;
  };

  const setLinks =
    (item: CoachingItem) =>
    (change: (links: readonly HandoffLink[] | undefined) => HandoffLink[]) => {
      let before: readonly HandoffLink[] = [];
      const w = write((cur, now) =>
        withItemLinks(
          cur,
          item.id,
          (links) => {
            before = links ?? [];
            return change(links);
          },
          now
        )
      );
      if (!w.ok) return;
      const after = stepItems(w.record, def.id).find((i) => i.id === item.id)?.sentTo ?? [];
      for (const link of after) {
        const was = before.find((l) => l.route === link.route);
        if (!was || was.targetId !== link.targetId) {
          log(COACHING_STUDIO_ACTIONS.LINE_SENT, { sessionId: s.id, route: link.route });
        }
      }
    };

  const renderExtras = def.commitment
    ? (item: CoachingItem) => (
        <DueField
          item={item}
          today={today}
          disabled={done}
          onSet={(day) => write((cur, now) => withDue(cur, item.id, day, now))}
        />
      )
    : undefined;

  const renderActions = sends
    ? (item: CoachingItem) => {
        const problem = lineSendProblem(s, item);
        // The example's reason shows once, beside the first line's menu.
        const reason = problem && (example ? item.id === items[0]?.id : true) ? problem : null;
        return (
          <SendToMenu
            routes={SEND_ROUTES}
            item={lineSource(s, item)}
            sentTo={item.sentTo}
            getLinks={() => {
              const cur = handle.read();
              return cur ? stepItems(cur, def.id).find((i) => i.id === item.id)?.sentTo : undefined;
            }}
            onLinksChange={setLinks(item)}
            disabled={problem !== null}
            disabledReason={reason}
          />
        );
      }
    : undefined;

  return (
    <SectionItemsCard<CoachingItem>
      def={def}
      art={stepArt(s.model, def.id)}
      items={items}
      itemMax={COACHING_MAX.item}
      onChange={onChange}
      update={update}
      disabled={done}
      renderExtras={renderExtras}
      renderActions={renderActions}
      className={cn(REASON_UNDER, className)}
    >
      <Questions def={def} word={word} copyable={s.model === "clean"} />
      <DeckCards ids={def.cards ?? []} stepLabel={def.label} />
    </SectionItemsCard>
  );
}
