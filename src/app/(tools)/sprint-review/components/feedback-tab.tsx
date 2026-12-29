"use client";

/**
 * Tab 2 — Stakeholder Feedback. The review's date (backdatable), a form
 * that records nothing until who, what kind and what are filled in, the
 * feedback edited in place, and a summary by category. A piece of
 * feedback becomes a backlog story through the backlog-story hand-off
 * (never from the example), and the item then links to that story.
 * "Run a feedback room" opens an Audience Wall room for the stakeholders
 * (feedback-room.tsx); its posts join the feedback only on Save round. Once
 * opened, the room's panel stays (its own End room and Close end it), and
 * the page keeps this tab mounted while another tab shows (`onRoomOpen`),
 * so a look at the Demo Script between rounds loses nothing.
 */

import { useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "@/components/motion/transition-link";
import { BookCheck, MessageSquare, MessagesSquare, Pencil, Trash2 } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { Balloon } from "@/components/ink/balloon";
import { InkArt } from "@/components/ink/ink-art";
import { PersonBadge } from "@/components/ink/person-badge";
import { SendToMenu } from "@/components/handoff/send-to-menu";
import { part } from "@/components/shared/page-part";
import { SectionCard } from "@/components/shared/section-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { SPRINT_REVIEW_ACTIONS } from "@/lib/history/event-actions";
import { getHandoffRoute, liveLink } from "@/lib/handoffs/registry";
import type { HandoffLink, HandoffSource } from "@/lib/handoffs/types";
import { SAID, THE_ROOM } from "@/lib/ink/drawings/options/sprint-review";
import { hasSyntheticDates } from "@/lib/sprints/series";
import { cn } from "@/lib/utils";
import { removeWithUndo } from "@/lib/utils/undoable";
import type { Story } from "@/lib/stores/workspace-types";
import {
  CATEGORY_COLORS,
  CATEGORY_HEADINGS,
  CATEGORY_LABELS,
  CATEGORY_NOTE,
  CATEGORY_TONE,
  FEEDBACK_CATEGORIES,
  FEEDBACK_ROOM_STAKEHOLDER,
} from "../constants";
import { feedbackStoryTitle, isFeedbackCategory, shortName } from "../doc";
import { byData, focusSoon } from "../focus";
import { STORY_STATUS_LABEL, dayLabel } from "../markdown";
import type { FeedbackItem, ReviewSource } from "../types";
import { ReviewDateField } from "./form-fields";
import { FeedbackAddForm, FeedbackEditor, type FeedbackValues } from "./feedback-form";

const ROUTES = ["backlog-story"] as const;

/**
 * The feedback room (an Audience Wall room) loads only when asked for, so
 * the review page doesn't carry the room kit for everyone.
 */
const FeedbackRoomLazy = dynamic(
  part(() => import("./feedback-room").then((m) => m.FeedbackRoom)),
  {
    ssr: false,
    loading: () => (
      <p role="status" className="text-sm text-sub">
        Loading the feedback room…
      </p>
    ),
  }
);

export function FeedbackTab({
  source,
  onRoomOpen,
}: {
  source: ReviewSource;
  /** The feedback room's panel opened: the page keeps this tab mounted from now on. */
  onRoomOpen?: () => void;
}) {
  const { doc, writer, sprint, example, stored } = source;
  const items = doc.feedbackItems;
  const { log } = useHistoryLogger("sprint-review");
  const announce = useAnnounce();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [roomOpen, setRoomOpen] = useState(false);
  const roomHeadingRef = useRef<HTMLHeadingElement>(null);
  const addRef = useRef<HTMLDivElement>(null);

  const updateItems = (fn: (list: readonly FeedbackItem[]) => FeedbackItem[]) =>
    writer.update((d) => ({ ...d, feedbackItems: fn(d.feedbackItems) }));

  function setMeetingDate(value: string) {
    if (value === doc.meetingDate) return;
    // Clearing the date of a review that doesn't exist yet isn't an edit.
    if (!value && !stored) return;
    writer.update((d) => ({ ...d, meetingDate: value }));
  }

  function add(values: FeedbackValues) {
    updateItems((list) => [...list, { id: crypto.randomUUID(), ...values }]);
    // Cross-tool consumers (the "Last 30 days" banner) read this event.
    if (!example) log(SPRINT_REVIEW_ACTIONS.FEEDBACK_ADDED, { category: values.category });
    announce(
      `Recorded ${CATEGORY_LABELS[values.category].toLowerCase()} feedback from ${values.stakeholder}.`
    );
  }

  // Saved or cancelled, the editor closes: focus goes back to the item's Edit button.
  function closeEditor(item: FeedbackItem) {
    setEditingId(null);
    focusSoon(() => byData("feedback-edit", item.id));
  }

  function save(item: FeedbackItem, values: FeedbackValues) {
    closeEditor(item);
    updateItems((list) => list.map((f) => (f.id === item.id ? { ...f, ...values } : f)));
  }

  function remove(item: FeedbackItem, index: number) {
    // Focus moves on to the next item (else the previous one), or to the
    // add form once there is no feedback left.
    const neighbour = items[index + 1] ?? items[index - 1];
    removeWithUndo<FeedbackItem>({
      label: item.stakeholder.trim()
        ? `Deleted feedback from ${shortName(item.stakeholder)}`
        : "Deleted feedback",
      update: updateItems,
      match: (f) => f.id === item.id,
    });
    focusSoon(() =>
      neighbour
        ? byData("feedback-edit", neighbour.id)
        : addRef.current?.querySelector<HTMLElement>("input")
    );
  }

  /** Record where an item was sent (the send, or its Undo). */
  const setLinks =
    (item: FeedbackItem) =>
    (update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]) =>
      updateItems((list) =>
        list.map((f) => (f.id === item.id ? { ...f, sentTo: update(f.sentTo) } : f))
      );

  const handoff = (item: FeedbackItem): HandoffSource => ({
    title: feedbackStoryTitle(item.feedback),
    description: `${isFeedbackCategory(item.category) ? CATEGORY_LABELS[item.category] : "Feedback"} from ${item.stakeholder.trim() || "a stakeholder"} at the ${sprint ? `${sprint.name} ` : ""}review.`,
    sourceRef: { tool: "sprint-review", id: item.id, doc: doc.id },
  });

  const written = items.filter((f) => f.feedback.trim());
  // The old Velocity placeholder dates (Jan 2020) aren't a real end date.
  const hint =
    sprint && !hasSyntheticDates(sprint)
      ? `${sprint.name} ends ${dayLabel(sprint.endDate) ?? "on its last day"}. Backdate it if the review has already happened.`
      : "Backdate it if the review has already happened.";

  return (
    <div className="space-y-6">
      <SectionCard title="Feedback" icon={MessageSquare} contentClassName="space-y-5">
        <ReviewDateField
          label="Review date"
          hint={hint}
          className="max-w-xs"
          value={doc.meetingDate}
          onCommit={setMeetingDate}
        />

        {items.length === 0 ? (
          <p className="text-sm text-sub">
            No feedback yet. Write down what stakeholders say as they see the increment.
          </p>
        ) : (
          <ul className="space-y-4" aria-label="Feedback">
            {items.map((item, i) => (
              <li
                key={item.id}
                className={cn(
                  editingId === item.id && "rounded-lg border border-border bg-card p-3"
                )}
              >
                {editingId === item.id ? (
                  <FeedbackEditor
                    item={item}
                    onSave={(values) => save(item, values)}
                    onCancel={() => closeEditor(item)}
                  />
                ) : (
                  <FeedbackRow
                    item={item}
                    stories={source.stories}
                    canSend={!example}
                    handoff={handoff(item)}
                    onLinksChange={setLinks(item)}
                    getLinks={() =>
                      writer.read().feedbackItems.find((f) => f.id === item.id)?.sentTo
                    }
                    onEdit={() => setEditingId(item.id)}
                    onRemove={() => remove(item, i)}
                  />
                )}
              </li>
            ))}
          </ul>
        )}

        <div className="space-y-3 border-t border-border pt-4">
          <h3
            ref={roomHeadingRef}
            tabIndex={-1}
            className="text-sm font-medium text-text outline-none"
          >
            Feedback room
          </h3>
          {example ? (
            <p className="text-sm text-sub">
              Pick your own sprint&apos;s review to run a feedback room: the example keeps nothing.
            </p>
          ) : roomOpen ? (
            // Stays once opened: a live room ends only through its own End room.
            <FeedbackRoomLazy source={source} />
          ) : (
            <Button
              type="button"
              variant="outline"
              className="gap-1.5"
              onClick={() => {
                setRoomOpen(true);
                onRoomOpen?.();
                // The button gives way to the room's panel: focus its heading.
                window.setTimeout(() => roomHeadingRef.current?.focus(), 0);
              }}
            >
              <MessagesSquare className="h-4 w-4" aria-hidden="true" />
              Run a feedback room
            </Button>
          )}
        </div>

        <div ref={addRef} className="border-t border-border pt-4">
          <h3 className="mb-3 text-sm font-medium text-text">Add feedback</h3>
          <FeedbackAddForm onAdd={add} />
        </div>
      </SectionCard>

      {written.length > 0 && (
        <SectionCard
          title="Feedback by kind"
          contentClassName="grid grid-cols-1 items-start gap-x-6 gap-y-5 md:grid-cols-[repeat(auto-fit,minmax(14rem,1fr))]"
        >
          {FEEDBACK_CATEGORIES.map((cat) => {
            const group = written.filter((f) => f.category === cat);
            if (group.length === 0) return null;
            return (
              <section key={cat} aria-label={CATEGORY_HEADINGS[cat]} className="min-w-0">
                <div className="mb-2.5 flex items-center gap-2.5">
                  <InkArt drawing={SAID[cat]} still rich className="h-11 w-11 shrink-0" />
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    <Badge className={cn("border text-xs", CATEGORY_COLORS[cat])}>
                      {CATEGORY_HEADINGS[cat]}
                    </Badge>
                    <span className="text-xs text-sub">
                      {group.length} {group.length === 1 ? "item" : "items"}
                    </span>
                  </div>
                </div>
                <ul className="space-y-2.5">
                  {group.map((item) => (
                    <li key={item.id} className="ink-note px-3 py-2" style={CATEGORY_NOTE[cat]}>
                      <p className="mb-0.5 break-words text-xs text-sub">
                        {item.stakeholder.trim() || "Unnamed stakeholder"}
                      </p>
                      <p className="break-words text-sm text-text">{item.feedback}</p>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </SectionCard>
      )}
    </div>
  );
}

/** One piece of feedback: kind, who and what, where it went, actions. */
function FeedbackRow({
  item,
  stories,
  canSend,
  handoff,
  onLinksChange,
  getLinks,
  onEdit,
  onRemove,
}: {
  item: FeedbackItem;
  stories: readonly Story[];
  canSend: boolean;
  handoff: HandoffSource;
  onLinksChange: (update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]) => void;
  getLinks: () => readonly HandoffLink[] | undefined;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const category = isFeedbackCategory(item.category) ? item.category : null;
  const who = item.stakeholder.trim() || "Unnamed stakeholder";
  const link = canSend ? liveLink(item.sentTo, "backlog-story") : undefined;
  const story = link ? stories.find((s) => s.id === link.targetId) : undefined;
  return (
    <div className="flex flex-wrap items-end gap-x-3 gap-y-1">
      <div className="min-w-0 flex-1 basis-56">
        {/* Who said it is read first and stands under the balloon, at its tail. */}
        <div className="flex flex-col-reverse">
          <div className="flex min-w-0 items-center gap-2 text-xs text-sub">
            {item.stakeholder.trim() === FEEDBACK_ROOM_STAKEHOLDER ? (
              <InkArt drawing={THE_ROOM} still className="ml-1 h-9 w-9 shrink-0" />
            ) : (
              <PersonBadge name={item.stakeholder} className="ml-1" />
            )}
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              {category ? (
                <Badge className={cn("border text-xs", CATEGORY_COLORS[category])}>
                  {CATEGORY_LABELS[category]}
                </Badge>
              ) : (
                <Badge variant="outline" className="text-xs">
                  Not categorised
                </Badge>
              )}
              <span className={cn("min-w-0", item.stakeholder.trim() ? "text-text" : "italic")}>
                {who}
              </span>
            </div>
          </div>
          <Balloon
            tone={category ? CATEGORY_TONE[category] : undefined}
            className="min-w-36 max-w-full self-start"
          >
            <p
              className={cn(
                "break-words text-sm",
                item.feedback.trim() ? "text-text" : "italic text-sub"
              )}
            >
              {item.feedback.trim() || "Nothing written yet"}
            </p>
          </Balloon>
        </div>
        {link && (
          <Link
            href={getHandoffRoute("backlog-story").targetHref(link.targetId)}
            className="min-touch-coarse inline-flex max-w-full items-center gap-1 py-1 text-xs text-success underline-offset-2 [overflow-wrap:anywhere] hover:underline"
          >
            <BookCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {story ? `On the backlog: “${shortName(story.title, 60)}”` : "On the backlog"}
            {story &&
              story.status !== "backlog" &&
              ` · ${STORY_STATUS_LABEL[story.status] ?? story.status}`}
          </Link>
        )}
      </div>
      <span className="flex shrink-0 flex-wrap items-center">
        {canSend && item.feedback.trim() && (
          <SendToMenu
            routes={ROUTES}
            item={handoff}
            sentTo={item.sentTo}
            onLinksChange={onLinksChange}
            getLinks={getLinks}
            itemLabels={{ "backlog-story": "Backlog story" }}
          />
        )}
        <IconButton
          label={`Edit feedback from ${who}`}
          icon={<Pencil className="h-4 w-4" />}
          className="text-sub hover:text-text"
          data-feedback-edit={item.id}
          onClick={onEdit}
        />
        <IconButton
          label={`Delete feedback from ${who}`}
          icon={<Trash2 className="h-4 w-4" />}
          className="text-sub hover:text-danger"
          onClick={onRemove}
        />
      </span>
    </div>
  );
}
