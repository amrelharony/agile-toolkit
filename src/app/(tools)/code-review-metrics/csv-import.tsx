"use client";

import { useEffect, useId, useRef, useState } from "react";
import { FileUp, ListChecks } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { listAnd, plural } from "@/lib/charts/chart-text";
import {
  REVIEW_IMPORT_MAX,
  nowWallClock,
  parseReviewCsv,
  type ReviewCsvResult,
} from "@/lib/quality/review";
import type { PrSample } from "@/lib/stores/workspace-types";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";

/** At most this many row errors are listed; the rest are counted. */
const ERRORS_SHOWN = 20;

/**
 * Paste a CSV, check it, then import the rows that passed. Checking goes
 * through parseReviewCsv (lib/quality/review, on lib/utils/csv): a blank
 * number is a row error, never 0; a PR number logged already is skipped;
 * zone-suffixed times are read in this browser's time zone. Rows with
 * errors are listed by line, inline, and never imported. The page checks
 * the PR numbers against the log once more on import (onImport), for a PR
 * logged between the check and the import. A row for a PR logged as open
 * brings it up to date, or takes it out if it was closed without merging, so
 * pasting a fresh export keeps the log current. The check also says what the
 * ready rows' working hours will count (describeReady), and the page shows
 * that under the box while the check stands (onChecked).
 */
export function CsvImport({
  existing,
  newId,
  onImport,
  describeReady,
  onChecked,
}: {
  existing: readonly PrSample[];
  /** Ids for the imported rows (example ids while the example is open). */
  newId: () => string;
  /** The rows that passed, how many were left out, and the logged PRs to take out. */
  onImport: (samples: PrSample[], skipped: number, removals: PrSample[]) => void;
  /** What the ready rows' times will count, said with the check. */
  describeReady?: (ready: readonly PrSample[]) => string | null;
  /** The rows a check found ready; null once the box changes or they are imported. */
  onChecked?: (ready: readonly PrSample[] | null) => void;
}) {
  const [text, setText] = useState("");
  const [checked, setChecked] = useState<ReviewCsvResult | null>(null);
  const resultId = useId();
  const textRef = useRef<HTMLTextAreaElement>(null);
  const announce = useAnnounce();
  useEffect(() => onChecked?.(checked ? checked.samples : null), [checked, onChecked]);

  const check = () => {
    const result = parseReviewCsv(text, { existing, now: nowWallClock(), localize: true, newId });
    setChecked(result);
    // The result appears with its text in one render, which a live region
    // there would miss: the page's announcer reads the sentence out, and
    // what the ready rows' working hours count.
    const basis = describeReady?.(result.samples);
    announce(basis ? `${checkSummary(result)} ${basis}` : checkSummary(result));
  };

  const skipped = checked
    ? checked.errors.length + checked.duplicates.length + checked.closed + checked.notRead
    : 0;

  // Disabled until hydration: text typed earlier would be lost.
  return (
    <ReadyFieldset>
      <div className="space-y-3">
        <p className="text-xs text-sub">
          Columns, with a header row in any order or without one in this order:{" "}
          <code>
            prNumber, author, openedAt, mergedAt, reviewerCount, commentCount, linesChanged,
            description, firstReviewAt
          </code>
          . Times as <code>2026-05-09T14:30</code>; one with a zone (<code>…Z</code>) is read in
          your time zone. Comma, tab or semicolon separated; up to {REVIEW_IMPORT_MAX} rows.
        </p>
        <Field label="CSV rows" hideLabel>
          {(props) => (
            <Textarea
              {...props}
              ref={textRef}
              aria-describedby={
                [props["aria-describedby"], checked ? resultId : undefined]
                  .filter(Boolean)
                  .join(" ") || undefined
              }
              rows={4}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setChecked(null);
              }}
              placeholder="#1234,alice,2026-05-01T09:00,2026-05-01T17:30,2,14,120,Refactor auth"
              className="font-data text-xs"
            />
          )}
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={check} disabled={!text.trim()}>
            <ListChecks aria-hidden="true" />
            Check rows
          </Button>
          {checked && checked.samples.length + checked.removals.length > 0 && (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                onImport(checked.samples, skipped, checked.removals);
                setText("");
                setChecked(null);
                // This button goes once the rows are in: back to the box for the next paste.
                textRef.current?.focus();
              }}
            >
              <FileUp aria-hidden="true" />
              {importLabel(checked)}
            </Button>
          )}
        </div>
        {checked && (
          <div id={resultId} className="space-y-1 text-xs">
            <p className="text-text">{checkSummary(checked)}</p>
            {checked.errors.length > 0 && (
              <ul className="space-y-0.5 text-danger" aria-label="Rows that can't be imported">
                {checked.errors.slice(0, ERRORS_SHOWN).map((e) => (
                  <li key={`${e.row}:${e.message}`}>
                    Row {e.row}: {e.message}
                  </li>
                ))}
                {checked.errors.length > ERRORS_SHOWN && (
                  <li>
                    …and {plural(checked.errors.length - ERRORS_SHOWN, "more row")} with errors.
                  </li>
                )}
              </ul>
            )}
          </div>
        )}
      </div>
    </ReadyFieldset>
  );
}

