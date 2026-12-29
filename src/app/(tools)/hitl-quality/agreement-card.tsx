"use client";

/**
 * "Agreement by feature": how often reviewers agreed with the model on each
 * feature, against the team's own bar (lib/hitl/agreement). Reviewers are
 * listed without a verdict or a colour: they may have seen different work.
 */

import { useMemo, useState } from "react";
import { Scale } from "lucide-react";
import { BlurInput } from "@/components/shared/blur-fields";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import {
  MIN_REVIEWS,
  RECENT_DAYS,
  agreementBy,
  countText,
  rangeText,
  reviewsWithin,
  validBar,
  verdictText,
  type AgreementRow,
  type AgreementVerdict,
} from "@/lib/hitl/agreement";
import type { HitlReview } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { shortText } from "@/lib/utils/cut-text";
import { AgreementAxis, AgreementRuler, BarFlag } from "./agreement-ruler";

/** Rows shown before "Show all". */
const ROWS = 10;

const VERDICT_COLOR: Record<AgreementVerdict, string> = {
  above: "text-success",
  below: "text-danger",
  at: "text-text",
  unclear: "text-sub",
};

function Row({ row, bar }: { row: AgreementRow; bar?: number }) {
  return (
    <li className="relative flex flex-wrap items-baseline gap-x-3 gap-y-0.5 border-t border-border py-2.5 text-sm sm:pr-[calc(50%+0.75rem)]">
      <span className="min-w-0 font-medium text-text [overflow-wrap:anywhere]">{row.name}</span>
      <span className="text-text">
        {countText(row)} ({Math.round(row.share * 100)}%)
      </span>
      {bar !== undefined && (
        <span className={cn("text-xs font-medium", VERDICT_COLOR[row.verdict])}>
          {verdictText(row.verdict, bar)}
        </span>
      )}
      <span className="basis-full text-xs text-sub">
        {rangeText(row, bar)}
        <AgreementRuler row={row} bar={bar} />
      </span>
    </li>
  );
}

export function AgreementCard({
  reviews,
  days,
  onDays,
  bar,
  onBar,
}: {
  reviews: readonly HitlReview[];
  /** The last N days, or null for every review. */
  days: number | null;
  onDays: (days: number | null) => void;
  /** The team's bar, in percent. */
  bar: number;
  onBar: (bar: number) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  /** Bars refused so far (a new key puts the box back to the bar in use), and why the last one was. */
  const [refused, setRefused] = useState({ n: 0, why: "" });
  const refuse = (what: string) =>
    setRefused(({ n }) => ({
      n: n + 1,
      why: what && `A whole number from 1 to 99. ${what} wasn't saved.`,
    }));
  const { features, reviewers } = useMemo(() => {
    const recent = reviewsWithin(reviews, days);
    return {
      features: agreementBy(recent, "feature", bar),
      reviewers: agreementBy(recent, "reviewer"),
    };
  }, [reviews, days, bar]);
  if (reviews.length === 0) return null;
  const shown = showAll ? features : features.slice(0, ROWS);

  return (
    <SectionCard title="Agreement by feature" icon={Scale}>
      <p className="mb-3 text-xs text-sub">
        How often reviewers agreed with the model, lowest first. A feature is above your bar only
        when even the low end of its likely range is, so a few good reviews aren&apos;t enough. None
        is judged on fewer than {MIN_REVIEWS} reviews.
      </p>
      <div className="mb-3 grid max-w-md gap-3 sm:grid-cols-2">
        <Field label="Reviews from">
          {(control) => (
            <select
              {...control}
              className="h-11 w-full rounded-md border border-input bg-card px-3 text-base text-text focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring pointer-fine:md:h-9 pointer-fine:md:text-sm"
              value={days === null ? "all" : "recent"}
              onChange={(e) => onDays(e.target.value === "all" ? null : RECENT_DAYS)}
            >
              <option value="recent">The last {RECENT_DAYS} days</option>
              <option value="all">All time</option>
            </select>
          )}
        </Field>
        <Field label="Your bar (%)" hint="A whole number, 1 to 99" error={refused.why || undefined}>
          {(control) => (
            <div
              // Said once: typing again takes it away, so a second refusal is read out too.
              onChange={() => setRefused((r) => (r.why ? { ...r, why: "" } : r))}
              // "80-90" reaches no onCommit: the box can't read it, and puts itself back.
              onBlurCapture={(e) => {
                if ((e.target as HTMLInputElement).validity?.badInput) refuse("What you typed");
              }}
            >
              <BlurInput
                key={refused.n}
                {...control}
                type="number"
                inputMode="numeric"
                min={1}
                max={99}
                step={1}
                value={String(bar)}
                onCommit={(text) => {
                  const next = validBar(text);
                  if (next !== null) onBar(next);
                  else refuse(text.trim() && `“${shortText(text.trim(), 12)}”`);
                }}
              />
            </div>
          )}
        </Field>
      </div>

      {features.length === 0 ? (
        <p className="text-sm text-sub">
          No reviews in the last {RECENT_DAYS} days. {reviews.length} older{" "}
          {reviews.length === 1 ? "one is" : "ones are"} under All time.
        </p>
      ) : (
        <>
          <BarFlag bar={bar} />
          <ul aria-label="Agreement by feature, lowest first">
            {shown.map((row) => (
              <Row key={row.name} row={row} bar={bar} />
            ))}
          </ul>
          <AgreementAxis />
        </>
      )}
      {features.length > ROWS && (
        <Button
          size="sm"
          variant="outline"
          className="mt-2"
          aria-expanded={showAll}
          onClick={() => setShowAll((v) => !v)}
        >
          {showAll ? `Show the lowest ${ROWS}` : `Show all ${features.length} features`}
        </Button>
      )}

      {reviewers.length > 1 && (
        <div className="mt-4">
          <h3 className="text-sm font-medium text-text">By reviewer</h3>
          <p className="mb-2 mt-1 text-xs text-sub">
            Reviewers may have seen different work, so a gap between two of them is something to
            talk through, not a score.
          </p>
          <ul aria-label="Agreement by reviewer">
            {reviewers.map((row) => (
              <Row key={row.name} row={row} />
            ))}
          </ul>
          <AgreementAxis />
        </div>
      )}
    </SectionCard>
  );
}
