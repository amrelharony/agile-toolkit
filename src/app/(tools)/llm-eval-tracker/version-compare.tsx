"use client";

/**
 * "Compare versions": every prompt version and model logged on a dataset with
 * the likely range of its score, and whether one is really better than another
 * (lib/evals/compare). Read only, from the eval log.
 */

import { useMemo, useState } from "react";
import { Scale } from "lucide-react";
import { SectionCard } from "@/components/shared/section-card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  caseByCaseText,
  EVAL_CASES_MAX,
  compareEntries,
  comparisonText,
  evalEntries,
  type EvalEntry,
  type EvalRange,
} from "@/lib/evals/compare";
import type { LLMEval } from "@/lib/stores/workspace-types";

const NATIVE_SELECT =
  "flex h-11 pointer-fine:md:h-9 w-full rounded-md border border-input bg-card px-3 text-base pointer-fine:md:text-sm text-text focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

/** "74–91%", or null without a range. */
export function rangeText(range: EvalRange | null): string | null {
  if (!range) return null;
  const whole = (v: number) => Math.round(v * 100);
  return `${whole(range.low)}–${whole(range.high)}%`;
}

/** A count typed by hand: null while it is empty or not a whole number. */
function countOf(text: string): number | null {
  const n = Number(text);
  return text.trim() !== "" && Number.isInteger(n) && n >= 0 && n <= EVAL_CASES_MAX ? n : null;
}

