"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ExportButton } from "@/components/shared/export-button";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ActionRow } from "@/components/shared/action-row";
import { StatCard } from "@/components/shared/stat-card";
import { KpiGrid } from "@/components/shared/kpi-grid";
import { EmptyState } from "@/components/shared/empty-state";
import { BlurTextarea } from "@/components/shared/blur-fields";
import { DayInput } from "@/components/shared/day-input";
import { useInlineEdit } from "@/components/shared/inline-item-editor";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { ToggleGroup, focusFirstOption } from "@/components/ui/toggle-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToday } from "@/hooks/use-today";
import {
  Plus,
  Pencil,
  Trash2,
  FileText,
  MessageSquare,
  ArrowRight,
  CheckCircle2,
  Clock,
} from "lucide-react";
import { usePersisted } from "@/lib/utils/use-persisted";
import { hasErrors, requiredErrors, type Validation } from "@/lib/utils/form";
import { todayLocalISO } from "@/lib/utils/formatters";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { RFC_TRACKER_ACTIONS } from "@/lib/history/event-actions";
import { generateRfcTrackerPrompts } from "@/lib/ai-prompts/rfc-tracker";
import { useShallow } from "zustand/react/shallow";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Workspace } from "@/lib/stores/workspace-types";
import { toast } from "@/lib/utils/toast";
import { undoNote } from "@/lib/utils/undo-note";
import { removeWithUndo } from "@/lib/utils/undoable";
import { decisionLabel } from "@/lib/decisions/model";
import { AMR_RFC } from "@/lib/mascot/pictures/rfc";
import { isIsoDate } from "@/lib/sprints/calendar";
import { editedOver } from "@/lib/utils/edited-over";
import { focusBeside, focusSoon } from "@/lib/utils/focus-soon";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";
import { focusAfterRemoval } from "../sprint-goal/focus";
import { pushRfcDecision, type RfcOutcome } from "./push-decision";
import { RfcTrail, type RfcStatus } from "./rfc-trail";
import { Balloon } from "@/components/ink/balloon";
import { PersonBadge } from "@/components/ink/person-badge";
import { Tally } from "@/components/ink/tally";
import { DECIDED, HOW_LONG, PROPOSED, TALKED_OVER } from "@/lib/ink/drawings/options/rfc-tracker";
import { unpainted } from "@/lib/ink/unpainted";

/** What the tiles count, without its paint: there is none of it. */
const NONE = {
  drafts: unpainted(PROPOSED),
  inReview: unpainted(TALKED_OVER),
  decided: unpainted(DECIDED),
  howLong: unpainted(HOW_LONG),
};

interface Comment {
  id: string;
  author: string;
  ts: string;
  text: string;
}

interface Rfc {
  id: string;
  title: string;
  author: string;
  status: RfcStatus;
  openedAt: string;
  /** The day of its latest decision; kept while it is open again. */
  decidedAt?: string;
  /** The day it was first decided, once a later decision has its own. */
  firstDecidedAt?: string;
  /** Whether it was a yes or a no; absent on one decided before it could say so. */
  outcome?: RfcOutcome;
  /** What was decided and why, or why not. */
  decision?: string;
  reviewers: string[];
  comments: Comment[];
  description?: string;
}

const STATUS_LABEL: Record<RfcStatus, string> = {
  draft: "Draft",
  in_review: "In review",
  decided: "Decided",
  withdrawn: "Withdrawn",
};

function daysSince(iso: string): number {
  // BUG-T7-rfc-tracker-4: anchor both sides on LOCAL midnight so a PDT
  // user opening an RFC at 23:30 doesn't see "day 1" 30 minutes later
  // when UTC-parsed midnight (May 24) is 17 local-hours past local
  // creation time (May 23 23:30).
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return 0;
  const opened = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  // Rounded: across a clock change the midnights are an hour off whole days.
  return Math.max(0, Math.round((today - opened) / (1000 * 60 * 60 * 24)));
}

interface RfcDraft {
  title: string;
  author: string;
  description: string;
}
const EMPTY_RFC: RfcDraft = { title: "", author: "", description: "" };

function validateRfc(d: RfcDraft): Validation<RfcDraft, "title" | "author"> {
  const errors = requiredErrors(
    { title: d.title, author: d.author },
    { title: "Give the RFC a title.", author: "Say who wrote it." }
  );
  if (hasErrors(errors)) return { ok: false, errors };
  const { title, author, description } = d;
  return {
    ok: true,
    values: { title: title.trim(), author: author.trim(), description: description.trim() },
  };
}

type CommentDraft = Pick<Comment, "author" | "text">;
const EMPTY_COMMENT: CommentDraft = { author: "", text: "" };

