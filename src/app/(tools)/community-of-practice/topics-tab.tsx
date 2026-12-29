"use client";

/**
 * The Topics tab: the backlog the group votes on, most votes first (equal
 * votes, oldest first; a vote never moves its row, the Re-sort chip does).
 * Add a topic, Ask Amr for topic ideas (or Ideas
 * without AI), vote on it here ("Add a vote to …", "Take a vote from …", or
 * type the count) or in Quick Vote (a poll link, its data after the #), set
 * its status, and Plan a session on this in Training Planner, which then
 * shows "Planned in Training Planner: …". A topic done in a session that was
 * removed reads "Done (session removed)". Topics sent from Training Planner
 * show where they came from.
 */

import { useEffect, useRef, useState } from "react";
import Link from "@/components/motion/transition-link";
import { Minus, Plus, Trash2, Vote } from "lucide-react";
import { AiButton, AiSuggestions } from "@/components/ai";
import { SourceLink } from "@/components/handoff/source-link";
import { InkTick } from "@/components/ink/ink-tick";
import { AmrBeside } from "@/components/shared/amr-still";
import { BlurInput } from "@/components/shared/blur-fields";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { ResortChip } from "@/components/shared/resort-chip";
import { PersonPicker } from "@/components/team/person-picker";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useStableOrder } from "@/hooks/use-stable-order";
import type { AiSource } from "@/lib/ai/task-types";
import {
  communityTopicsTask,
  topicIdeasInputFor,
  type TopicIdeasOutput,
} from "@/lib/ai/tasks/community-of-practice.lite";
import { useToolAi } from "@/lib/ai/use-tool-ai";
import {
  TOPIC_STATE_TEXT,
  TOPIC_STATUS_LABELS,
  clampVotes,
  newPartId,
  orderedTopics,
  plural,
  shortText,
  topicState,
  withTopic,
  withTopicPatch,
  withTopicStatus,
} from "@/lib/community/model";
import { COMMUNITY_OF_PRACTICE_ACTIONS } from "@/lib/history/event-actions";
import { AMR_NOTHING_YET } from "@/lib/mascot/pictures/nothing-yet";
import { COMMUNITY_TOPICS_AI_LINE } from "@/lib/site/community-disclosure";
import {
  COMMUNITY_TOPIC_STATUSES,
  TOOL_LIST_MAX,
  TOOL_TEXT_MAX,
  type CommunitySession,
  type CommunityTopic,
  type CommunityTopicStatus,
  type TrainingPlan,
} from "@/lib/stores/workspace-types";
import { plansFromTopic } from "@/lib/training/read";
import type { Validation } from "@/lib/utils/form";
import { removeWithUndo, undoable } from "@/lib/utils/undoable";
import { storedTopicTitle, topicKey, type TopicRefusal } from "@/lib/community/topics";
import { SelectField } from "./fields";
import type { CommunityHandle } from "./handle";
import { VoteDots } from "./vote-dots";

const STATUS_OPTIONS = COMMUNITY_TOPIC_STATUSES.map((s) => ({
  value: s,
  label: TOPIC_STATUS_LABELS[s],
}));

type PollModule = typeof import("@/lib/community/poll");

/**
 * The poll link's module, loaded after the tab shows: Quick Vote's link
 * helpers bring its round checks, which the page needs for nothing else.
 */
function usePollModule(): PollModule | null {
  const [mod, setMod] = useState<PollModule | null>(null);
  useEffect(() => {
    let live = true;
    import("@/lib/community/poll")
      .then((m) => {
        if (live) setMod(m);
      })
      .catch(() => {
        /* offline or a stale chunk: the poll link stays away */
      });
    return () => {
      live = false;
    };
  }, []);
  return mod;
}

/** A stepper that can't step: greyed, but still focusable. */
const STEP_OFF = "aria-disabled:cursor-not-allowed aria-disabled:opacity-50";

