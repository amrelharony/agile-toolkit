"use client";

import { useState } from "react";
import { nanoid } from "nanoid";
import { Flag, Trash2 } from "lucide-react";
import { ChartFigure } from "@/components/shared/chart-card";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { CalendarLeaf } from "@/components/ink/calendar-leaf";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { cheer } from "@/lib/celebrate/cheer";
import { NO_VALUE, listAnd } from "@/lib/charts/chart-text";
import { PI_PLANNING_ACTIONS } from "@/lib/history/event-actions";
import {
  ACTUAL_BV_MAX,
  BAND_MAX,
  DEFAULT_BAND,
  HISTORY_MAX,
  PI_NAME_MAX,
  appendCapped,
  cleanText,
  localDayOf,
  removeAppended,
  type PiBand,
  type PiObjective,
  type PiRecord,
  type PiState,
} from "@/lib/pi-planning/model";
import {
  HISTORY_AVERAGE_MIN,
  bandOf,
  bandText,
  historyAverage,
  piPredictability,
  predictabilityVerdict,
  recordFrom,
  recordPct,
  repeatedClose,
  teamPctText,
  type TeamPredictability,
} from "@/lib/pi-planning/predictability";
import { cn } from "@/lib/utils";
import { parseNumber, type Validation } from "@/lib/utils/form";
import { undoable } from "@/lib/utils/undoable";
import { dayLabel } from "../dependency-map/format";
import { SelectField } from "../dependency-map/fields";

type Log = (action: string, payload?: Record<string, unknown>) => void;
type Update = (fn: (s: PiState) => PiState) => void;

/* ── The PI's name and band ─────────────────────────────────────────── */

interface SettingsDraft {
  name: string;
  low: string;
  high: string;
}
export interface SettingsValues {
  name?: string;
  /** Undefined: back to the common aim. */
  band?: PiBand;
}

/**
 * The PI's name is optional. The band's two ends are whole percentages
 * from 0 to BAND_MAX, the lower one first; both blank goes back to the
 * common aim (80–100%), one blank is an error rather than a guess.
 */
export function validatePiSettings(
  d: SettingsDraft
): Validation<SettingsValues, keyof SettingsDraft> {
  const errors: Partial<Record<keyof SettingsDraft, string>> = {};
  const low = parseNumber(d.low);
  const high = parseNumber(d.high);
  const bad = (v: number | undefined) =>
    v === undefined || !Number.isInteger(v) || v < 0 || v > BAND_MAX;
  const blank = low === undefined && high === undefined;
  if (!blank) {
    if (bad(low)) errors.low = `Give the lower end as a whole number from 0 to ${BAND_MAX}.`;
    if (bad(high)) errors.high = `Give the upper end as a whole number from 0 to ${BAND_MAX}.`;
    if (!errors.low && !errors.high && (low as number) > (high as number)) {
      errors.high = "The upper end can't be below the lower one.";
    }
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  // Cut without splitting a character: half an emoji makes the cloud row refuse the board.
  const name = cleanText(d.name, PI_NAME_MAX);
  return {
    ok: true,
    values: {
      ...(name ? { name } : {}),
      ...(blank ? {} : { band: { low: low as number, high: high as number } }),
    },
  };
}

/** The form's fields for a saved name and band (the common aim while none is set). */
const draftOf = (name: string | undefined, band: PiBand): SettingsDraft => ({
  name: name ?? "",
  low: String(band.low),
  high: String(band.high),
});

/**
 * The PI's name and band. The form stays mounted when it saves, so focus
 * stays on the field or button the user was on, and a status line says it
 * saved; when the saved values change from elsewhere (another tab, an
 * Undo), the fields nobody has typed in follow them.
 */
function SettingsForm({ state, onSave }: { state: PiState; onSave: (v: SettingsValues) => void }) {
  const band = bandOf(state);
  const [status, setStatus] = useState("");
  const form = useItemForm<SettingsDraft, SettingsValues, keyof SettingsDraft>({
    initial: () => draftOf(state.name, band),
    validate: validatePiSettings,
    onSave: (v) => {
      onSave(v);
      // The fields show what was kept: the name trimmed, a cleared band as the common aim.
      form.reset(draftOf(v.name, v.band ?? DEFAULT_BAND));
      setStatus("Saved the PI's name and aim.");
    },
    resetOnSave: false,
  });
  const { draft, errors } = form;
  const update = (patch: Partial<SettingsDraft>) => {
    setStatus("");
    form.update(patch);
  };
  return (
    <ItemForm
      form={form}
      submitLabel="Save name and aim"
      className="space-y-3"
      footer={
        <p
          role="status"
          aria-live="polite"
          className={cn("text-sm text-sub", !status && "sr-only")}
        >
          {status}
        </p>
      }
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_8rem_8rem]">
        <Field label="PI name" hint="Optional. Its closed record keeps it." error={errors.name}>
          {(props) => (
            <Input
              {...props}
              maxLength={PI_NAME_MAX}
              value={draft.name}
              placeholder="e.g. PI 2026.4"
              onChange={(e) => update({ name: e.target.value })}
            />
          )}
        </Field>
        <Field label="Aim from (%)" error={errors.low}>
          {(props) => (
            <Input
              {...props}
              type="number"
              inputMode="numeric"
              min={0}
              max={BAND_MAX}
              value={draft.low}
              onChange={(e) => update({ low: e.target.value })}
            />
          )}
        </Field>
        <Field label="Aim to (%)" error={errors.high}>
          {(props) => (
            <Input
              {...props}
              type="number"
              inputMode="numeric"
              min={0}
              max={BAND_MAX}
              value={draft.high}
              onChange={(e) => update({ high: e.target.value })}
            />
          )}
        </Field>
      </div>
      <p className="text-xs text-sub">
        {DEFAULT_BAND.low}–{DEFAULT_BAND.high}% is a common aim, not a rule: set the band your train
        agrees on, or clear both ends to go back to it.
      </p>
    </ItemForm>
  );
}

