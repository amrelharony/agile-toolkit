"use client";

import { useId, useMemo, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCostUsd } from "@/lib/llm/pricing";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { TokenSpend } from "@/lib/stores/workspace-types";
import {
  runsOnText,
  runsText,
  runsToCost,
  shareCost,
  unknownCosts,
  unknownCostText,
} from "@/lib/token-cost/spend";
import { WINDOW_DAYS } from "@/lib/token-cost/window";
import { undoable } from "@/lib/utils/undoable";

/** The table's amount as somebody would type it: in cents, or in three digits under a dollar. */
function amountText(usd: number): string {
  return usd >= 1 ? usd.toFixed(2) : String(Number(usd.toPrecision(3)));
}

/** Where the amount in the field comes from, or where to find it. */
function hint(inTable: boolean, one: boolean): string {
  if (inTable) {
    return `Worked out from ${one ? "its" : "their"} tokens and our price table. Change it if your bill says otherwise.`;
  }
  return one
    ? "Type it from your provider's bill, or 0 if it was free."
    : "Type the total from your provider's bill, or 0 if they were free. It's shared out by their tokens.";
}

/**
 * Says which runs have no known cost, and takes it: one amount for all of them,
 * filled in when the price table has their model by now. From then on they
 * count like any other row. `rows` are those of the days the budget covers.
 */
export function UnknownCostNote({
  rows,
  onSet,
}: {
  rows: readonly TokenSpend[];
  onSet: (runs: number, costUsd: number) => void;
}) {
  const id = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  /** What was typed; null while the field shows the table's amount. */
  const [draft, setDraft] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  /** Said in the note's place once its cost is set; the focus goes there. */
  const [done, setDone] = useState<string | null>(null);

  const unknown = useMemo(() => unknownCosts(rows), [rows]);
  const next = useMemo(() => runsToCost(rows), [rows]);
  if (!unknown || !next) {
    return done ? (
      <div ref={boxRef} tabIndex={-1} className="text-sm text-text outline-none">
        <p>{done}</p>
      </div>
    ) : null;
  }

  const count = next.runs.length;
  const shown = draft ?? (next.tableUsd === null ? "" : amountText(next.tableUsd));

  function save(e: FormEvent) {
    e.preventDefault();
    if (!next) return;
    // The field rounds the table's amount; left alone, the exact one counts.
    const costUsd = draft === null && next.tableUsd !== null ? next.tableUsd : parseFloat(shown);
    if (!Number.isFinite(costUsd) || costUsd < 0) {
      setMissing(true);
      inputRef.current?.focus();
      return;
    }
    const costs = shareCost(next, costUsd);
    const before = new Map(next.runs.map((x) => [x.id, x]));
    const change = (fn: (x: TokenSpend) => TokenSpend) =>
      useWorkspaceStore.setState((s) => ({ tokenSpend: (s.tokenSpend ?? []).map(fn) }));
    undoable({
      label: `Set the cost of ${runsText(count)} to ${formatCostUsd(costUsd)}`,
      apply: () =>
        change((x) => {
          const share = costs.get(x.id);
          return share === undefined ? x : { ...x, costUsd: share, costUnknown: false };
        }),
      revert: () => {
        change((x) => before.get(x.id) ?? x);
        setDone(null);
      },
    });
    onSet(count, costUsd);
    setDraft(null);
    setMissing(false);
    setDone(`The cost of ${runsText(count)} is set: ${formatCostUsd(costUsd)}.`);
    boxRef.current?.focus();
  }

  return (
    <div
      ref={boxRef}
      tabIndex={-1}
      className="rounded border border-warning/30 bg-warning/5 p-3 text-sm text-text outline-none [overflow-wrap:anywhere]"
    >
      {done && <p className="mb-2">{done}</p>}
      <p>
        {unknownCostText(unknown, undefined, ` in the last ${WINDOW_DAYS} days`)} The totals, the
        chart and the projection leave {unknown.runs === 1 ? "it" : "them"} out.
      </p>
      <form noValidate onSubmit={save} className="mt-3">
        <label htmlFor={`${id}-cost`} className="text-xs">
          Cost in USD of{" "}
          {count < unknown.runs
            ? runsOnText(unknownCosts(next.runs)!)
            : count === 1
              ? "this run"
              : `these ${runsText(count)}`}
        </label>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <Input
            ref={inputRef}
            id={`${id}-cost`}
            type="number"
            min="0"
            step="any"
            className="w-36"
            value={shown}
            onChange={(e) => {
              setDraft(e.target.value);
              setMissing(false);
            }}
            aria-invalid={missing || undefined}
            aria-describedby={missing ? `${id}-missing ${id}-hint` : `${id}-hint`}
          />
          <Button type="submit">{count === 1 ? "Set its cost" : "Set their cost"}</Button>
        </div>
        {missing && (
          <p id={`${id}-missing`} role="alert" className="mt-1 text-xs text-danger">
            Type an amount in USD, 0 or more.
          </p>
        )}
        <p id={`${id}-hint`} className="mt-1 text-xs">
          {hint(next.tableUsd !== null, count === 1)}
        </p>
      </form>
    </div>
  );
}
