"use client";

/**
 * One coaching agreement: who's in it, each with an Agreed tick; Mark
 * agreed once everyone has ticked; its sections; the review day, Review
 * due once it has come, and Log a review; and the status buttons (a draft
 * is agreed; an agreed one ends or goes back to draft, which clears the
 * ticks; an ended one is reopened). Only a draft's sections change, so an
 * agreed one keeps the wording each person ticked Agreed to; an ended
 * agreement reads only.
 */

import { useId, useRef, useState } from "react";
import { CalendarClock, CheckCircle2, CircleDot, Trash2, Users } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { CalendarLeaf } from "@/components/ink/calendar-leaf";
import { SectionItemsCard } from "@/components/sectioned/section-items-card";
import { DayInput } from "@/components/shared/day-input";
import { SectionCard } from "@/components/shared/section-card";
import { PersonInPlace } from "@/components/team/person-in-place";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cheer } from "@/lib/celebrate/cheer";
import { AGREEMENT_FORMAT, PARTY_LABEL, canAgree, reviewDue } from "@/lib/coaching/agreement";
import {
  agreementItems,
  dayLabel,
  dayProblem,
  localStampDay,
  withAgreementItems,
  withAgreementStatus,
  withPartyAgreed,
  withPartyName,
  withReview,
  withReviewOn,
} from "@/lib/coaching/model";
import { COACHING_STUDIO_ACTIONS } from "@/lib/history/event-actions";
import { AGREEMENT_SECTION_ART } from "@/lib/ink/drawings/options/coaching-studio-agreement";
import {
  COACHING_MAX,
  type AgreementPartyRole,
  type CoachingAgreementStatus,
  type SectionItem,
} from "@/lib/stores/workspace-types";
import { findRosterMember, useTeamRoster } from "@/lib/team/use-team-roster";
import { cn } from "@/lib/utils";
import { isExampleId } from "@/lib/utils/example-id";
import { focusSoon } from "@/lib/utils/focus-soon";
import type { AgreementHandle } from "./coaching-handle";
import { SignedSheet } from "./signed-sheet";
import { StatusStops } from "./status-stops";

const ROLES: readonly AgreementPartyRole[] = ["coach", "coachee", "sponsor"];