/* ── Bars ───────────────────────────────────────────────────────────── */

const STATUS_BAR: Record<TeamPredictability["status"], string> = {
  "nothing-planned": "bg-sub/40",
  "to-score": "bg-sub/40",
  below: "bg-warning",
  within: "bg-success",
  above: "bg-accent",
};

const STATUS_WORDS: Record<TeamPredictability["status"], string> = {
  "nothing-planned": "",
  "to-score": "",
  below: "below the aim",
  within: "within the aim",
  above: "above the aim",
};

/** The words have a set width, so every bar has the same length and scale. */
const BAR_ROW =
  "grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)] items-center gap-x-2 gap-y-0.5 text-xs sm:grid-cols-[minmax(0,8rem)_minmax(0,1fr)_15rem]";

/** Over the bars: the ends of the aim, on the scale they share. */
function AimBracket({ band, at }: { band: PiBand; at: (pct: number) => string }) {
  return (
    <span className="relative block h-7" data-aim={bandText(band)}>
      <span
        className="absolute top-0 -translate-x-1/2 whitespace-nowrap font-mono text-xs leading-4 text-text"
        // Kept off the ends, where half of it would hang over the next column.
        style={{
          left: `clamp(1.75rem, calc((${at(band.low)} + ${at(band.high)}) / 2), calc(100% - 1.75rem))`,
        }}
      >
        {bandText(band)}
      </span>
      <span
        className="absolute bottom-0 h-2 rounded-t-[3px] border-[1.5px] border-b-0 border-text"
        style={{ left: at(band.low), width: `calc(${at(band.high)} - ${at(band.low)})` }}
      />
    </span>
  );
}

