"use client";

/**
 * "Compare versions": every prompt version and model logged on a dataset with
 * the likely range of its score, and whether one is really better than another
 * (lib/evals/compare). Read only, from the eval log.
 */

import { useMemo, useState } from "react";
import { Scale } from "lucide-react";
import { SectionCard } from "@/components/shared/section-card";
import { Ruler, type RulerMark } from "@/components/ink/ruler";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  caseByCaseText,
  compareEntries,
  comparisonText,
  evalEntries,
  type EvalEntry,
  type EvalRange,
} from "@/lib/evals/compare";
import type { LLMEval } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

const NATIVE_SELECT =
  "flex h-11 pointer-fine:md:h-9 w-full rounded-md border border-input bg-card px-3 text-base pointer-fine:md:text-sm text-text focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

/** "74–91%", or null without a range. */
export function rangeText(range: EvalRange | null): string | null {
  if (!range) return null;
  const whole = (v: number) => Math.round(v * 100);
  return `${whole(range.low)}–${whole(range.high)}%`;
}

/** The two versions that are compared: their marks have the same paint in the table and in the form. */
const PAINT = { to: "var(--accent)", from: "var(--accent2)" } as const;

/** A version's mark before its field's label. */
function MarkOf({ side }: { side: keyof typeof PAINT }) {
  return (
    <span
      className="mr-1.5 inline-block h-3 w-3 rounded-full border-2 border-text align-[-1px]"
      style={{ backgroundColor: PAINT[side] }}
      aria-hidden="true"
    />
  );
}

/** A count typed by hand: null while it is empty or not a whole number. */
function countOf(text: string): number | null {
  const n = Number(text);
  return text.trim() !== "" && Number.isInteger(n) && n >= 0 && n <= 100_000 ? n : null;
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
          <Comparison key={dataset} entries={entries} dataset={dataset} />
        ) : (
          <>
            <p className="text-sm text-text">
              Only {entries[0].label} has run on this dataset. Log another prompt version or model
              on it to compare them.
            </p>
            <EntryTable entries={entries} dataset={dataset} />
          </>
        )}
      </div>
    </SectionCard>
  );
}

function Comparison({ entries, dataset }: { entries: EvalEntry[]; dataset: string }) {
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
        <Field
          label={
            <>
              <MarkOf side="to" />
              Version
            </>
          }
        >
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
        <Field
          label={
            <>
              <MarkOf side="from" />
              Against
            </>
          }
        >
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
            Only the cases where the two differ say which is better, so this settles a small gap
            with far fewer cases. Count them from one run of each. Nothing here is saved.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field
              label={`Right only in ${to.label}`}
              error={onlyTo && b === null ? "Enter a whole number, 0 or more." : undefined}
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
              error={onlyFrom && a === null ? "Enter a whole number, 0 or more." : undefined}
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
      <EntryTable
        entries={entries}
        dataset={dataset}
        paint={{ [from.key]: PAINT.from, [to.key]: PAINT.to }}
      />
    </div>
  );
}

/** A version's score on the scale of 0 to 100, on the band it would likely land in. */
function marksOf(e: EvalEntry, color = "var(--sub)"): RulerMark[] {
  return [
    ...(e.range
      ? [{ kind: "range" as const, from: e.range.low * 100, to: e.range.high * 100, color }]
      : []),
    { kind: "now", at: e.score * 100, color },
  ];
}

function EntryTable({
  entries,
  dataset,
  paint,
}: {
  entries: EvalEntry[];
  dataset: string;
  /** The paint of the versions that are compared, by their key. */
  paint?: Readonly<Record<string, string>>;
}) {
  return (
    <div className="space-y-2 @container">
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
          {entries.map((e, i) => (
            <tr key={e.key} className="border-b border-border align-top @xl:align-middle">
              <th
                scope="row"
                className={cn(
                  "relative pr-3 pt-2 text-left font-medium text-text [overflow-wrap:anywhere] @xl:pb-2",
                  i === entries.length - 1 ? "pb-14" : "pb-10"
                )}
              >
                {e.label}
                {/* The two columns a phone has no room for. */}
                <span className="block text-xs font-normal text-sub sm:hidden">
                  {e.runs} {e.runs === 1 ? "run" : "runs"}
                  {e.cases !== undefined &&
                    `, ${e.cases} ${e.cases === 1 ? "test case" : "test cases"}`}
                </span>
                {/* Without room beside the numbers the scale runs under the whole row. */}
                <div
                  className="absolute bottom-2 left-0 w-[100cqw] font-normal @xl:static @xl:w-auto @xl:max-w-md @xl:pr-4"
                  aria-hidden="true"
                >
                  <Ruler ticks={4} marks={marksOf(e, paint?.[e.key])} className="-mx-2" />
                  {i === entries.length - 1 && (
                    <div className="relative h-4 font-data text-xs text-sub">
                      <span className="absolute left-0">0</span>
                      <span className="absolute left-1/2 -translate-x-1/2">50</span>
                      <span className="absolute right-0">100%</span>
                    </div>
                  )}
                </div>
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