function Parties({ handle }: { handle: AgreementHandle }) {
  const { record: a, write, example } = handle;
  const roster = useTeamRoster();
  const draft = a.status === "draft";
  const [problem, setProblem] = useState<string | null>(null);
  const tick = (role: AgreementPartyRole, agreed: boolean) => {
    write((cur, now) => withPartyAgreed(cur, role, agreed, now));
  };
  const rename = (role: AgreementPartyRole, name: string) => {
    // A real team member only: examples aren't the team.
    const m = findRosterMember(roster, name);
    const memberId = m && !isExampleId(m.id) ? m.id : undefined;
    const w = write((cur, now) => withPartyName(cur, role, name, memberId, now));
    if (w.ok) setProblem(null);
    else {
      setProblem(
        w.message ??
          "The coach and the person coached each need a name, and each person takes one part."
      );
    }
  };
  const present = new Set(a.parties.map((p) => p.role));
  const signers = ROLES.flatMap((role) =>
    a.parties.filter((p) => p.role === role && p.name?.trim())
  );
  return (
    <SectionCard title="Who's in it" icon={Users} contentClassName="space-y-3">
      <SignedSheet parties={signers} />
      <ul className="space-y-2" aria-label="Who's in it">
        {ROLES.filter((role) => present.has(role) || (draft && role === "sponsor")).map((role) => {
          const party = a.parties.find((p) => p.role === role);
          const agreed = Boolean(party?.agreedAt);
          return (
            <li
              key={role}
              className="flex min-w-0 flex-col gap-2 rounded-md border border-border bg-surface p-2.5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 flex-1">
                {draft ? (
                  <PersonInPlace
                    label={PARTY_LABEL[role]}
                    name={party?.name ?? ""}
                    emptyText={role === "sponsor" ? "No sponsor" : "Nobody yet"}
                    offerAddToRoster={!example && role !== "coach"}
                    maxLength={COACHING_MAX.who}
                    onSave={(name) => rename(role, name)}
                  />
                ) : (
                  <p className="text-sm text-text">
                    <span className="text-sub">{PARTY_LABEL[role]}:</span> {party?.name || "Nobody"}
                  </p>
                )}
              </div>
              {party && (
                <button
                  type="button"
                  aria-pressed={agreed}
                  aria-label={`Agreed: ${PARTY_LABEL[role]}`}
                  disabled={!draft}
                  onClick={() => tick(role, !agreed)}
                  className={cn(
                    "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-md border px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-default pointer-coarse:min-h-11",
                    agreed
                      ? "border-success bg-success/10 font-medium text-text"
                      : "border-border bg-card text-sub hover:border-accent/40",
                    !draft && "opacity-80"
                  )}
                >
                  {agreed ? (
                    <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
                  ) : (
                    <CircleDot className="h-4 w-4" aria-hidden="true" />
                  )}
                  Agreed
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}
    </SectionCard>
  );
}

function StatusBar({ handle }: { handle: AgreementHandle }) {
  const { record: a, write, log, example } = handle;
  const announce = useAnnounce();
  const reasonId = useId();
  const lineRef = useRef<HTMLSpanElement>(null);
  const ready = canAgree(a);

  const move = (to: CoachingAgreementStatus) => {
    const from = a.status;
    const w = write((cur, now) => withAgreementStatus(cur, to, now));
    if (!w.ok) return;
    // Each status has buttons of its own, so the one pressed goes: focus the line before them.
    focusSoon(() => lineRef.current);
    if (from === "draft" && to === "agreed") {
      if (!example) {
        log(COACHING_STUDIO_ACTIONS.AGREEMENT_AGREED, { agreementId: a.id });
        cheer("coaching-studio", "agreed");
      }
      announce("Marked agreed.");
    } else if (to === "ended") {
      log(COACHING_STUDIO_ACTIONS.AGREEMENT_ENDED, { agreementId: a.id });
      announce("Ended the agreement.");
    } else {
      log(COACHING_STUDIO_ACTIONS.AGREEMENT_REOPENED, { agreementId: a.id, to });
      announce(to === "draft" ? "Back to draft. Everyone ticks Agreed again." : "Reopened.");
    }
  };

  const line =
    a.status === "agreed"
      ? `Agreed${a.agreedAt ? ` on ${dayLabel(localStampDay(a.agreedAt))}` : ""}. Back to draft to change it. Everyone ticks Agreed again.`
      : a.status === "ended"
        ? `Ended${a.endedAt ? ` on ${dayLabel(localStampDay(a.endedAt))}` : ""}. Reopen it to change it.`
        : // While someone hasn't ticked, the reason beside Mark agreed says what to do.
          ready
          ? "A draft. Everyone has ticked Agreed."
          : "A draft.";

  return (
    <div
      className="flex flex-col gap-2 rounded-lg border border-border bg-surface/40 p-3 sm:flex-row sm:items-center sm:justify-between"
      data-status={a.status}
    >
      <p className="flex min-w-0 flex-col gap-2 text-sm text-text">
        <StatusStops status={a.status} />
        <span
          ref={lineRef}
          tabIndex={-1}
          className="min-w-0 rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {line}
        </span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {a.status === "draft" && (
          <>
            <Button
              type="button"
              variant="toolkit"
              size="sm"
              aria-disabled={!ready || undefined}
              aria-describedby={ready ? undefined : reasonId}
              onClick={() => ready && move("agreed")}
              className="aria-disabled:opacity-50"
            >
              Mark agreed
            </Button>
            {!ready && (
              <span id={reasonId} className="text-xs text-sub">
                Each person ticks Agreed first.
              </span>
            )}
          </>
        )}
        {a.status === "agreed" && (
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => move("ended")}>
              End agreement
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => move("draft")}>
              Back to draft
            </Button>
          </>
        )}
        {a.status === "ended" && (
          <Button type="button" variant="outline" size="sm" onClick={() => move("agreed")}>
            Reopen
          </Button>
        )}
      </div>
    </div>
  );
}

function Reviews({ handle, today }: { handle: AgreementHandle; today: string }) {
  const { record: a, write, log } = handle;
  const announce = useAnnounce();
  const [note, setNote] = useState("");
  const noteId = useId();
  const dayBox = useRef<HTMLDivElement>(null);
  const due = reviewDue(a, today);
  const ended = a.status === "ended";
  // A review on or after its day clears the day: ask for the next one.
  const askNext = a.status === "agreed" && !a.reviewOn && a.reviews.length > 0;

  const logReview = () => {
    const before = a.reviewOn;
    const w = write((cur, now) => withReview(cur, note, now, today));
    if (!w.ok) return;
    log(COACHING_STUDIO_ACTIONS.AGREEMENT_REVIEWED, { agreementId: a.id });
    setNote("");
    announce("Logged the review.");
    // The review day is done with: carry on to the next one.
    if (before && !w.record.reviewOn) dayBox.current?.querySelector("input")?.focus();
  };

  return (
    <SectionCard
      title="Reviews"
      icon={CalendarClock}
      titleSuffix={`${a.reviews.length} of ${COACHING_MAX.reviews}`}
      contentClassName="space-y-3"
    >
      <div className="flex min-w-0 flex-wrap items-end gap-3">
        {a.reviewOn && <CalendarLeaf date={a.reviewOn} tone={due ? "warning" : undefined} />}
        <div ref={dayBox} className="flex min-w-0 flex-col gap-1.5">
          <span aria-hidden="true" className="text-sm text-text">
            Next review
          </span>
          <DayInput
            label="Next review"
            value={a.reviewOn ?? ""}
            disabled={ended}
            hint={askNext ? "Set the next review day." : undefined}
            validate={dayProblem}
            onCommit={(day) => write((cur, now) => withReviewOn(cur, day || null, now))}
            inputClassName="w-auto"
          />
        </div>
        {due && (
          <span
            data-review-due
            className="rounded-full bg-warning/10 px-2 py-0.5 text-xs font-medium text-warning"
          >
            Review due
          </span>
        )}
      </div>
      {!ended && (
        <div className="space-y-2">
          <label htmlFor={noteId} className="text-sm text-text">
            What you looked at
          </label>
          <Textarea
            id={noteId}
            rows={2}
            value={note}
            maxLength={COACHING_MAX.note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Still useful; meet every two weeks now"
          />
          <Button type="button" variant="outline" size="sm" onClick={logReview}>
            Log a review
          </Button>
          <p className="text-xs text-sub">The 12 newest reviews are kept.</p>
        </div>
      )}
      {a.reviews.length > 0 ? (
        <ul aria-label="Reviews logged" className="ink-thread space-y-2 text-sm text-text">
          {[...a.reviews].reverse().map((r, i) => (
            <li key={`${r.at}-${i}`} className="break-words pl-7">
              <span className="font-medium">{dayLabel(localStampDay(r.at))}</span>
              {r.note ? <> · {r.note}</> : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-sub">No review yet.</p>
      )}
    </SectionCard>
  );
}

function AgreementSection({ handle, sectionId }: { handle: AgreementHandle; sectionId: string }) {
  const { record: a, write } = handle;
  const def = AGREEMENT_FORMAT.sections.find((d) => d.id === sectionId);
  if (!def) return null;
  const onChange = (next: SectionItem[]): string | void => {
    const w = write((cur, now) => withAgreementItems(cur, def.id, next, now));
    if (!w.ok) return w.message ?? undefined;
  };
  const update = (fn: (items: readonly SectionItem[]) => SectionItem[]): string | void => {
    const w = write((cur, now) =>
      withAgreementItems(cur, def.id, fn(agreementItems(cur, def.id)), now)
    );
    if (!w.ok) return w.message ?? undefined;
  };
  return (
    <SectionItemsCard<SectionItem>
      def={def}
      art={AGREEMENT_SECTION_ART[def.id]}
      items={agreementItems(a, def.id)}
      itemMax={def.kind === "long" ? COACHING_MAX.long : COACHING_MAX.item}
      onChange={onChange}
      update={update}
      disabled={a.status !== "draft"}
    />
  );
}

export function AgreementView({
  handle,
  today,
  onRemove,
}: {
  handle: AgreementHandle;
  /** Today (YYYY-MM-DD), "" while the page hydrates. */
  today: string;
  onRemove: () => void;
}) {
  const { record: a } = handle;
  const threeWay = a.parties.some((p) => p.role === "sponsor");
  return (
    <div className="space-y-4 @container">
      <p className="text-sm text-sub">
        {[
          AGREEMENT_FORMAT.name,
          threeWay ? "Three-way" : "With one person",
          a.reviewOn ? `Next review ${dayLabel(a.reviewOn)}` : "",
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <Parties handle={handle} />
      <StatusBar handle={handle} />
      <div className="grid gap-4 @xl:grid-cols-2">
        {AGREEMENT_FORMAT.sections.map((def) => (
          <div
            key={`${a.id}:${def.id}`}
            className={cn("min-w-0", def.kind === "long" && "@xl:col-span-2")}
          >
            <AgreementSection handle={handle} sectionId={def.id} />
          </div>
        ))}
      </div>
      <Reviews handle={handle} today={today} />
      <div className="flex flex-wrap gap-2 border-t border-border pt-3">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="gap-1.5 text-danger hover:text-danger"
          onClick={onRemove}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          Delete this agreement
        </Button>
      </div>
    </div>
  );
}