function validateComment(d: CommentDraft): Validation<CommentDraft, "author" | "text"> {
  const errors = requiredErrors(
    { author: d.author, text: d.text },
    { author: "Add your name.", text: "Write the comment." }
  );
  if (hasErrors(errors)) return { ok: false, errors };
  return { ok: true, values: { author: d.author.trim(), text: d.text.trim() } };
}

type ReviewerDraft = { name: string };
const EMPTY_REVIEWER: ReviewerDraft = { name: "" };

function validateReviewer(
  d: ReviewerDraft,
  reviewers: readonly string[]
): Validation<ReviewerDraft, "name"> {
  const name = d.name.trim();
  if (!name) return { ok: false, errors: { name: "Add the reviewer's name." } };
  const there = reviewers.find((x) => x.toLowerCase() === name.toLowerCase());
  return there
    ? { ok: false, errors: { name: `${there} is a reviewer already.` } }
    : { ok: true, values: { name } };
}

/** Why a day can't be the one an RFC was decided, or null. */
function decidedDayError(day: string, openedAt: string, today: string): string | null {
  if (!isIsoDate(day)) return "Pick the day it was decided.";
  if (day > today) return "Pick today or an earlier day.";
  return day < openedAt ? "Pick a day on or after the day it was opened." : null;
}

const OUTCOMES: { value: RfcOutcome; label: string }[] = [
  { value: "accepted", label: "Yes, we'll do it" },
  { value: "rejected", label: "No, we won't" },
];

/**
 * "decided 2027-01-20 (first on 2026-12-10)", or "turned down 2027-01-20";
 * "was decided" while it is open again.
 */
function decidedText(r: Pick<Rfc, "status" | "decidedAt" | "firstDecidedAt" | "outcome">): string {
  if (!r.decidedAt) return "";
  const first =
    r.firstDecidedAt && r.firstDecidedAt !== r.decidedAt ? ` (first on ${r.firstDecidedAt})` : "";
  const how =
    r.status !== "decided" ? "was decided" : r.outcome === "rejected" ? "turned down" : "decided";
  return `${how} ${r.decidedAt}${first}`;
}

/**
 * Deciding an RFC nobody reviewed or commented on is allowed (a small call
 * may need no review), but said: the warning, or null when someone has.
 * It asks for the decision only when none is written yet.
 */
export function unreviewedDecisionWarning(rfc: {
  title: string;
  reviewers: readonly string[];
  comments: readonly unknown[];
  decision?: string;
}): string | null {
  if (rfc.reviewers.length > 0 || rfc.comments.length > 0) return null;
  const said = `“${rfc.title}” is decided with no reviewers and no comments, so nobody else has weighed in.`;
  return rfc.decision?.trim() ? said : `${said} Write the decision and why below.`;
}

