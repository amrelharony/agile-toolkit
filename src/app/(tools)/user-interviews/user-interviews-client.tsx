"use client";

import { useMemo, useRef, useState } from "react";
import { nanoid } from "nanoid";
import { Quote } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { CalendarLeaf } from "@/components/ink/calendar-leaf";
import { ChosenTick } from "@/components/ink/choice-picture";
import { InkArt } from "@/components/ink/ink-art";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { KpiGrid } from "@/components/shared/kpi-grid";
import { ResortChip } from "@/components/shared/resort-chip";
import { StatCard } from "@/components/shared/stat-card";
import {
  ExampleNotice,
  LoadExampleButton,
  hasExampleItems,
  isExampleId,
} from "@/components/tool-frame/example-data";
import { useStableOrder } from "@/hooks/use-stable-order";
import { useToday } from "@/hooks/use-today";
import { generateUserInterviewsPrompts } from "@/lib/ai-prompts/user-interviews";
import { useIsOwner } from "@/lib/auth/use-is-owner";
import { liveLink } from "@/lib/handoffs/registry";
import { sendHandoff } from "@/lib/handoffs/send";
import type { HandoffLink } from "@/lib/handoffs/types";
import { INTERVIEW_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import {
  NOTEBOOK,
  PICK_A_SLIP,
  SAID,
  TAKING_PART,
} from "@/lib/ink/drawings/options/user-interviews";
import { unpainted } from "@/lib/ink/unpainted";
import {
  UI_ID,
  participantCount,
  quoteOpportunitySource,
  quotesTagged,
  themeCounts,
  type RenameChoice,
} from "@/lib/interviews/model";
import { AMR_INTERVIEW } from "@/lib/mascot/pictures/interview";
import { treeNodes } from "@/lib/opportunity-tree/model";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type {
  Interview,
  InterviewQuote,
  OpportunityTree,
  UserInterviewLog,
  Workspace,
} from "@/lib/stores/workspace-types";
import { useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { cn } from "@/lib/utils";
import { toast } from "@/lib/utils/toast";
import { removeWithUndo, undoable } from "@/lib/utils/undoable";
import { useShallow } from "zustand/react/shallow";
import { buildExample } from "./example";
import {
  applyInterviewValues,
  participantsOf,
  renamedSince,
  saveInterviewInLog,
  undoSave,
  type InterviewValues,
  type PageRename,
  type Participants,
  type QuoteValues,
} from "./form";
import { InterviewPane } from "./interview-pane";
import { interviewsToMarkdown } from "./markdown";
import { QuoteMarks, SpeakerBadge } from "./marks";
import { NewInterviewForm } from "./new-interview-form";
import { TaggedQuotes, ThemePanel } from "./themes";
import { compareInterviews, logView } from "./view";

// Stable empty lists: zustand re-renders forever on a selector that
// returns a fresh array each call.
const NO_LOGS: UserInterviewLog[] = [];
const NO_TREES: OpportunityTree[] = [];
const NONE: Interview[] = [];

const NOTHING_SAID = unpainted(SAID);

const keyOf = (i: Interview) => i.id;
const nameOf = (i: Pick<Interview, "participant">) =>
  i.participant?.trim() || "an unnamed participant";
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * User Interview Log: interviews and the tagged quotes from them. A theme
 * counts the participants who raised it, not the quotes (lib/interviews,
 * as tool.user_interviews counts it); a theme opens the quotes behind it
 * across interviews. Anonymising (on by default) numbers the participants
 * and redacts context, quotes, tags and theme names in that view (the
 * interview list beside it included), every export and the AI prompt, all
 * read from the one logView. A quote can be raised as an opportunity on
 * the Opportunity Tree, with its redacted words and the participant's
 * name in them read as "the participant" (a surname alone or anyone
 * else's name stays as typed: quoteOpportunitySource). Renaming a participant offers to carry the new name
 * into that interview's context and quotes and into the tags that hold the
 * old one, naming each tag, so the old name isn't left where the
 * anonymiser no longer looks for it; Undo takes such a rename back. What
 * a delete's Undo, or an open quote editor, puts back takes each rename
 * made since (renamedSince); a delete's Undo takes this page's renames
 * with the boxes each was saved with, an agent's with both ticked.
 */
export function UserInterviewsClient() {
  const hydrated = useWorkspaceHydrated();
  const logs = useWorkspaceStore((s) => s.userInterviewLogs) ?? NO_LOGS;
  const trees = useWorkspaceStore((s) => s.opportunityTrees) ?? NO_TREES;
  const interviews = logs.find((d) => d.id === UI_ID)?.interviews ?? NONE;
  const nodes = treeNodes(trees);
  const today = useToday();
  const { log } = useHistoryLogger("user-interviews");
  const announce = useAnnounce();
  // Only the owner's data leaves the browser (cloud sync is owner-only).
  const isOwner = useIsOwner();
  const [selected, setSelected] = useState<string | null>(null);
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [anonymise, setAnonymise] = useState(true);
  const paneRef = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const themesRef = useRef<HTMLDivElement>(null);
  // Each rename made here, numbered, with its boxes; an undone one leaves.
  // A delete's Undo makes those since the delete again, each with its own
  // boxes, on what it puts back (renamedSince).
  const renames = useRef<{ n: number; step: PageRename }[]>([]);
  const renameCount = useRef(0);
  const renamesAfter = (n: number) => renames.current.filter((r) => r.n > n).map((r) => r.step);

  const themes = useMemo(() => themeCounts(interviews), [interviews]);
  const people = useMemo(() => participantCount(interviews), [interviews]);
  // Every anonymised reading on the page and in its exports comes from this one view.
  const view = useMemo(() => logView(interviews, anonymise), [interviews, anonymise]);
  const shownAs = (i: Interview) => view.byId.get(i.id) ?? i;
  const tag = activeTag && themes.some((t) => t.tag === activeTag) ? activeTag : null;
  const listed = useMemo(
    () => (tag ? interviews.filter((i) => quotesTagged([i], tag).length > 0) : interviews),
    [interviews, tag]
  );
  // Newest first; editing a day doesn't move the row until "Re-sort".
  const { ordered, isStale, resort } = useStableOrder(listed, keyOf, compareInterviews);
  const active = interviews.find((i) => i.id === selected) ?? null;
  const quoteCount = interviews.reduce((n, i) => n + (i.quotes ?? []).length, 0);

  /* ── Writes ── */

  const ws = () => useWorkspaceStore.getState();
  const currentList = () => (ws().userInterviewLogs ?? []).find((d) => d.id === UI_ID);
  const updateList = (fn: (list: readonly Interview[]) => Interview[]) => {
    const doc = currentList();
    ws().upsertUserInterviewLog({
      ...(doc ?? {}),
      id: UI_ID,
      interviews: fn(doc?.interviews ?? []),
    });
  };
  const patchInterview = (id: string, fn: (i: Interview) => Interview) =>
    updateList((list) => list.map((i) => (i.id === id ? fn(i) : i)));
  const freshInterview = (id: string) => currentList()?.interviews.find((i) => i.id === id);
  const patchQuote = (iid: string, qid: string, fn: (q: InterviewQuote) => InterviewQuote) =>
    patchInterview(iid, (i) => ({
      ...i,
      quotes: (i.quotes ?? []).map((q) => (q.id === qid ? fn(q) : q)),
    }));
  // Example rows aren't the team's history.
  const record = (id: string, action: string, payload: Record<string, unknown>) => {
    if (!isExampleId(id)) log(action, payload);
  };

  // While Anonymise is on, the list beside an open theme names people by
  // pseudonym: an interview already open there would put a name next to
  // one. It closes as the theme (or Anonymise) opens, and opens again from
  // the list or the theme's quotes.
  const closeBesideTheme = () => setSelected(null);

  const open = (id: string) => {
    setSelected(id);
    // On a phone the pane sits under the list: focusing its heading brings it into view.
    requestAnimationFrame(() => paneRef.current?.focus());
  };

  function add(values: InterviewValues) {
    const i = applyInterviewValues(
      { id: nanoid(8), participant: "", date: today, quotes: [] },
      values
    );
    updateList((list) => [i, ...list]);
    record(i.id, INTERVIEW_ACTIONS.INTERVIEW_ADDED, { interviewId: i.id });
    setActiveTag(null);
    announce(`Added the interview with ${nameOf(i)}`);
    open(i.id);
  }

  function saveInterview(
    i: Interview,
    values: InterviewValues,
    fields: string[],
    choice: RenameChoice = {}
  ) {
    const before = currentList()?.interviews ?? [];
    const { interviews: after, text, tags } = saveInterviewInLog(before, i, values, choice);
    if (JSON.stringify(after) === JSON.stringify(before)) return;
    const name = nameOf(applyInterviewValues(i, values));
    const from = before.find((x) => x.id === i.id)?.participant;
    const to = after.find((x) => x.id === i.id)?.participant;
    const made =
      from === to ? undefined : { n: ++renameCount.current, step: { id: i.id, from, to, choice } };
    if (made) renames.current.push(made);
    if (text === 0 && tags.length === 0) {
      updateList(() => after);
    } else {
      // A rename that wrote over the notes or the tags can be taken back
      // whole: an ordinary word that is also the old name ("we may ship")
      // changed with it. Only what still reads as the rename left it goes
      // back; an edit made since stays. Nothing goes back once the
      // interview is gone or renamed again (see undoSave).
      const where = [
        ...(text > 0 ? [`the notes and quotes (${text})`] : []),
        ...(tags.length > 0 ? [plural(tags.length, "tag")] : []),
      ].join(" and ");
      undoable({
        label: `Renamed to ${name}`,
        description: `Also replaced the old name in ${where}.`,
        apply: () => updateList(() => after),
        revert: () => {
          const back = undoSave(currentList()?.interviews ?? [], before, after, i.id);
          if (back) {
            updateList(() => back);
            renames.current = renames.current.filter((r) => r !== made);
            return;
          }
          // Said on screen too: an Undo that silently does nothing is worse than none.
          toast.warning("The rename wasn't undone", {
            description: "The interview was deleted, or its participant renamed again, since.",
          });
          announce(
            "Nothing was undone: the interview was deleted, or its participant renamed again, since."
          );
        },
      });
    }
    record(i.id, INTERVIEW_ACTIONS.INTERVIEW_UPDATED, { interviewId: i.id, fields });
    announce(`Saved the interview with ${name}`);
  }

  function removeInterview(i: Interview) {
    const quotes = (i.quotes ?? []).length;
    let index = -1;
    let removed: Interview | undefined;
    let names: Participants = new Map();
    const mark = renameCount.current;
    undoable({
      label: `Deleted the interview with ${nameOf(i)} (${plural(quotes, "quote")})`,
      apply: () =>
        updateList((list) => {
          index = list.findIndex((x) => x.id === i.id);
          removed = list[index];
          names = participantsOf(list);
          return list.filter((x) => x.id !== i.id);
        }),
      revert: () => {
        const back = removed;
        if (!back) return;
        // Back in its place, and open again, with each rename made since
        // carried into it as that rename's boxes said: its tags may hold a
        // name that was renamed.
        updateList((list) => {
          const next = [...list];
          next.splice(Math.min(Math.max(index, 0), next.length), 0, back);
          return renamedSince(next, names, back.id, { steps: renamesAfter(mark) });
        });
        setSelected(back.id);
      },
    });
    setSelected(null);
    record(i.id, INTERVIEW_ACTIONS.INTERVIEW_REMOVED, { interviewId: i.id, quotes });
    announce(`Deleted the interview with ${nameOf(i)}`);
    requestAnimationFrame(() =>
      formRef.current?.querySelector<HTMLElement>("[data-new-interview], input")?.focus()
    );
  }

  function addQuote(i: Interview, values: QuoteValues) {
    const q: InterviewQuote = { id: nanoid(8), text: values.text, tags: values.tags };
    patchInterview(i.id, (x) => ({ ...x, quotes: [...(x.quotes ?? []), q] }));
    record(i.id, INTERVIEW_ACTIONS.INSIGHT_ADDED, { interviewId: i.id, quoteId: q.id });
    announce(`Added a quote from ${nameOf(i)}`);
  }

  function saveQuote(i: Interview, q: InterviewQuote, values: QuoteValues) {
    const next: InterviewQuote = { ...q, text: values.text, tags: values.tags };
    if (JSON.stringify(next) === JSON.stringify(q)) return;
    patchQuote(i.id, q.id, () => next);
    record(i.id, INTERVIEW_ACTIONS.INTERVIEW_UPDATED, {
      interviewId: i.id,
      quoteId: q.id,
      fields: ["quote"],
    });
    announce("Saved the quote");
  }

  /**
   * Focus the quote after `q` (or the one before it) once `q` is gone, else
   * the Add quote field, else the interview's heading: the Delete button
   * that had focus goes with the quote. Ids go in no selector.
   */
  function focusPastQuote(i: Interview, q: InterviewQuote) {
    const quotes = i.quotes ?? [];
    const at = quotes.findIndex((x) => x.id === q.id);
    const near = at >= 0 ? (quotes[at + 1] ?? quotes[at - 1]) : undefined;
    requestAnimationFrame(() => {
      const next = near
        ? Array.from(document.querySelectorAll<HTMLElement>("[data-quote-delete]")).find(
            (b) => b.getAttribute("data-quote-delete") === near.id
          )
        : undefined;
      (
        next ??
        document.querySelector<HTMLElement>("[data-add-quote] textarea") ??
        paneRef.current
      )?.focus();
    });
  }

  function removeQuote(i: Interview, q: InterviewQuote) {
    focusPastQuote(i, q);
    // Put back by Undo, the quote takes each rename made since its delete,
    // as that rename's boxes said.
    const names = participantsOf(currentList()?.interviews ?? []);
    const mark = renameCount.current;
    removeWithUndo<InterviewQuote>({
      label: "Deleted the quote",
      description: `From the interview with ${nameOf(i)}`,
      update: (fn) =>
        updateList((list) => {
          const next = list.map((x) => (x.id === i.id ? { ...x, quotes: fn(x.quotes ?? []) } : x));
          const back = next.find((x) => x.id === i.id)?.quotes.some((x) => x.id === q.id);
          return back
            ? renamedSince(next, names, i.id, { quoteId: q.id, steps: renamesAfter(mark) })
            : next;
        }),
      match: (x) => x.id === q.id,
    });
    record(i.id, INTERVIEW_ACTIONS.QUOTE_REMOVED, { interviewId: i.id, quoteId: q.id });
    announce("Deleted the quote");
  }

  function sendQuote(i: Interview, q: InterviewQuote, parentId: string | undefined) {
    const interview = freshInterview(i.id) ?? i;
    const quote = interview.quotes.find((x) => x.id === q.id) ?? q;
    const link = sendHandoff("opportunity", quoteOpportunitySource(quote, interview, parentId), {
      getLinks: () => freshInterview(i.id)?.quotes.find((x) => x.id === q.id)?.sentTo,
      setLinks: (update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]) =>
        patchQuote(i.id, q.id, (x) => ({ ...x, sentTo: update(x.sentTo) })),
    });
    if (!link) return;
    record(i.id, INTERVIEW_ACTIONS.QUOTE_SENT, {
      interviewId: i.id,
      quoteId: q.id,
      nodeId: link.targetId,
    });
    announce("The quote is now an opportunity on the Opportunity Tree");
  }

  const loadExample = () => updateList((list) => [...buildExample(today), ...list]);
  const clearExample = () => {
    if (selected && isExampleId(selected)) setSelected(null);
    updateList((list) => list.filter((i) => !isExampleId(i.id)));
  };

  /* ── Exports ── */

  // Newest first, as the list reads; the pseudonyms number by first interview either way.
  const exported = [...view.rows].sort(compareInterviews);
  const csvData = {
    headers: ["Date", "Participant", "Context", "Quote", "Tags", "On the Opportunity Tree"],
    rows: exported.flatMap((i) => {
      const quotes = i.quotes ?? [];
      const base = [(i.date ?? "").slice(0, 10), i.participant ?? "", i.context ?? ""];
      if (quotes.length === 0) return [[...base, "", "", ""]];
      return quotes.map((q) => [
        ...base,
        q.text ?? "",
        (q.tags ?? []).join(", "),
        liveLink(q.sentTo, "opportunity") ? "yes" : "",
      ]);
    }),
  };
  const markdown = interviewsToMarkdown(interviews, { anonymise });

  const workspace = useWorkspaceStore(
    useShallow(
      (s): Workspace => ({
        teamMembers: s.teamMembers,
        sprints: s.sprints,
        stories: s.stories,
        impediments: s.impediments,
        risks: s.risks,
        okrs: s.okrs,
        decisions: s.decisions,
        techDebt: s.techDebt,
        maturityLevel: s.maturityLevel,
        teamName: s.teamName,
      })
    )
  );
  const promptConfig = useMemo(
    () => ({
      toolName: "User Interview Log",
      // The prompt follows the toggle: it reads the log through logView, as the exports do.
      prompts: generateUserInterviewsPrompts({ interviews, anonymised: anonymise }, workspace),
    }),
    [interviews, anonymise, workspace]
  );

  return (
    <ToolPageWrapper
      toolId="user-interviews"
      title="User Interview Log"
      description="Capture quotes, tag themes, and see which themes most participants raise across interviews."
      category="Product Discovery"
      nextStep={{ preview: hasExampleItems(interviews) }}
    >
      <div className="space-y-6">
        {hasExampleItems(interviews) && <ExampleNotice onClear={clearExample} />}

        <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/5 px-3 py-2 text-xs text-text">
          <Quote className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <p>
            Stored unencrypted in this browser{isOwner ? " and synced to your cloud workspace" : ""}
            . Redact names, employers and other details before saving. While “Anonymise” is on, the
            theme view, every export and the AI prompt number the participants and take emails,
            phone numbers and their names out of the context, the quotes and the tags.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3" ref={formRef}>
          <NewInterviewForm today={today} onAdd={add} />
          {interviews.length > 0 && (
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex min-h-11 items-center gap-2 text-sm text-text">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[var(--accent)]"
                  checked={anonymise}
                  onChange={(e) => {
                    setAnonymise(e.target.checked);
                    if (e.target.checked && tag) closeBesideTheme();
                  }}
                />
                Anonymise
              </label>
              <AiPromptGenerator config={promptConfig} />
              <ExportButton
                filename="user-interviews"
                csvData={csvData}
                jsonData={exported}
                markdown={markdown}
              />
            </div>
          )}
        </div>

        {interviews.length === 0 ? (
          hydrated && (
            <EmptyState
              picture={AMR_INTERVIEW}
              icon={Quote}
              action={<LoadExampleButton onLoad={loadExample} />}
            >
              No interviews yet. Use “New interview” after each conversation, add the quotes that
              stood out and tag their themes, or load an example to see the themes counted.
            </EmptyState>
          )
        ) : (
          <>
            <p className="text-sm font-medium text-text">{view.verdict}</p>
            <KpiGrid cols={3}>
              <StatCard
                variant="compact"
                label="Interviews"
                value={interviews.length}
                art={NOTEBOOK}
              />
              <StatCard
                variant="compact"
                label="Participants"
                value={people}
                art={TAKING_PART}
                hint="matched by name"
              />
              <StatCard
                variant="compact"
                label="Quotes"
                value={quoteCount}
                art={quoteCount > 0 ? SAID : NOTHING_SAID}
              />
            </KpiGrid>

            {themes.length > 0 && (
              <div ref={themesRef}>
                <ThemePanel
                  themes={themes}
                  people={people}
                  active={tag}
                  label={view.tag}
                  onToggle={(t) => {
                    if (anonymise && t !== tag) closeBesideTheme();
                    setActiveTag((cur) => (cur === t ? null : t));
                  }}
                />
              </div>
            )}
            {tag && (
              <TaggedQuotes
                tag={tag}
                label={view.tag}
                interviews={interviews}
                shownAs={shownAs}
                onOpen={open}
                onClear={() => {
                  // "Clear filter" goes with the quotes: back to the theme that opened
                  // them, or the first one when "Show fewer" has folded it away.
                  const theme = (which: string) =>
                    themesRef.current?.querySelector<HTMLElement>(`li button${which}`);
                  (theme('[aria-pressed="true"]') ?? theme(""))?.focus();
                  setActiveTag(null);
                }}
              />
            )}

            {/* By the room it has: beside an open menu on a tablet the pane was one letter wide. */}
            <div className="@container">
              <div className="grid grid-cols-1 gap-4 @[44rem]:grid-cols-[280px_minmax(0,1fr)] @[56rem]:grid-cols-[320px_minmax(0,1fr)]">
                <div className="min-w-0 space-y-2">
                  {tag && (
                    <p className="text-xs text-sub" role="status">
                      {plural(ordered.length, "interview")} with “{view.tag(tag)}”
                    </p>
                  )}
                  <ResortChip isStale={isStale} onResort={resort} what="Dates" />
                  <ul className="space-y-2" aria-label="Interviews, newest first">
                    {ordered.map((i) => {
                      // Filtered by a theme, the list sits beside its quotes: it
                      // names people as they do, so no row maps a pseudonym to
                      // a name. Opening the interview shows who it was with.
                      const who = tag ? shownAs(i) : i;
                      return (
                        <li key={i.id} className="relative">
                          <button
                            type="button"
                            onClick={() => open(i.id)}
                            aria-pressed={selected === i.id}
                            className={cn(
                              "w-full rounded-lg border py-3 pl-14 pr-14 text-left transition hover:border-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                              selected === i.id
                                ? "border-accent/60 bg-accent/5"
                                : "border-border bg-surface"
                            )}
                          >
                            <span className="line-clamp-2 text-sm font-semibold text-text [overflow-wrap:anywhere]">
                              {who.participant?.trim() || "(unnamed)"}
                            </span>
                            <span className="block text-xs text-sub">
                              {(i.date ?? "").slice(0, 10) || "undated"} ·{" "}
                              {plural((i.quotes ?? []).length, "quote")}
                            </span>
                            <QuoteMarks count={(i.quotes ?? []).length} className="mt-1.5" />
                          </button>
                          {/* Over the button, not in it: a press goes through, and its name stays its words. */}
                          <span className="pointer-events-none absolute left-3 top-3 leading-none">
                            <SpeakerBadge name={who.participant} />
                          </span>
                          <CalendarLeaf
                            date={(i.date ?? "").slice(0, 10)}
                            small
                            className="absolute right-3 top-3"
                          />
                          {selected === i.id && (
                            <ChosenTick className="absolute -right-1.5 -top-1.5 h-6 w-6" />
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>

                <div className="min-w-0">
                  {active ? (
                    <InterviewPane
                      key={active.id}
                      ref={paneRef}
                      interview={active}
                      interviews={interviews}
                      today={today}
                      nodes={nodes}
                      onSave={saveInterview}
                      onRemove={removeInterview}
                      onAddQuote={addQuote}
                      onSaveQuote={saveQuote}
                      onRemoveQuote={removeQuote}
                      onSendQuote={sendQuote}
                    />
                  ) : (
                    <div className="flex items-center gap-4 rounded-lg border border-dashed border-border p-4 text-sm text-sub">
                      {/* Beside the list only: under it, on a phone, it would point at nothing. */}
                      <InkArt
                        drawing={PICK_A_SLIP}
                        still
                        rich
                        className="hidden h-16 w-16 shrink-0 @[44rem]:block"
                      />
                      <p>Pick an interview to see and add its quotes.</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </ToolPageWrapper>
  );
}
