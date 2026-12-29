"use client";

/**
 * Change curve: where each group affected by the change is now, from
 * Surprised to Making it ours, as a dated history with "What helps now"
 * for the latest reading, and a drawing of our own curve with a dot per
 * reading (its table is the text alternative). "Ask the group" opens the
 * page's one live round, above the initiatives (never in this tab), where
 * people pick on their own phones. Loaded with the tab (next/dynamic).
 */

import { useId, useRef, useState } from "react";
import { Plus, Radio, Trash2 } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { ChartFigure } from "@/components/shared/chart-card";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { useClientToday } from "@/hooks/use-client-today";
import { ADKAR_ACTIONS } from "@/lib/history/event-actions";
import type {
  AdkarGroup,
  AdkarInitiative,
  ChangeCurveReading,
  ChangeCurveStage,
} from "@/lib/stores/workspace-types";
import {
  CHANGE_CURVE_STAGES,
  CURVE_KEPT,
  CURVE_LABEL,
  CURVE_TOO_OLD,
  WHAT_HELPS,
  curveChartText,
  curveDayError,
  latestReading,
  readingKept,
  readingText,
  stageNumber,
  withGroup,
  withReading,
  withoutReading,
} from "@/lib/adkar/curve";
import { dayText } from "@/lib/adkar/read";
import { CURVE_ART } from "@/lib/ink/drawings/options/adkar";
import { undoable } from "@/lib/utils/undoable";
import { SELECT_CLASS } from "../../dependency-map/fields";
import { CurvePicture } from "./curve-picture";
import type { CurveAsk, Lens } from "./lens";