export function RfcTrackerClient() {
  const [rfcs, setRfcs] = usePersisted<Rfc[]>("agile-toolkit:rfc-tracker", []);
  const { log } = useHistoryLogger("rfc-tracker");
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

  const addRfc = ({ title, author, description }: RfcDraft) => {
    const rfc: Rfc = {
      id: crypto.randomUUID(),
      title,
      author,
      status: "draft",
      openedAt: todayLocalISO(),
      reviewers: [],
      comments: [],
      description: description || undefined,
    };
    setRfcs((prev) => [rfc, ...prev]);
    log(RFC_TRACKER_ACTIONS.RFC_ADDED, {
      rfcId: rfc.id,
      title,
      author,
    });
  };
  const newRfc = useItemForm({ initial: EMPTY_RFC, validate: validateRfc, onSave: addRfc });
  const listRef = useRef<HTMLDivElement>(null);

  const removeRfc = (id: string) => {
    const rfc = rfcs.find((r) => r.id === id);
    removeWithUndo<Rfc>({
      label: `Removed “${rfc?.title ?? "the RFC"}”`,
      update: setRfcs,
      match: (r) => r.id === id,
    });
    log(RFC_TRACKER_ACTIONS.RFC_REMOVED, { rfcId: id, title: rfc?.title });
  };

  const [editing, setEditing] = useState<string | null>(null);
  const closeEditor = (id: string) => {
    setEditing(null);
    focusSoon(() => document.getElementById(editButtonId(id)));
  };
  // The record in the Decision Log, if it was pushed, is a copy of its own and
  // stays as it is; it still counts as this RFC's, which it knows by the id.
  const saveDetails = (shown: Rfc, { title, author, description }: RfcDraft) => {
    closeEditor(shown.id);
    const edited: Rfc = { ...shown, title, author, description: description || undefined };
    const fields = (["title", "author", "description"] as const).filter(
      (k) => (edited[k] ?? "") !== (shown[k] ?? "")
    );
    if (fields.length === 0) return;
    setRfcs((prev) => prev.map((r) => (r.id === shown.id ? editedOver(r, shown, edited) : r)));
    log(RFC_TRACKER_ACTIONS.RFC_UPDATED, { rfcId: shown.id, fields });
  };

  const setStatus = (id: string, status: RfcStatus) => {
    // BUG-T7-rfc-tracker-1: compute the decision BEFORE dispatching the
    // setState. The prior pattern assigned `logged = true` inside the
    // updater and read it synchronously after — React 18 does not
    // guarantee eager invocation of updaters, so `RFC_DECIDED` would
    // intermittently never fire.
    const prev = rfcs.find((r) => r.id === id);
    const isFirstDecide = status === "decided" && !!prev && !prev.decidedAt;
    setRfcs((arr) =>
      arr.map((r) => {
        if (r.id !== id) return r;
        const next: Rfc = { ...r, status };
        // R-STATUS-PRESERVE: never clear decidedAt on the way out, so a
        // decided RFC that is re-opened keeps its record. A new decision is
        // dated today, as the Decision Log dates one, and the day of the
        // first one stays beside it: put back after a slip, the box under
        // Decision takes that day again.
        const now = todayLocalISO();
        if (status === "decided" && r.status !== "decided") {
          if (r.decidedAt && r.decidedAt !== now) {
            next.firstDecidedAt = r.firstDecidedAt ?? r.decidedAt;
            // Another day is another decision: its yes or no is asked anew.
            delete next.outcome;
          }
          next.decidedAt = now;
        }
        return next;
      })
    );
    if (isFirstDecide) {
      const warning = prev ? unreviewedDecisionWarning(prev) : null;
      if (warning) toast.warning(warning);
      log(RFC_TRACKER_ACTIONS.RFC_DECIDED, { rfcId: id });
    } else {
      log(RFC_TRACKER_ACTIONS.RFC_UPDATED, { rfcId: id, fields: ["status"] });
    }
  };

  const setDecidedOn = (id: string, day: string) => {
    setRfcs((prev) => prev.map((r) => (r.id === id ? { ...r, decidedAt: day } : r)));
    log(RFC_TRACKER_ACTIONS.RFC_UPDATED, { rfcId: id, fields: ["decidedAt"] });
  };

  const setOutcome = (id: string, outcome: RfcOutcome) => {
    setRfcs((prev) => prev.map((r) => (r.id === id ? { ...r, outcome } : r)));
    log(RFC_TRACKER_ACTIONS.RFC_UPDATED, { rfcId: id, fields: ["outcome"] });
  };

  const setDecision = (id: string, decision: string) => {
    const trimmed = decision.trim() || undefined;
    setRfcs((prev) => prev.map((r) => (r.id === id ? { ...r, decision: trimmed } : r)));
  };

  const addReviewer = (id: string, name: string) => {
    setRfcs((prev) =>
      prev.map((r) =>
        r.id === id
          ? r.reviewers.some((x) => x.toLowerCase() === name.toLowerCase())
            ? r
            : { ...r, reviewers: [...r.reviewers, name] }
          : r
      )
    );
    log(RFC_TRACKER_ACTIONS.RFC_UPDATED, { rfcId: id, fields: ["reviewers"] });
  };

  const removeReviewer = (id: string, name: string) => {
    removeWithUndo<string>({
      label: `Removed ${name} from the reviewers`,
      update: (fn) =>
        setRfcs((prev) =>
          prev.map((r) => (r.id === id ? { ...r, reviewers: fn(r.reviewers) } : r))
        ),
      match: (n) => n === name,
    });
    log(RFC_TRACKER_ACTIONS.RFC_UPDATED, { rfcId: id, fields: ["reviewers"] });
  };

  const addComment = (id: string, { author, text }: CommentDraft) => {
    const comment: Comment = {
      id: crypto.randomUUID(),
      author,
      ts: new Date().toISOString(),
      text,
    };
    setRfcs((prev) =>
      prev.map((r) => (r.id === id ? { ...r, comments: [...r.comments, comment] } : r))
    );
    log(RFC_TRACKER_ACTIONS.RFC_UPDATED, { rfcId: id, fields: ["comments"] });
  };

  /** Change an RFC's comments, as they are at that moment. */
  const changeComments = (id: string, fn: (list: readonly Comment[]) => Comment[]) =>
    setRfcs((prev) => prev.map((r) => (r.id === id ? { ...r, comments: fn(r.comments) } : r)));

  const editComment = (id: string, shown: Comment, { author, text }: CommentDraft) => {
    if (author === shown.author && text === shown.text) return;
    changeComments(id, (list) =>
      list.map((c) => (c.id === shown.id ? editedOver(c, shown, { ...shown, author, text }) : c))
    );
    log(RFC_TRACKER_ACTIONS.RFC_UPDATED, { rfcId: id, fields: ["comments"] });
  };

  // An Undo pressed after the RFC itself went has nowhere to put the comment.
  const rfcsNow = useRef(rfcs);
  rfcsNow.current = rfcs;
  const removeComment = (id: string, comment: Comment) => {
    removeWithUndo<Comment>({
      label: `Removed a comment by ${comment.author}`,
      update: (fn) =>
        rfcsNow.current.some((r) => r.id === id)
          ? changeComments(id, fn)
          : undoNote("Not undone: the RFC was removed since."),
      match: (c) => c.id === comment.id,
    });
    log(RFC_TRACKER_ACTIONS.RFC_UPDATED, { rfcId: id, fields: ["comments"] });
  };

  /** The RFC whose push waits for its yes or no. */
  const [asked, setAsked] = useState<string | null>(null);
  // A decided RFC becomes a decision record, accepted or rejected (./push-decision).
  const pushToDecisionLog = (rfc: Rfc) => {
    if (rfc.status !== "decided") return;
    const result = pushRfcDecision(rfc);
    if (result.ok) {
      const no = result.decision.status === "rejected";
      toast.success(
        `Pushed to the Decision Log as ${decisionLabel(result.decision)}${no ? ", turned down" : ""}`
      );
    } else if (result.reason === "no-outcome") {
      setAsked(rfc.id);
      focusFirstOption(document.getElementById(outcomeBoxId(rfc.id)));
    } else if (result.reason === "already-pushed") {
      // Pushed when every decided RFC was written as accepted, or decided otherwise since.
      const was = result.existing.status;
      const wrong =
        rfc.outcome === "rejected" && was === "accepted"
          ? ", but as accepted. Reopen it there and turn it down."
          : rfc.outcome === "accepted" && was === "rejected"
            ? ", but as turned down. Reopen it there and record the decision."
            : ".";
      toast.error(
        `This RFC is in the Decision Log already, as ${decisionLabel(result.existing)}${wrong}`
      );
    } else {
      toast.error("A decision with this title already exists in the log.");
    }
  };

  const counts = useMemo(() => {
    const c: Record<RfcStatus, number> = {
      draft: 0,
      in_review: 0,
      decided: 0,
      withdrawn: 0,
    };
    for (const r of rfcs) c[r.status] += 1;
    return c;
  }, [rfcs]);

  const today = useToday();
  const decidedThisMonth = useMemo(() => {
    // BUG-T7-rfc-tracker-3: substring-compare on local "yyyy-mm" instead
    // of `new Date(...).getMonth()`. r.decidedAt is local "yyyy-mm-dd"
    // (from todayLocalISO), but `new Date("2026-05-01")` is UTC midnight
    // — for users west of UTC that's local April 30, mis-bucketing every
    // first-of-month decision.
    const todayPrefix = today.slice(0, 7); // "yyyy-mm"
    // One that is open again isn't decided, though it keeps its day.
    return rfcs.filter((r) => r.status === "decided" && r.decidedAt?.slice(0, 7) === todayPrefix)
      .length;
  }, [rfcs, today]);

  const avgTimeToDecide = useMemo(() => {
    const times: number[] = [];
    for (const r of rfcs) {
      if (r.status === "decided" && r.decidedAt) {
        const d =
          (new Date(r.decidedAt).getTime() - new Date(r.openedAt).getTime()) /
          (1000 * 60 * 60 * 24);
        if (d >= 0) times.push(d);
      }
    }
    if (times.length === 0) return null;
    return times.reduce((a, b) => a + b, 0) / times.length;
  }, [rfcs]);

  const promptConfig = useMemo(
    () => ({
      toolName: "RFC Tracker",
      prompts: generateRfcTrackerPrompts(
        {
          rfcs: rfcs.map((r) => ({
            title: r.title,
            author: r.author,
            status: r.status,
            openedAt: r.openedAt,
            decidedAt: r.decidedAt,
            outcome: r.outcome,
            decision: r.decision,
            reviewers: r.reviewers,
            commentCount: r.comments.length,
            description: r.description,
          })),
          drafts: counts.draft,
          inReview: counts.in_review,
          decidedThisMonth,
          avgTimeToDecide,
        },
        workspace
      ),
    }),
    [rfcs, counts, decidedThisMonth, avgTimeToDecide, workspace]
  );

  return (
    <ToolPageWrapper
      toolId="rfc-tracker"
      title="RFC Tracker"
      description="Pre-decision pipeline (draft → review → decided) that feeds the decision log."
      category="Risk & Governance"
    >
      <ActionRow>
        <AiPromptGenerator config={promptConfig} />
        <ExportButton
          filename="rfc-tracker"
          csvData={{
            headers: [
              "Title",
              "Author",
              "Status",
              "Opened",
              "Decided",
              "Reviewers",
              "Comments",
              "Decision",
              "Description",
              "Yes or no",
            ],
            rows: rfcs.map((r) => [
              r.title,
              r.author,
              r.status,
              r.openedAt,
              r.decidedAt ?? "",
              r.reviewers.join("; "),
              r.comments.length,
              (r.decision ?? "").replace(/\n/g, " "),
              (r.description ?? "").replace(/\n/g, " "),
              r.status !== "decided" || !r.outcome ? "" : r.outcome === "accepted" ? "Yes" : "No",
            ]),
          }}
          jsonData={rfcs}
        />
      </ActionRow>

      <KpiGrid cols={4} gap="lg">
        <StatCard
          variant="compact"
          icon={FileText}
          art={counts.draft > 0 ? PROPOSED : NONE.drafts}
          label="Drafts"
          value={counts.draft}
        />
        <StatCard
          variant="compact"
          icon={MessageSquare}
          art={counts.in_review > 0 ? TALKED_OVER : NONE.inReview}
          label="In review"
          value={counts.in_review}
          valueClassName="text-accent"
        />
        <StatCard
          variant="compact"
          icon={CheckCircle2}
          art={decidedThisMonth > 0 ? DECIDED : NONE.decided}
          label="Decided this month"
          value={decidedThisMonth}
        />
        <StatCard
          variant="compact"
          icon={Clock}
          art={avgTimeToDecide !== null ? HOW_LONG : NONE.howLong}
          label="Avg time-to-decide"
          value={avgTimeToDecide !== null ? `${avgTimeToDecide.toFixed(1)}d` : "—"}
        />
      </KpiGrid>

      {/* New RFC form */}
      <Card className="bg-surface border-border mb-4">
        <CardContent className="p-4 space-y-2">
          {/* Disabled until hydration: text typed earlier would be lost. */}
          <ReadyFieldset>
            <form ref={newRfc.formRef} onSubmit={newRfc.submit} noValidate className="space-y-2">
              <div className="@container">
                <div className="grid grid-cols-1 items-start gap-2 @[22rem]:grid-cols-[minmax(0,1fr)_auto] @[34rem]:grid-cols-[2fr_1fr_auto]">
                  <Field
                    label="Title"
                    required
                    error={newRfc.errors.title}
                    className="@[22rem]:col-span-2 @[34rem]:col-span-1"
                  >
                    {(props) => (
                      <Input
                        {...props}
                        value={newRfc.draft.title}
                        onChange={(e) => newRfc.update({ title: e.target.value })}
                        placeholder="RFC-0001: Replace polling with SSE"
                        className="bg-bg border-border"
                        aria-label="RFC title"
                      />
                    )}
                  </Field>
                  <Field label="Author" required error={newRfc.errors.author}>
                    {(props) => (
                      <Input
                        {...props}
                        value={newRfc.draft.author}
                        onChange={(e) => newRfc.update({ author: e.target.value })}
                        placeholder="Jane Doe"
                        className="bg-bg border-border"
                        aria-label="RFC author"
                      />
                    )}
                  </Field>
                  {/* Level with the boxes, also while a message shows under one. */}
                  <Button
                    type="submit"
                    className="w-full gap-2 bg-accent text-bg hover:bg-accent/90 @[22rem]:mt-[1.625rem]"
                  >
                    <Plus className="w-4 h-4" />
                    New RFC
                  </Button>
                </div>
              </div>
              <Textarea
                value={newRfc.draft.description}
                onChange={(e) => newRfc.update({ description: e.target.value })}
                placeholder="Description / problem statement (optional)..."
                rows={2}
                className="bg-bg border-border resize-none text-xs"
                aria-label="Description"
              />
            </form>
          </ReadyFieldset>
        </CardContent>
      </Card>

      {rfcs.length === 0 ? (
        <EmptyState picture={AMR_RFC} icon={FileText}>
          No RFCs yet. Open your first one above to start the discussion.
        </EmptyState>
      ) : (
        <div ref={listRef} className="space-y-3">
          {rfcs.map((r, at) => {
            const ageDays = daysSince(r.openedAt);
            return (
              <Card key={r.id} className="bg-surface border-border">
                <CardContent className="p-4 space-y-3">
                  {editing === r.id ? (
                    <RfcEditor
                      rfc={r}
                      onSave={(next) => saveDetails(r, next)}
                      onCancel={() => closeEditor(r.id)}
                    />
                  ) : (
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 basis-56">
                        <div className="text-sm font-semibold text-text break-words">{r.title}</div>
                        <div className="text-xs text-sub mt-0.5 break-words">
                          by {r.author} · opened {r.openedAt} · day {ageDays}
                          {r.decidedAt && ` · ${decidedText(r)}`}
                        </div>
                        {r.description && (
                          <div className="text-xs text-sub mt-1 whitespace-pre-wrap break-words">
                            {r.description}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Select
                          value={r.status}
                          onValueChange={(v) => setStatus(r.id, v as RfcStatus)}
                        >
                          <SelectTrigger
                            className="bg-bg border-border h-8 text-xs w-32"
                            aria-label={`Status for ${r.title}`}
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {(["draft", "in_review", "decided", "withdrawn"] as RfcStatus[]).map(
                              (s) => (
                                <SelectItem key={s} value={s} className="text-xs">
                                  {STATUS_LABEL[s]}
                                </SelectItem>
                              )
                            )}
                          </SelectContent>
                        </Select>
                        <Button
                          id={editButtonId(r.id)}
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditing(r.id)}
                          className="text-sub hover:text-text min-touch-coarse"
                          aria-label={`Edit ${r.title}`}
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          data-remove-rfc
                          onClick={() => {
                            removeRfc(r.id);
                            focusAfterRemoval(listRef, "[data-remove-rfc]", at, () =>
                              newRfc.formRef.current?.querySelector("input")
                            );
                          }}
                          className="text-sub hover:text-danger min-touch-coarse"
                          aria-label={`Remove ${r.title}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  )}

                  <RfcTrail
                    status={r.status}
                    openedAt={r.openedAt}
                    decidedAt={r.decidedAt}
                    ageDays={ageDays}
                    className="max-w-2xl"
                  />

                  {/* Reviewers */}
                  <div data-reviewers>
                    <p className="mb-2 text-xs font-medium leading-none text-sub">Reviewers</p>
                    <div className="mb-2 flex flex-wrap items-center gap-1.5">
                      {r.reviewers.length === 0 && (
                        <>
                          <Tally shape="head" count={0} of={2} itemClassName="h-6 w-6" />
                          <span className="text-xs text-sub italic">None yet</span>
                        </>
                      )}
                      {r.reviewers.map((name) => (
                        <span
                          key={name}
                          className="ink-box inline-flex max-w-full items-center gap-1.5 pl-0.5 pr-2 text-xs text-text"
                        >
                          <PersonBadge name={name} className="h-7 w-7" />
                          {/* An email address has no space to wrap at. */}
                          <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              const button = e.currentTarget;
                              const box = button.closest("[data-reviewers]");
                              focusBeside(button.parentElement, () => box?.querySelector("input"));
                              removeReviewer(r.id, name);
                            }}
                            className="text-sub hover:text-danger min-touch-coarse inline-flex items-center justify-center print:hidden"
                            aria-label={`Remove ${name}`}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                    <ReviewerForm
                      reviewers={r.reviewers}
                      onAdd={(name) => addReviewer(r.id, name)}
                    />
                  </div>

                  {/* Comments */}
                  <div data-comments>
                    <p className="mb-2 text-xs font-medium leading-none text-sub">
                      Comments ({r.comments.length})
                    </p>
                    {r.comments.length > 0 && (
                      // An open edit form shows whole, not in a list that scrolls.
                      <ul className="mb-2 max-h-72 space-y-3 pb-0.5 pr-1 overflow-y-auto has-[form]:max-h-none">
                        {r.comments.map((c) => (
                          <CommentRow
                            key={c.id}
                            comment={c}
                            onEdit={(next) => editComment(r.id, c, next)}
                            onRemove={(button) => {
                              const box = button.closest("[data-comments]");
                              removeFocusedRow(
                                button,
                                () => removeComment(r.id, c),
                                () => box?.querySelector("input")
                              );
                            }}
                          />
                        ))}
                      </ul>
                    )}
                    <CommentForm onPost={(c) => addComment(r.id, c)} />
                  </div>

                  {/* Decision (only when decided) */}
                  {r.status === "decided" && (
                    <div>
                      <div id={outcomeBoxId(r.id)} className="mb-3">
                        <p className="mb-2 text-xs font-medium leading-none text-sub">
                          Was it a yes or a no?
                        </p>
                        <ToggleGroup
                          label={`Was it a yes or a no? ${r.title}`}
                          size="sm"
                          options={OUTCOMES}
                          value={r.outcome}
                          onValueChange={(outcome) => {
                            setAsked(null);
                            setOutcome(r.id, outcome);
                          }}
                          aria-describedby={
                            asked === r.id && !r.outcome ? `${outcomeBoxId(r.id)}-error` : undefined
                          }
                        />
                        {asked === r.id && !r.outcome && (
                          <p
                            id={`${outcomeBoxId(r.id)}-error`}
                            role="alert"
                            className="mt-1.5 text-xs text-danger"
                          >
                            Say whether it was a yes or a no, then push it.
                          </p>
                        )}
                      </div>
                      <Label htmlFor={`rfc-${r.id}-decision`} className="text-xs text-sub mb-1">
                        {r.outcome === "rejected" ? "Why not" : "Decision"}
                      </Label>
                      {/* Commit on blur, not per keystroke: `setDecision` trims,
                          so a keystroke that only adds whitespace produced an
                          identical state object, React bailed out of the
                          re-render, and its controlled-input restore wrote the
                          old value back — every space typed was swallowed
                          ("We will use SSE" became "WewilluseSSE"). */}
                      <BlurTextarea
                        id={`rfc-${r.id}-decision`}
                        value={r.decision ?? ""}
                        onCommit={(next) => setDecision(r.id, next)}
                        placeholder={
                          r.outcome === "rejected"
                            ? "Why it was turned down..."
                            : "What was decided and why..."
                        }
                        rows={3}
                        className="bg-bg border-border text-sm min-h-[80px]"
                        aria-label="Decision text"
                      />
                      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-xs text-sub" aria-hidden="true">
                          Decided on
                        </span>
                        <DayInput
                          label={`Decided on, ${r.title}`}
                          value={r.decidedAt ?? ""}
                          min={r.openedAt}
                          max={today}
                          inputClassName="bg-bg border-border h-8 w-40 text-xs"
                          validate={(day) => decidedDayError(day, r.openedAt, today)}
                          onCommit={(day) => setDecidedOn(r.id, day)}
                        />
                      </div>
                      <div className="flex justify-end mt-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => pushToDecisionLog(r)}
                          className="gap-2 border-accent/40 text-accent hover:bg-accent/10"
                        >
                          <ArrowRight className="w-3.5 h-3.5" />
                          Push to Decision Log
                        </Button>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </ToolPageWrapper>
  );
}

/** The pencil a closed edit form hands the focus back to. */
const editButtonId = (rfcId: string) => `rfc-edit-${rfcId}`;
/** The box with an RFC's yes or no, which a push without one goes to. */
const outcomeBoxId = (rfcId: string) => `rfc-outcome-${rfcId}`;

/** What an RFC was opened with, edited in place: the boxes and checks of "New RFC". */
function RfcEditor({
  rfc,
  onSave,
  onCancel,
}: {
  rfc: Rfc;
  onSave: (next: RfcDraft) => void;
  onCancel: () => void;
}) {
  const form = useItemForm({
    initial: () => ({
      title: rfc.title,
      author: rfc.author,
      description: rfc.description ?? "",
    }),
    validate: validateRfc,
    onSave,
    resetOnSave: false,
  });
  const { draft, update, errors, formRef } = form;
  useEffect(() => {
    formRef.current?.querySelector("input")?.focus();
  }, [formRef]);
  return (
    <div role="group" aria-label={`Edit ${rfc.title}`}>
      <ItemForm form={form} submitLabel="Save" onCancel={onCancel}>
        <div className="grid grid-cols-1 items-start gap-2 sm:grid-cols-[2fr_1fr]">
          <Field label="Title" required error={errors.title}>
            {(props) => (
              <Input
                {...props}
                value={draft.title}
                onChange={(e) => update({ title: e.target.value })}
                className="bg-bg border-border"
              />
            )}
          </Field>
          <Field label="Author" required error={errors.author}>
            {(props) => (
              <Input
                {...props}
                value={draft.author}
                onChange={(e) => update({ author: e.target.value })}
                className="bg-bg border-border"
              />
            )}
          </Field>
        </div>
        <Field label="Description (optional)">
          {(props) => (
            <Textarea
              {...props}
              rows={3}
              value={draft.description}
              onChange={(e) => update({ description: e.target.value })}
              className="bg-bg border-border resize-none text-xs"
            />
          )}
        </Field>
      </ItemForm>
    </div>
  );
}

/** One comment, with its own words and name to correct, and a bin with Undo. */
function CommentRow({
  comment: c,
  onEdit,
  onRemove,
}: {
  comment: Comment;
  onEdit: (next: CommentDraft) => void;
  onRemove: (button: HTMLElement) => void;
}) {
  const edit = useInlineEdit();
  return (
    <li className="rounded-md border border-border bg-bg p-2 text-xs">
      {edit.editing ? (
        <CommentEditor
          comment={c}
          onSave={(next) => {
            edit.stop({ refocus: true });
            onEdit(next);
          }}
          onCancel={() => edit.stop({ refocus: true })}
        />
      ) : (
        <>
          <div className="flex items-start justify-between gap-2 mb-0.5">
            <div className="min-w-0 flex-1 flex flex-wrap items-baseline justify-between gap-x-2">
              <PersonBadge name={c.author} className="h-7 w-7" />
              <span className="min-w-0 flex-1 font-semibold text-text break-words">{c.author}</span>
              <span className="text-xs text-sub font-data">{new Date(c.ts).toLocaleString()}</span>
            </div>
            <div className="flex shrink-0 items-center">
              <Button
                ref={edit.triggerRef}
                variant="ghost"
                size="sm"
                onClick={edit.start}
                className="h-6 w-6 min-h-0 md-fine:h-6 p-0 text-sub hover:text-text min-touch-coarse"
                aria-label={`Edit the comment by ${c.author}`}
              >
                <Pencil className="w-3 h-3" aria-hidden="true" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                data-remove-row
                onClick={(e) => onRemove(e.currentTarget)}
                className="h-6 w-6 min-h-0 md-fine:h-6 p-0 text-sub hover:text-danger min-touch-coarse"
                aria-label={`Remove the comment by ${c.author}`}
              >
                <Trash2 className="w-3 h-3" aria-hidden="true" />
              </Button>
            </div>
          </div>
          <Balloon up>
            <div className="text-text whitespace-pre-wrap break-words">{c.text}</div>
          </Balloon>
        </>
      )}
    </li>
  );
}

/** A comment edited in place. When it was written stays as it is. */
function CommentEditor({
  comment,
  onSave,
  onCancel,
}: {
  comment: Comment;
  onSave: (next: CommentDraft) => void;
  onCancel: () => void;
}) {
  const form = useItemForm({
    initial: () => ({ author: comment.author, text: comment.text }),
    validate: validateComment,
    onSave,
    resetOnSave: false,
  });
  const { draft, update, errors, formRef } = form;
  useEffect(() => {
    formRef.current?.querySelector("textarea")?.focus();
  }, [formRef]);
  return (
    <div role="group" aria-label={`Edit the comment by ${comment.author}`}>
      <ItemForm form={form} submitLabel="Save" onCancel={onCancel}>
        <Field label="Name" required error={errors.author}>
          {(props) => (
            <Input
              {...props}
              value={draft.author}
              onChange={(e) => update({ author: e.target.value })}
            />
          )}
        </Field>
        <Field label="Comment" required error={errors.text}>
          {(props) => (
            <Textarea
              {...props}
              rows={3}
              value={draft.text}
              onChange={(e) => update({ text: e.target.value })}
              className="resize-none"
            />
          )}
        </Field>
      </ItemForm>
    </div>
  );
}

/** An RFC's reviewer box: one name at a time. */
function ReviewerForm({
  reviewers,
  onAdd,
}: {
  reviewers: readonly string[];
  onAdd: (name: string) => void;
}) {
  const form = useItemForm({
    initial: EMPTY_REVIEWER,
    validate: (d: ReviewerDraft) => validateReviewer(d, reviewers),
    onSave: ({ name }: ReviewerDraft) => onAdd(name),
  });
  return (
    <form ref={form.formRef} onSubmit={form.submit} noValidate className="flex items-start gap-2">
      <Field
        label="Reviewer name"
        hideLabel
        error={form.errors.name}
        className="min-w-0 flex-1 gap-1"
      >
        {(props) => (
          <Input
            {...props}
            value={form.draft.name}
            onChange={(e) => form.update({ name: e.target.value })}
            placeholder="Add reviewer name..."
            className="bg-bg border-border h-8 text-xs"
          />
        )}
      </Field>
      <Button type="submit" size="sm" variant="outline" aria-label="Add reviewer" className="h-8">
        Add
      </Button>
    </form>
  );
}

/** An RFC's comment box: whose comment it is, and the words. */
function CommentForm({ onPost }: { onPost: (comment: CommentDraft) => void }) {
  const form = useItemForm({ initial: EMPTY_COMMENT, validate: validateComment, onSave: onPost });
  return (
    <form
      ref={form.formRef}
      onSubmit={form.submit}
      noValidate
      className="flex flex-col gap-2 sm:flex-row sm:items-start"
    >
      <Field label="Your name" hideLabel error={form.errors.author} className="gap-1 sm:w-32">
        {(props) => (
          <Input
            {...props}
            value={form.draft.author}
            onChange={(e) => form.update({ author: e.target.value })}
            placeholder="Your name"
            className="bg-bg border-border h-8 text-xs"
            aria-label="Comment author"
          />
        )}
      </Field>
      <Field label="Comment" hideLabel error={form.errors.text} className="min-w-0 gap-1 sm:flex-1">
        {(props) => (
          <Textarea
            {...props}
            value={form.draft.text}
            onChange={(e) => form.update({ text: e.target.value })}
            placeholder="Comment..."
            rows={2}
            className="bg-bg border-border text-xs resize-none"
            aria-label="Comment text"
          />
        )}
      </Field>
      <Button
        type="submit"
        size="sm"
        variant="outline"
        aria-label="Post comment"
        className="h-8 self-end"
      >
        Post
      </Button>
    </form>
  );
}