/** What the page says when the kit's topic rule refuses a topic. */
export const TOPIC_REFUSAL_TEXT: Record<TopicRefusal | "blank", string> = {
  // The cap counts every stored topic, dropped and done ones too: only a delete frees a place.
  full: `This community's topic list is full (${TOOL_LIST_MAX.communityTopics}). Delete one first.`,
  duplicate: "This community already has that topic.",
  too_big: "This community is too big to save another topic. Shorten or remove some of its lines.",
  blank: "Write the topic first.",
};

/** The ideas button's two labels: with AI, and without (what it reads while AI is off or loading). */
const IDEAS_LABEL = "Ask Amr for topic ideas";
const IDEAS_FALLBACK_LABEL = "Ideas without AI";

interface TopicDraft {
  title: string;
  detail: string;
  proposedBy: string;
}

const EMPTY_TOPIC: TopicDraft = { title: "", detail: "", proposedBy: "" };

export function validateTopic(d: TopicDraft): Validation<TopicDraft, keyof TopicDraft> {
  const errors: Partial<Record<keyof TopicDraft, string>> = {};
  const title = d.title.replace(/\s+/g, " ").trim();
  if (!title) errors.title = "Write the topic.";
  else if (title.length > TOOL_TEXT_MAX.short) {
    errors.title = `Keep the topic to ${TOOL_TEXT_MAX.short} characters.`;
  }
  if (d.detail.trim().length > TOOL_TEXT_MAX.capture) {
    errors.detail = `Keep the detail to ${TOOL_TEXT_MAX.capture} characters.`;
  }
  if (d.proposedBy.trim().length > TOOL_TEXT_MAX.short) {
    errors.proposedBy = `Keep the name to ${TOOL_TEXT_MAX.short} characters.`;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, values: { title, detail: d.detail.trim(), proposedBy: d.proposedBy.trim() } };
}

type Idea = TopicIdeasOutput["topics"][number];