/** The import button: "Import 2 pull requests", "Import 2 pull requests, take out 1", "Take out 1 closed pull request". */
function importLabel({ samples, removals }: ReviewCsvResult): string {
  if (samples.length === 0) return `Take out ${plural(removals.length, "closed pull request")}`;
  const rows = `Import ${plural(samples.length, "pull request")}`;
  return removals.length > 0 ? `${rows}, take out ${removals.length}` : rows;
}

/** At most this many PRs to take out are named; the rest are counted. */
const REMOVALS_NAMED = 5;

/** "PR 30 is logged as open but was closed without merging: importing takes it out of the log." */
function removalsText(removals: readonly PrSample[]): string {
  const one = removals.length === 1;
  const named = removals.slice(0, REMOVALS_NAMED).map((s) => s.prNumber ?? "");
  const more = removals.length - named.length;
  const names = listAnd(more > 0 ? [...named, `${more} more`] : named);
  return `${one ? "PR" : "PRs"} ${names} ${one ? "is" : "are"} logged as open but ${one ? "was" : "were"} closed without merging: importing takes ${one ? "it" : "them"} out of the log.`;
}

/**
 * The check in one sentence, shown and announced: what is ready, how many
 * rows have errors (listed under it), and what was skipped and why.
 */
export function checkSummary(checked: ReviewCsvResult): string {
  const parts: string[] = [];
  if (checked.samples.length > 0) {
    parts.push(`${plural(checked.samples.length, "row")} ready to import.`);
  } else if (checked.removals.length === 0) parts.push("No rows ready to import.");
  if (checked.updates > 0) {
    parts.push(
      checked.updates === checked.samples.length
        ? `${checked.updates === 1 ? "It updates a PR" : "They update PRs"} logged as open.`
        : `${checked.updates} of them ${checked.updates === 1 ? "updates a PR" : "update PRs"} logged as open.`
    );
  }
  if (checked.removals.length > 0) parts.push(removalsText(checked.removals));
  if (checked.errors.length > 0) {
    parts.push(`${plural(checked.errors.length, "row")} can't be imported (listed below).`);
  }
  if (checked.duplicates.length > 0) {
    const which = checked.duplicates.map((d) => `row ${d.row}: PR ${d.prNumber}`).join(", ");
    parts.push(`${plural(checked.duplicates.length, "row")} skipped as already logged (${which}).`);
  }
  if (checked.closed > 0) {
    parts.push(`${plural(checked.closed, "row")} left out as closed without merging.`);
  }
  if (checked.notRead > 0) {
    parts.push(`${plural(checked.notRead, "row")} past the first ${REVIEW_IMPORT_MAX} not read.`);
  }
  return parts.join(" ");
}