function PredictabilityBars({ state }: { state: PiState }) {
  const p = piPredictability(state);
  const pcts = p.teams.flatMap((t) => (t.pct === null ? [] : [t.pct]));
  // The scale's right end: 120%, or further when a team or the band goes past it.
  const top = Math.max(120, p.band.high, ...pcts, p.total?.pct ?? 0);
  const at = (pct: number) => `${Math.min(100, (pct / top) * 100)}%`;
  const rows = [
    ...p.teams.map((t) => ({ key: t.teamId, name: t.name || "Unnamed team", row: t })),
    ...(p.total && p.total.teams > 1
      ? [
          {
            key: "train",
            name: "Train",
            row: { ...p.total, toScore: 0 } as Pick<
              TeamPredictability,
              "pct" | "status" | "toScore" | "plannedBv" | "actualBv"
            >,
          },
        ]
      : []),
  ];
  return (
    <ChartFigure
      label="Predictability per team"
      summary={predictabilityVerdict(p)}
      table={{
        caption: "Planned against actual business value per team",
        columns: ["Team", "Planned BV", "Actual BV", "Predictability"],
        rows: rows.map(({ name, row }) => [
          name,
          row.plannedBv,
          row.plannedBv > 0 ? row.actualBv : NO_VALUE,
          teamPctText(row),
        ]),
      }}
    >
      <ul className="space-y-2">
        <li aria-hidden="true" className={BAR_ROW}>
          <span className="col-start-2">
            <AimBracket band={p.band} at={at} />
          </span>
        </li>
        {rows.map(({ key, name, row }) => (
          <li
            key={key}
            className={cn(BAR_ROW, key === "train" && "border-t border-border pt-2 font-medium")}
          >
            <span className="line-clamp-2 min-w-0 text-text [overflow-wrap:anywhere]" title={name}>
              {name}
            </span>
            <span className={cn("meter", key === "train" ? "h-5" : "h-3.5")}>
              <span
                aria-hidden="true"
                className="absolute inset-y-0 bg-success/20"
                style={{
                  left: at(p.band.low),
                  width: `calc(${at(p.band.high)} - ${at(p.band.low)})`,
                }}
              />
              {row.pct !== null && (
                <span
                  className={cn("meter-fill relative", STATUS_BAR[row.status])}
                  style={{ width: at(row.pct) }}
                />
              )}
            </span>
            <span className="col-span-2 font-mono text-text sm:col-span-1 sm:text-right">
              {teamPctText(row)}
              {row.pct !== null && (
                <span className="font-sans text-sub">
                  {" "}
                  · BV {row.actualBv} of {row.plannedBv} · {STATUS_WORDS[row.status]}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-sub">
        The shaded part of each bar is the aim, {bandText(p.band)}.
      </p>
    </ChartFigure>
  );
}

/* ── Closed PIs ─────────────────────────────────────────────────────── */

/** More closed PIs than this side by side and their names no longer fit under them. */
const NAMES_MAX = 6;

/**
 * The closed PIs from the oldest to the newest, each a dot at its percentage over
 * the aim. The dots aren't joined: no trend is read from so few. The list under it
 * has the same numbers in words.
 */
function ClosedRun({ history, band }: { history: readonly PiRecord[]; band: PiBand }) {
  const run = history.flatMap((r) => {
    const pct = recordPct(r);
    return pct === null ? [] : [{ id: r.id, name: r.name, pct }];
  });
  if (run.length < 2) return null;
  // Room over the highest dot for its number.
  const top = Math.max(120, band.high, ...run.map((r) => r.pct + 20));
  const up = (pct: number) => `${(pct / top) * 100}%`;
  return (
    <div aria-hidden="true" className="pb-2" data-run={run.length}>
      <div className="relative h-32 border-b-[1.5px] border-text">
        <span
          className="absolute inset-x-0 flex items-center rounded-sm bg-success/20 font-mono text-xs leading-none text-text"
          style={{ bottom: up(band.low), height: `calc(${up(band.high)} - ${up(band.low)})` }}
        >
          {bandText(band)}
        </span>
        <div className="absolute inset-y-0 left-16 right-0 flex">
          {run.map((r) => (
            <span key={r.id} className="relative flex-1">
              <span
                className="absolute left-1/2 h-3 w-3 -translate-x-1/2 translate-y-1/2 rounded-full border-[1.5px] border-text bg-accent"
                style={{ bottom: up(r.pct) }}
              />
              <span
                className="absolute left-1/2 -translate-x-1/2 pb-2 font-mono text-xs leading-4 text-text"
                style={{ bottom: up(r.pct) }}
              >
                {r.pct}%
              </span>
            </span>
          ))}
        </div>
      </div>
      {run.length <= NAMES_MAX && (
        <div className="ml-16 flex pt-1 text-center text-xs text-sub">
          {run.map((r) => (
            <span key={r.id} className="min-w-0 flex-1 truncate px-1">
              {r.name}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * The closed PIs, newest first, each deleted with Undo, and their average
 * from three. The section shows them under its bars, and the page shows
 * them on their own when the board has no teams left (removing a team
 * keeps its closed PIs).
 */
export function ClosedPis({
  history,
  band = DEFAULT_BAND,
  update,
}: {
  history: PiRecord[];
  /** The aim their run is drawn over. */
  band?: PiBand;
  update: Update;
}) {
  const average = historyAverage(history);
  const { refFor, returnTo } = useReturnFocus();

  const removeRecord = (record: PiRecord) => {
    returnTo("closed", { keepPlace: true });
    let index = -1;
    undoable({
      label: `Deleted ${record.name || "the closed PI"} from the history`,
      apply: () =>
        update((s) => {
          const list = s.history ?? [];
          index = list.findIndex((r) => r.id === record.id);
          return { ...s, history: list.filter((r) => r.id !== record.id) };
        }),
      revert: () =>
        update((s) => {
          const list = [...(s.history ?? [])];
          if (list.some((r) => r.id === record.id)) return s;
          list.splice(index < 0 ? list.length : Math.min(index, list.length), 0, record);
          return { ...s, history: list.slice(-HISTORY_MAX) };
        }),
    });
  };

  return (
    <>
      {/* Focus comes here when a row is deleted, its button gone with it. */}
      <h3 ref={refFor("closed")} tabIndex={-1} className="text-sm font-semibold text-text">
        Closed PIs
      </h3>
      {history.length === 0 ? (
        <p className="text-sm text-sub">
          None yet. Close a PI once its objectives are scored, and it stays here when the board
          moves on.
        </p>
      ) : (
        <>
          <ClosedRun history={history} band={band} />
          <ul className="divide-y divide-border" aria-label="Closed PIs">
            {[...history].reverse().map((r) => {
              const pct = recordPct(r);
              const planned = r.teams.reduce((a, t) => a + t.plannedBv, 0);
              const actual = r.teams.reduce((a, t) => a + t.actualBv, 0);
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                  <CalendarLeaf small date={localDayOf(r.closedAt)} />
                  <span className="min-w-0 flex-1 basis-40">
                    <span className="block break-words text-sm text-text">
                      {r.name || "A closed PI"}
                    </span>
                    <span className="text-xs text-sub">
                      Closed {dayLabel(localDayOf(r.closedAt), true)} · BV {actual} of {planned} ·{" "}
                      {r.teams.length} {r.teams.length === 1 ? "team" : "teams"}
                    </span>
                  </span>
                  <span className="font-mono text-sm text-text">
                    {pct === null ? NO_VALUE : `${pct}%`}
                  </span>
                  <IconButton
                    label={`Delete ${r.name || "the closed PI"} from the history`}
                    icon={<Trash2 className="h-4 w-4" />}
                    className="text-sub hover:text-danger"
                    onClick={() => removeRecord(r)}
                  />
                </li>
              );
            })}
          </ul>
          <p className="text-sm text-text">
            {average
              ? `Average over ${average.count} closed PIs: ${average.pct}%.`
              : `The average shows once ${HISTORY_AVERAGE_MIN} PIs are closed.`}
          </p>
        </>
      )}
    </>
  );
}

/* ── The section ────────────────────────────────────────────────────── */

const ACTUAL_OPTIONS = [
  { value: "", label: "Not scored" },
  ...Array.from({ length: ACTUAL_BV_MAX + 1 }, (_, i) => ({ value: String(i), label: String(i) })),
];

/**
 * "Predictability": each objective's actual business value (0–10), each
 * team's actual against its planned value as a percentage, the train's
 * total, all against the band; "Close this PI" keeps the scored teams'
 * numbers in the history (the board stays as it is), with Undo; the closed
 * PIs, and their average from three.
 */
export function PredictabilitySection({
  state,
  update,
  log,
  today,
}: {
  state: PiState;
  update: Update;
  log: Log;
  today: string;
}) {
  const [confirming, setConfirming] = useState(false);
  const objectives = state.objectives ?? [];
  const p = piPredictability(state);
  const scored = p.teams.filter((t) => t.pct !== null);
  const waiting = p.teams.filter((t) => t.pct === null && t.plannedBv > 0);

  const scoreObjective = (o: PiObjective, raw: string) => {
    const actual = raw === "" ? undefined : Number(raw);
    if (actual === o.actualBusinessValue) return;
    update((s) => ({
      ...s,
      objectives: (s.objectives ?? []).map((x) => {
        if (x.id !== o.id) return x;
        const next = { ...x };
        if (actual === undefined) delete next.actualBusinessValue;
        else next.actualBusinessValue = actual;
        return next;
      }),
    }));
    log(PI_PLANNING_ACTIONS.OBJECTIVE_SCORED, {
      objectiveId: o.id,
      planned: o.businessValue ?? null,
      actual: actual ?? null,
    });
  };

  const saveSettings = (v: SettingsValues) =>
    update((s) => {
      const next = { ...s };
      if (v.name) next.name = v.name;
      else delete next.name;
      if (v.band) next.band = v.band;
      else delete next.band;
      return next;
    });

  const closePi = () => {
    const record = recordFrom(state, {
      id: nanoid(8),
      // An unnamed PI is named by its last day ("Closed PI ending 23 Nov 2026").
      name: state.name?.trim() || `PI ending ${dayLabel(today, true)}`,
      closedAt: new Date().toISOString(),
    });
    if (!record) return;
    const pct = recordPct(record);
    // The closed PIs the cap drops to make room come back on Undo.
    let dropped: PiRecord[] = [];
    undoable({
      label: `Closed ${record.name}`,
      description: pct === null ? undefined : `${pct}% predictability kept in the history`,
      kind: "success",
      apply: () =>
        update((s) => {
          const next = appendCapped(s.history ?? [], record, HISTORY_MAX);
          dropped = next.dropped;
          return { ...s, history: next.list };
        }),
      revert: () =>
        update((s) => ({
          ...s,
          history: removeAppended(s.history ?? [], record.id, dropped, HISTORY_MAX),
        })),
    });
    log(PI_PLANNING_ACTIONS.PI_CLOSED, {
      recordId: record.id,
      predictability: pct,
      teams: record.teams.length,
    });
    cheer("pi-planning", "milestone");
  };

  // Closing keeps the board, so a second close of an unchanged PI would keep it twice.
  const repeat = repeatedClose(state);

  const closeText = () => {
    const parts: string[] = [];
    if (repeat) {
      parts.push(
        `${repeat.name || "This PI"} is already in the history with these numbers. Closing it again keeps a second copy, which counts twice in the average.`
      );
    }
    parts.push(
      `It keeps ${listAnd(scored.map((t) => `${t.name || "a team"} (${t.pct}%)`))}${
        p.total && p.total.teams > 1 ? `, ${p.total.pct}% for the train,` : ""
      } in the history below.`
    );
    if (waiting.length > 0) {
      parts.push(
        `${listAnd(waiting.map((t) => t.name || "A team"))} ${
          waiting.length === 1 ? "isn't" : "aren't"
        } scored yet, so ${waiting.length === 1 ? "it's" : "they're"} left out.`
      );
    }
    parts.push("The board stays as it is.");
    return parts.join(" ");
  };

  return (
    <div className="space-y-5">
      <SettingsForm state={state} onSave={saveSettings} />

      <div className="space-y-3 border-t border-border pt-4">
        <h3 className="text-sm font-semibold text-text">Actual value</h3>
        {objectives.length === 0 ? (
          <p className="text-sm text-sub">
            Add PI objectives above first. At the end of the PI the business owners score what each
            one delivered, from 0 to 10.
          </p>
        ) : (
          <>
            <p className="text-xs text-sub">
              At the end of the PI the business owners score what each objective delivered, from 0
              to 10. Uncommitted objectives add to the actual value but not the plan.
            </p>
            {state.teams
              .map((team) => ({ team, list: objectives.filter((o) => o.teamId === team.id) }))
              .filter(({ list }) => list.length > 0)
              .map(({ team, list }) => (
                <div key={team.id} className="space-y-1">
                  <h4 className="text-xs font-medium uppercase tracking-wider text-sub">
                    {team.name || "Unnamed team"}
                  </h4>
                  <ul className="divide-y divide-border">
                    {list.map((o) => (
                      <li key={o.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                        <span className="min-w-0 flex-1 basis-48">
                          <span className="block break-words text-sm text-text">{o.title}</span>
                          <span className="text-xs text-sub">
                            {o.committed ? "Committed" : "Uncommitted"} · BV{" "}
                            {o.businessValue ?? "not scored"}
                          </span>
                        </span>
                        <SelectField
                          label={`Actual value of ${o.title || "objective"}`}
                          hideLabel
                          className="w-36"
                          options={ACTUAL_OPTIONS}
                          value={
                            o.actualBusinessValue === undefined ? "" : String(o.actualBusinessValue)
                          }
                          onChange={(v) => scoreObjective(o, v)}
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
          </>
        )}
      </div>

      <div className="space-y-3 border-t border-border pt-4">
        <PredictabilityBars state={state} />
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            className="gap-1.5"
            disabled={scored.length === 0}
            onClick={() => setConfirming(true)}
          >
            <Flag className="h-4 w-4" aria-hidden="true" />
            Close this PI
          </Button>
          {scored.length === 0 && (
            <p className="text-xs text-sub">
              Score at least one team&apos;s objectives before closing the PI.
            </p>
          )}
        </div>
      </div>

      <div className="space-y-2 border-t border-border pt-4">
        <ClosedPis history={state.history ?? []} band={p.band} update={update} />
      </div>

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Close this PI?"
        description={confirming ? closeText() : undefined}
        confirmLabel={repeat ? "Close it again" : "Close this PI"}
        tone="default"
        onConfirm={closePi}
      />
    </div>
  );
}