function TopicRow({
  topic,
  handle,
  sessionIds,
  plans,
  highlight,
  onRemoved,
}: {
  topic: CommunityTopic;
  handle: CommunityHandle;
  sessionIds: ReadonlySet<string>;
  plans: readonly TrainingPlan[];
  highlight: boolean;
  /** The row went: the tab moves focus somewhere that stays. */
  onRemoved: () => void;
}) {
  const { community: c, write, log, example } = handle;
  const rowRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (!highlight) return;
    rowRef.current?.scrollIntoView?.({ block: "center" });
    rowRef.current?.focus();
  }, [highlight]);
  const words = shortText(topic.title, 60);
  const state = topicState(topic, sessionIds);
  const planned = example ? [] : plansFromTopic(plans, topic.id);
  /** Why the last change to this topic wasn't saved (gone, or too big to save). */
  const [problem, setProblem] = useState<string | null>(null);
  // Typed votes that come down to the ones it has save nothing: a new round shows those again.
  const [votesRound, setVotesRound] = useState(0);

  const setVotes = (votes: number) => {
    const n = clampVotes(votes);
    if (n === topic.votes) {
      setVotesRound((r) => r + 1);
      return;
    }
    const w = write((cur, now) => withTopicPatch(cur, topic.id, (t) => ({ ...t, votes: n }), now));
    setProblem(w.ok ? null : w.message);
    if (!w.ok) return;
    const total = (w.community.topics ?? []).reduce((a, t) => a + t.votes, 0);
    log(COMMUNITY_OF_PRACTICE_ACTIONS.VOTES_SET, { topics: 1, votes: total });
  };
  const setStatus = (status: CommunityTopicStatus) => {
    const w = write((cur, now) => withTopicStatus(cur, topic.id, status, now));
    setProblem(w.ok ? null : w.message);
    if (w.ok) log(COMMUNITY_OF_PRACTICE_ACTIONS.COMMUNITY_UPDATED, { communityId: c.id });
  };
  const remove = () => {
    removeWithUndo<CommunityTopic>({
      label: `Deleted “${shortText(topic.title)}”`,
      update: (fn) => {
        const w = write((cur, now) => ({ ...cur, topics: fn(cur.topics ?? []), updatedAt: now }));
        if (w.ok) log(COMMUNITY_OF_PRACTICE_ACTIONS.COMMUNITY_UPDATED, { communityId: c.id });
      },
      match: (t) => t.id === topic.id,
    });
    onRemoved();
  };

  return (
    <li
      ref={rowRef}
      tabIndex={-1}
      data-topic={topic.id}
      className="space-y-2 p-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 basis-48">
          <p className="break-words text-sm font-medium text-text">{topic.title}</p>
          <VoteDots votes={topic.votes} />
          {topic.detail && <p className="break-words text-xs text-sub">{topic.detail}</p>}
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-sub">
            {topic.proposedBy && <span className="min-w-0">Proposed by {topic.proposedBy}</span>}
            <SourceLink sourceRef={topic.sourceRef} />
            {state === "done-removed" && <span>{TOPIC_STATE_TEXT["done-removed"]}</span>}
          </div>
          {planned.length > 0 && (
            <p className="mt-1 break-words text-xs text-success">
              Planned in Training Planner: {planned.map((p) => p.title).join("; ")}
            </p>
          )}
        </div>
        {/* A stepper that can't step stays focusable, so the last press never drops focus. */}
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <IconButton
            label={`Take a vote from ${words}`}
            icon={<Minus className="h-4 w-4" />}
            aria-disabled={topic.votes <= 0 || undefined}
            onClick={() => setVotes(topic.votes - 1)}
            className={STEP_OFF}
          />
          <BlurInput
            key={votesRound}
            aria-label={`Votes for ${words}`}
            type="number"
            inputMode="numeric"
            min={0}
            max={999}
            value={String(topic.votes)}
            className="w-20"
            onCommit={(v) => {
              const n = Number(v);
              if (Number.isFinite(n)) setVotes(n);
            }}
          />
          <IconButton
            label={`Add a vote to ${words}`}
            icon={<Plus className="h-4 w-4" />}
            aria-disabled={topic.votes >= 999 || undefined}
            onClick={() => setVotes(topic.votes + 1)}
            className={STEP_OFF}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <SelectField<CommunityTopicStatus>
          label={`Status of ${words}`}
          hideLabel
          value={topic.status}
          options={STATUS_OPTIONS}
          onChange={setStatus}
          className="w-36"
        />
        {topic.status === "done" && <InkTick still prints className="-ml-1 h-7 w-7" />}
        {topic.status === "open" && !example && (
          <Link
            href={`/training-planner?topic=${encodeURIComponent(topic.id)}`}
            className="min-touch-coarse inline-flex items-center text-sm text-accent underline-offset-2 hover:underline"
            aria-label={`Plan a session on this: ${words}`}
          >
            Plan a session on this
          </Link>
        )}
        <IconButton
          label={`Delete ${words}`}
          icon={<Trash2 className="h-4 w-4" />}
          onClick={remove}
          className="ml-auto"
        />
      </div>
      {problem && (
        <p role="alert" className="text-xs text-danger">
          {problem}
        </p>
      )}
    </li>
  );
}