function GroupCurve({ group: g, lens, ask }: { group: AdkarGroup; lens: Lens; ask: CurveAsk }) {
  const today = useClientToday();
  const id = useId();
  const rowRef = useRef<HTMLLIElement>(null);
  const [stage, setStage] = useState<ChangeCurveStage | "">("");
  const [day, setDay] = useState("");
  const [error, setError] = useState<string | null>(null);
  const curve = g.curve ?? [];
  const latest = latestReading(curve);
  const on = day || today;
  const chart = curveChartText(g.name, curve);

  const add = () => {
    if (!stage) {
      setError("Pick where they are.");
      return;
    }
    const dayError = curveDayError(on, today || lens.today);
    if (dayError) {
      setError(dayError);
      return;
    }
    const reading: ChangeCurveReading = {
      id: `curve_${crypto.randomUUID().slice(0, 12)}`,
      stage,
      on: on.slice(0, 10),
      source: "typed",
    };
    // A day before every kept reading would drop off at once: say so, keep the form.
    if (!readingKept(g, reading)) {
      setError(CURVE_TOO_OLD);
      return;
    }
    const ok = lens.change((x) => withGroup(x, g.id, (gg) => withReading(gg, reading)));
    if (!ok) return;
    lens.record(ADKAR_ACTIONS.CURVE_SET, { stage });
    lens.announce(`${g.name}: ${readingText(reading)}`);
    setStage("");
    setDay("");
    setError(null);
  };

  const remove = (r: ChangeCurveReading, index: number) => {
    // Focus stays in the list: the next reading's delete, the one before, or Add reading.
    requestAnimationFrame(() => {
      const left = rowRef.current?.querySelectorAll<HTMLElement>("[data-curve-delete]") ?? [];
      const target =
        left[Math.min(index, left.length - 1)] ??
        rowRef.current?.querySelector<HTMLElement>("[data-curve-add]");
      target?.focus();
    });
    undoable({
      id: `adkar-curve-remove-${r.id}`,
      label: `Deleted ${g.name}'s reading “${readingText(r)}”`,
      apply: () => lens.change((x) => withGroup(x, g.id, (gg) => withoutReading(gg, r.id))),
      // Back in its place by day (withReading keeps the order and the cap).
      revert: () =>
        lens.change((x) =>
          withGroup(x, g.id, (gg) =>
            (gg.curve ?? []).some((y) => y.id === r.id) ? gg : withReading(gg, r)
          )
        ),
    });
    lens.announce("Deleted the reading");
  };

  const newestFirst = [...curve].reverse();
  const askText = ask.askingGroupId === g.id ? "Asking the group" : "Ask the group";

  return (
    <li ref={rowRef} className="space-y-3 rounded-lg border border-border bg-card p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 basis-48">
          <h5 className="text-sm font-semibold text-text">{g.name}</h5>
          <p className="text-xs text-sub">
            {latest ? `Now: ${readingText(latest)}` : "No reading yet."}
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="gap-1.5"
          data-ask-group={g.id}
          disabled={ask.reason !== null || ask.askingGroupId === g.id}
          aria-label={`${askText}: ${g.name}`}
          onClick={() => ask.onAsk(g)}
        >
          <Radio aria-hidden="true" />
          {askText}
        </Button>
      </div>

      {latest && (
        <p className="rounded-md border border-border bg-bg px-3 py-2 text-sm text-text">
          <span className="font-medium">What helps now: </span>
          {WHAT_HELPS[latest.stage]}
        </p>
      )}

      <div className="flex flex-wrap items-end gap-2">
        <Field
          label={
            <>
              Where are they now?<span className="sr-only"> ({g.name})</span>
            </>
          }
          error={error ?? undefined}
          className="min-w-0 flex-1 basis-48"
        >
          {(props) => (
            <select
              {...props}
              className={SELECT_CLASS}
              value={stage}
              onChange={(e) => {
                setStage(e.target.value as ChangeCurveStage | "");
                setError(null);
              }}
            >
              <option value="">Pick a stage</option>
              {CHANGE_CURVE_STAGES.map((s) => (
                <option key={s} value={s}>
                  {stageNumber(s)}. {CURVE_LABEL[s]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-on`} className="text-xs text-sub">
            On<span className="sr-only"> ({g.name})</span>
          </label>
          <Input
            id={`${id}-on`}
            type="date"
            max={today || undefined}
            className="w-40"
            value={on}
            onChange={(e) => {
              setDay(e.target.value);
              setError(null);
            }}
          />
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="gap-1.5 pointer-coarse:min-h-11"
          data-curve-add=""
          aria-label={`Add reading for ${g.name}`}
          onClick={add}
        >
          <Plus aria-hidden="true" />
          Add reading
        </Button>
      </div>

      {curve.length > 0 && (
        <>
          <ChartFigure
            label={`${g.name} on the change curve`}
            summary={chart.summary}
            table={chart.table}
            plotClassName="mx-auto max-w-xl"
          >
            <CurvePicture curve={curve} />
          </ChartFigure>
          <details className="rounded-md border border-border bg-bg px-3 py-1">
            <summary className="min-h-11 cursor-pointer py-2 text-sm text-text pointer-fine:min-h-9">
              {g.name}&apos;s readings ({curve.length})
            </summary>
            <ol className="space-y-1 pb-2">
              {newestFirst.map((r, k) => (
                <li key={r.id} className="flex items-center gap-2 text-sm text-text">
                  <span className="min-w-0 flex-1">
                    {CURVE_LABEL[r.stage]} · {dayText(r.on)}
                    {r.source === "room" && (
                      <span className="text-xs text-sub">
                        {" "}
                        · from {r.answers ?? 0} {r.answers === 1 ? "answer" : "answers"}
                      </span>
                    )}
                  </span>
                  <IconButton
                    label={`Delete ${g.name}'s reading ${readingText(r)}`}
                    icon={<Trash2 className="h-3.5 w-3.5" />}
                    className="text-sub hover:text-danger"
                    data-curve-delete=""
                    onClick={() => remove(r, k)}
                  />
                </li>
              ))}
            </ol>
          </details>
        </>
      )}
    </li>
  );
}

export function ChangeCurve({
  initiative: i,
  lens,
  ask,
}: {
  initiative: AdkarInitiative;
  lens: Lens;
  ask: CurveAsk;
}) {
  const groups = i.groups ?? [];
  if (groups.length === 0) {
    return (
      <p className="text-sm text-sub">
        Add the groups this change affects on the ADKAR tab, then say where each one is on the
        change curve.
      </p>
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-sub">
        Where is each group with the change? Each group keeps its latest {CURVE_KEPT} readings; the
        oldest goes when a new one comes.
      </p>
      <div className="@container">
        <ol
          aria-label="The change curve's stages"
          className="grid grid-cols-4 gap-x-2 gap-y-3 text-xs text-sub @xl:grid-cols-7"
        >
          {CHANGE_CURVE_STAGES.map((s) => (
            <li key={s} className="flex min-w-0 flex-col items-center gap-1 text-center">
              <span className="ink-slot">
                <InkArt drawing={CURVE_ART[s]} still rich className="h-14 w-14" />
              </span>
              <span className="min-w-0">
                {stageNumber(s)}. {CURVE_LABEL[s]}
              </span>
            </li>
          ))}
        </ol>
      </div>
      {ask.reason && <p className="text-xs text-sub">{ask.reason}</p>}
      <ul className="space-y-3">
        {groups.map((g) => (
          <GroupCurve key={g.id} group={g} lens={lens} ask={ask} />
        ))}
      </ul>
    </div>
  );
}