export function VersionCompare({ evals }: { evals: readonly LLMEval[] }) {
  // Datasets, the one that ran last first.
  const datasets = useMemo(() => {
    const byDate = [...evals].sort(
      (a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime()
    );
    return Array.from(new Set(byDate.map((e) => e.dataset)));
  }, [evals]);
  const [picked, setPicked] = useState<string | null>(null);
  const dataset = picked !== null && datasets.includes(picked) ? picked : datasets[0];
  const entries = useMemo(
    () => (dataset === undefined ? [] : evalEntries(evals, dataset)),
    [evals, dataset]
  );
  if (dataset === undefined || entries.length === 0) return null;

  return (
    <SectionCard title="Compare versions" icon={Scale}>
      <div className="space-y-4">
        {datasets.length > 1 && (
          <Field label="Dataset to compare" className="max-w-sm">
            {(control) => (
              <select
                {...control}
                className={NATIVE_SELECT}
                value={dataset}
                onChange={(e) => setPicked(e.target.value)}
              >
                {datasets.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
        {/* Keyed: another dataset starts from its own two latest versions. */}
        {entries.length > 1 ? (
          <Comparison key={dataset} entries={entries} />
        ) : (
          <p className="text-sm text-text">
            Only {entries[0].label} has run on this dataset. Log another prompt version or model on
            it to compare them.
          </p>
        )}
        <EntryTable entries={entries} dataset={dataset} />
      </div>
    </SectionCard>
  );
}

function Comparison({ entries }: { entries: EvalEntry[] }) {
  const [toKey, setToKey] = useState(entries[0].key);
  const [fromKey, setFromKey] = useState(entries[1].key);
  const [onlyFrom, setOnlyFrom] = useState("");
  const [onlyTo, setOnlyTo] = useState("");
  // A removed run can take its version with it.
  const to = entries.find((e) => e.key === toKey) ?? entries[0];
  const from =
    entries.find((e) => e.key === fromKey && e.key !== to.key) ??
    entries.find((e) => e.key !== to.key) ??
    entries[1];
  const comparison = compareEntries(from, to);
  const a = countOf(onlyFrom);
  const b = countOf(onlyTo);

  const pick = (which: "to" | "from", key: string) => {
    // Picking the version on the other side swaps the two.
    if (which === "to") {
      if (key === from.key) setFromKey(to.key);
      setToKey(key);
    } else {
      if (key === to.key) setToKey(from.key);
      setFromKey(key);
    }
    setOnlyFrom("");
    setOnlyTo("");
  };
  const options = entries.map((e) => (
    <option key={e.key} value={e.key}>
      {e.label}
    </option>
  ));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Version">
          {(control) => (
            <select
              {...control}
              className={NATIVE_SELECT}
              value={to.key}
              onChange={(e) => pick("to", e.target.value)}
            >
              {options}
            </select>
          )}
        </Field>
        <Field label="Against">
          {(control) => (
            <select
              {...control}
              className={NATIVE_SELECT}
              value={from.key}
              onChange={(e) => pick("from", e.target.value)}
            >
              {options}
            </select>
          )}
        </Field>
      </div>
      <p
        role="status"
        className="break-words text-sm font-medium text-text"
        data-field="eval-comparison"
      >
        {comparisonText(from, to, comparison)}
      </p>
      <details className="rounded-md border border-border p-3">
        <summary className="cursor-pointer text-sm text-text">
          Same test cases, marked right or wrong? Compare case by case
        </summary>
        <div className="mt-3 space-y-3">
          <p className="text-xs text-sub">
            Use the latest run included for each version, with the same cases marked right or wrong.
            Enter how many only one got right. Nothing here is saved.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field
              label={`Right only in ${to.label}`}
              error={
                onlyTo && b === null
                  ? `Enter a whole number from 0 to ${EVAL_CASES_MAX}.`
                  : undefined
              }
            >
              {(control) => (
                <Input
                  {...control}
                  type="number"
                  min="0"
                  step="1"
                  value={onlyTo}
                  onChange={(e) => setOnlyTo(e.target.value)}
                />
              )}
            </Field>
            <Field
              label={`Right only in ${from.label}`}
              error={
                onlyFrom && a === null
                  ? `Enter a whole number from 0 to ${EVAL_CASES_MAX}.`
                  : undefined
              }
            >
              {(control) => (
                <Input
                  {...control}
                  type="number"
                  min="0"
                  step="1"
                  value={onlyFrom}
                  onChange={(e) => setOnlyFrom(e.target.value)}
                />
              )}
            </Field>
          </div>
          {a !== null && b !== null && (
            <p
              role="status"
              className="break-words text-sm font-medium text-text"
              data-field="case-by-case"
            >
              {caseByCaseText(from, to, a, b)}
            </p>
          )}
        </div>
      </details>
    </div>
  );
}

function EntryTable({ entries, dataset }: { entries: EvalEntry[]; dataset: string }) {
  return (
    <div className="space-y-2">
      <table className="w-full text-sm">
        <caption className="sr-only">Versions run on {dataset}, the latest first</caption>
        <thead>
          <tr className="border-b border-border text-left text-xs text-sub">
            <th scope="col" className="py-1.5 pr-3 font-medium">
              Version
            </th>
            <th scope="col" className="hidden py-1.5 pr-3 text-right font-medium sm:table-cell">
              Runs
            </th>
            <th scope="col" className="hidden py-1.5 pr-3 text-right font-medium sm:table-cell">
              Cases
            </th>
            <th scope="col" className="py-1.5 pr-3 text-right font-medium">
              Score
            </th>
            <th scope="col" className="py-1.5 text-right font-medium">
              Likely
            </th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e) => (
            <tr key={e.key} className="border-b border-border">
              <th
                scope="row"
                className="py-2 pr-3 text-left font-medium text-text [overflow-wrap:anywhere]"
              >
                {e.label}
                {/* The two columns a phone has no room for. */}
                <span className="block text-xs font-normal text-sub sm:hidden">
                  {e.runs} {e.runs === 1 ? "run" : "runs"}
                  {e.cases !== undefined &&
                    `, ${e.cases} ${e.cases === 1 ? "test case" : "test cases"}`}
                </span>
              </th>
              <td className="hidden py-2 pr-3 text-right font-data text-text sm:table-cell">
                {e.runs}
              </td>
              <td className="hidden py-2 pr-3 text-right font-data text-text sm:table-cell">
                {e.cases ?? "—"}
              </td>
              <td className="py-2 pr-3 text-right font-data text-text">
                {(e.score * 100).toFixed(1)}%
              </td>
              <td className="whitespace-nowrap py-2 text-right font-data text-text">
                {rangeText(e.range) ?? "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs text-sub">
        Likely: where the score would land on other test cases like these, 9 times in 10. It needs
        the number of test cases, and running the same ones again doesn&apos;t narrow it.
      </p>
    </div>
  );
}