export function TopicsTab({
  handle,
  sessions,
  plans,
  focusTopic,
}: {
  handle: CommunityHandle;
  /** Every session (a topic's done session may be another community's row). */
  sessions: readonly CommunitySession[];
  plans: readonly TrainingPlan[];
  /** A topic a deep link opened: it scrolls into view and takes focus. */
  focusTopic: string | null;
}) {
  const { community: c, read, write, log } = handle;
  const ai = useToolAi(communityTopicsTask);
  const [problem, setProblem] = useState<string | null>(null);
  const [offer, setOffer] = useState<{ ideas: Idea[]; source: AiSource } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const buttonWrap = useRef<HTMLDivElement>(null);
  const listHeading = useRef<HTMLHeadingElement>(null);
  // Voting + three times on one topic must not hand the last two to whichever moved under the pointer.
  const {
    ordered: topics,
    isStale,
    resort,
  } = useStableOrder(
    orderedTopics(c),
    (t) => t.id,
    () => 0
  );
  const sessionIds = new Set(sessions.map((s) => s.id));
  const pollModule = usePollModule();
  const poll = pollModule ? pollModule.topicPollHref(c) : null;

  /** Add one topic through the kit's rule: its id, or the refusal's sentence. */
  const addOne = (input: {
    title: string;
    detail?: string;
    proposedBy?: string;
  }): { topicId: string } | string => {
    let refused: string | null = null;
    let topicId = "";
    const w = write((cur, now) => {
      const r = withTopic(cur, input, newPartId(), now);
      if (typeof r === "string") {
        refused = TOPIC_REFUSAL_TEXT[r];
        return null;
      }
      topicId = r.topic.id;
      return r.community;
    });
    if (!w.ok) return refused ?? w.message ?? TOPIC_REFUSAL_TEXT.blank;
    return { topicId };
  };

  const form = useItemForm<TopicDraft, TopicDraft, keyof TopicDraft>({
    initial: EMPTY_TOPIC,
    validate: validateTopic,
    // A refused add keeps what was typed: the form starts again only once the topic is in.
    resetOnSave: false,
    onSave: (v) => {
      const r = addOne({
        title: v.title,
        detail: v.detail || undefined,
        proposedBy: v.proposedBy || undefined,
      });
      if (typeof r === "string") {
        setProblem(r);
        return;
      }
      setProblem(null);
      form.reset();
      log(COMMUNITY_OF_PRACTICE_ACTIONS.TOPIC_ADDED, { source: "typed", count: 1 });
    },
  });

  /** Accept ideas: each added through the rule; the refused ones stay offered. */
  const acceptIdeas = (ideas: readonly Idea[]): number[] => {
    if (!offer) return [];
    const source = offer.source === "ai" ? "ai" : "starter";
    const added: string[] = [];
    const refusedAt: number[] = [];
    let reason: string | null = null;
    ideas.forEach((idea, i) => {
      const r = addOne({ title: idea.title, detail: idea.why || undefined });
      if (typeof r === "string") {
        refusedAt.push(i);
        reason ??= r;
      } else added.push(r.topicId);
    });
    setNote(reason);
    if (added.length > 0) {
      log(COMMUNITY_OF_PRACTICE_ACTIONS.TOPIC_ADDED, { source, count: added.length });
      // Already added: the toast offers Undo of exactly these topics.
      undoable({
        label: `Added ${plural(added.length, "topic")}`,
        kind: "success",
        id: "cop-topic-ideas",
        apply: () => {},
        revert: () => {
          const drop = new Set(added);
          write((cur, now) => ({
            ...cur,
            topics: (cur.topics ?? []).filter((t) => !drop.has(t.id)),
            updatedAt: now,
          }));
        },
      });
    }
    return refusedAt;
  };

  return (
    <div className="space-y-5">
      <ItemForm
        form={form}
        submitLabel="Add topic"
        submitIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
        className="space-y-3 rounded-md border border-dashed border-border p-3 @container"
      >
        <div className="grid gap-3 @lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Field label="Topic" error={form.errors.title} required className="min-w-0">
            {(props) => (
              <Input
                {...props}
                value={form.draft.title}
                maxLength={TOOL_TEXT_MAX.short}
                placeholder="e.g. Contract tests between services"
                onChange={(e) => form.update({ title: e.target.value })}
              />
            )}
          </Field>
          <PersonPicker
            label="Proposed by"
            value={form.draft.proposedBy}
            onChange={(proposedBy) => form.update({ proposedBy })}
            error={form.errors.proposedBy}
            offerAddToRoster={false}
            hideExamples
          />
        </div>
        <Field label="Detail" error={form.errors.detail}>
          {(props) => (
            <Textarea
              {...props}
              rows={2}
              value={form.draft.detail}
              maxLength={TOOL_TEXT_MAX.capture}
              onChange={(e) => form.update({ detail: e.target.value })}
            />
          )}
        </Field>
      </ItemForm>
      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}

      <div ref={buttonWrap} className="space-y-2">
        <AiButton
          task={communityTopicsTask}
          label={IDEAS_LABEL}
          fallbackLabel={IDEAS_FALLBACK_LABEL}
          input={() => {
            const cur = read() ?? c;
            return topicIdeasInputFor(
              cur,
              sessions.filter((s) => s.communityId === cur.id)
            );
          }}
          onResult={(data, meta) => {
            // Keep refuses a title the community already has, whatever its status;
            // the input leaves out dropped topics and all but the newest, so the
            // answer (AI or not) is checked against every topic here.
            const have = new Set(((read() ?? c).topics ?? []).map((t) => topicKey(t.title)));
            setNote(null);
            setOffer({
              ideas: data.topics.filter((i) => !have.has(topicKey(storedTopicTitle(i.title)))),
              source: meta.source,
            });
          }}
        />
        {(ai.available || ai.reason === "loading") && (
          <p className="text-xs text-sub">{COMMUNITY_TOPICS_AI_LINE}</p>
        )}
      </div>
      {offer && offer.ideas.length === 0 && (
        <p role="status" className="text-sm text-sub">
          No new ideas: the community already has these topics.
        </p>
      )}
      {offer && offer.ideas.length > 0 && (
        <AiSuggestions<Idea>
          items={offer.ideas}
          source={offer.source}
          title="Topic ideas"
          render={(idea) => ({ title: idea.title, detail: idea.why })}
          itemKey={(idea) => idea.title}
          onAccept={(idea) => acceptIdeas([idea]).length === 0}
          onAcceptAll={(ideas) => acceptIdeas(ideas)}
          onDismiss={() => setOffer(null)}
          returnFocus={() => buttonWrap.current?.querySelector<HTMLButtonElement>("button") ?? null}
        />
      )}
      {note && (
        <p role="status" className="text-sm text-sub">
          {note}
        </p>
      )}

      {pollModule && (
        <div className="space-y-1">
          {poll ? (
            <>
              <Link
                href={poll}
                className="min-touch-coarse inline-flex items-center gap-1.5 text-sm text-accent underline-offset-2 hover:underline"
              >
                <Vote className="h-4 w-4" aria-hidden="true" />
                Vote in Quick Vote
              </Link>
              <p className="text-xs text-sub">{pollModule.POLL_SHORTENED_LINE}</p>
            </>
          ) : (
            <p className="text-xs text-sub">Add two open topics to vote on them in Quick Vote.</p>
          )}
        </div>
      )}

      <h3
        ref={listHeading}
        tabIndex={-1}
        className="text-sm font-semibold text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Topic backlog
      </h3>
      {topics.length === 0 ? (
        <AmrBeside picture={AMR_NOTHING_YET}>
          <p className="text-sm text-sub">
            No topics yet. Use Add topic or {ai.available ? IDEAS_LABEL : IDEAS_FALLBACK_LABEL}{" "}
            above. Open questions sent from Training Planner land here too.
          </p>
        </AmrBeside>
      ) : (
        <ul
          aria-label={`Topics of ${c.name}`}
          className="divide-y divide-border rounded-md border border-border"
        >
          {topics.map((t) => (
            <TopicRow
              key={t.id}
              topic={t}
              handle={handle}
              sessionIds={sessionIds}
              plans={plans}
              highlight={focusTopic === t.id}
              onRemoved={() => listHeading.current?.focus()}
            />
          ))}
        </ul>
      )}
      {/* Below the list, where the votes end; it keeps its place either way (ResortChip). */}
      <ResortChip isStale={isStale} onResort={resort} what="Votes" />
    </div>
  );
}
