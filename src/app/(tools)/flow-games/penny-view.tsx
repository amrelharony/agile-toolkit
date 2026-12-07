"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Coins, Play, Settings2, Sparkles, X } from "lucide-react";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { fmt } from "@/lib/charts/chart-text";
import { useVisibilityTick } from "@/lib/hooks/use-visibility-tick";
import { runChartData, runTakeaway } from "@/lib/flow-games/model";
import {
  pennyResults,
  pennySchedule,
  pennySettingsDraft,
  secondsText,
  validatePennySettings,
  type PennySettings,
  type PennySettingsDraft,
} from "@/lib/flow-games/penny";
import { FLOW_GAMES_LIMITS, type PennyReal, type RunOf } from "@/lib/flow-games/state";
import { formatClock } from "@/lib/timer/dock-timer";
import { RunChartView } from "./run-chart";

export interface PennyActions {
  /** Save the settings; the reason when they can't be. */
  saveSettings: (settings: PennySettings) => string | null;
  /** Show the simulation (it counts as a round); false when it couldn't be saved. */
  simulate: () => boolean;
  /** A real round's stopwatch started for this batch size. */
  startReal: (batch: number) => void;
  /**
   * Save a real round's times: from the stopwatch (replacing a batch size
   * timed before, with Undo) or each station's time typed afterwards.
   * The reason when they can't be saved.
   */
  recordReal: (real: PennyReal, how: "stopwatch" | "stations") => string | null;
}

/** Save settings while the stopwatch runs: its batch size could go from under it. */
export const STOPWATCH_RUNNING =
  "The stopwatch is running. Press All done or Cancel timing, then save the settings.";

/**
 * The penny game: its settings, the page's simulation (a timeline per
 * station, the figures, a chart and what changed), and a stopwatch for
 * playing each batch size with real coins, "Yours" beside "Simulated".
 */
export function PennyView({
  run,
  readOnly,
  actions,
}: {
  run: RunOf<"penny">;
  readOnly: boolean;
  actions: PennyActions;
}) {
  const play = run.play;
  const results = useMemo(() => pennyResults(play), [play]);
  const chart = runChartData(run);
  const settingsKey = `${play.coins}|${play.batches.join(",")}|${play.flipSeconds.join(",")}`;
  // Said here, not in the form: a save changes the settings, which starts the form afresh.
  const [settingsSaved, setSettingsSaved] = useState(false);
  // Whether the real-coin stopwatch is running (RealCoins says).
  const [timing, setTiming] = useState(false);
  const saveSettings = (settings: PennySettings) => {
    const why = timing ? STOPWATCH_RUNNING : actions.saveSettings(settings);
    setSettingsSaved(why === null);
    return why;
  };
  const resultsRef = useRef<HTMLDivElement>(null);
  // Simulate goes once pressed: focus the timeline's batch size, where the results begin.
  const simulate = () => {
    if (!actions.simulate()) return;
    requestAnimationFrame(() =>
      resultsRef.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.focus()
    );
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-sub">
        Each station flips every coin of a batch, then passes the batch on. The customer has the
        coins once the last station has flipped them. Play with a big batch first, then smaller
        ones.
      </p>
      {readOnly ? (
        <p className="text-sm text-text">
          {play.coins} coins; seconds a flip:{" "}
          {run.players.map((p, i) => `${p} ${fmt(play.flipSeconds[i] ?? 0)}`).join(", ")}.
        </p>
      ) : (
        <>
          <SettingsForm key={settingsKey} run={run} onSave={saveSettings} />
          {settingsSaved && (
            <p role="status" className="text-sm text-sub">
              Settings saved.
            </p>
          )}
        </>
      )}

      <SectionCard title="Simulate" icon={Sparkles} contentClassName="space-y-4">
        {!play.simulated && !readOnly && (
          <div className="flex flex-wrap items-center gap-3">
            <p className="min-w-0 flex-1 basis-56 text-sm text-sub">
              The page works out when the first coins come out and when all are done, for each batch
              size.
            </p>
            <Button type="button" onClick={simulate}>
              <Sparkles aria-hidden="true" />
              Simulate
            </Button>
          </div>
        )}
        {(play.simulated || play.real.length > 0) && (
          <div ref={resultsRef} className="space-y-4">
            <Timeline run={run} />
            <ResultsTable run={run} />
            {chart && <RunChartView chart={chart} summary={runTakeaway(run)} />}
          </div>
        )}
        {readOnly && !play.simulated && play.real.length === 0 && (
          <p className="text-sm text-sub">Nothing was simulated or played in this game.</p>
        )}
      </SectionCard>

      {!readOnly && (
        <RealCoins
          run={run}
          results={results}
          onStart={actions.startReal}
          onRecord={actions.recordReal}
          onTimingChange={setTiming}
        />
      )}
    </div>
  );
}

/* ── Settings ────────────────────────────────────────────────────────── */

function SettingsForm({
  run,
  onSave,
}: {
  run: RunOf<"penny">;
  onSave: (s: PennySettings) => string | null;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const form = useItemForm<PennySettingsDraft, PennySettings, "coins" | "batches" | "flipSeconds">({
    initial: () => pennySettingsDraft(run.play),
    validate: validatePennySettings,
    resetOnSave: false,
    onSave: (values) => setProblem(onSave(values)),
  });
  const d = form.draft;
  return (
    <SectionCard title="Settings" icon={Settings2}>
      <ItemForm form={form} submitLabel="Save settings">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field
            label="Coins"
            hint={`4 to ${FLOW_GAMES_LIMITS.coins}.`}
            error={form.errors.coins}
            className="min-w-0"
          >
            {(props) => (
              <Input
                {...props}
                type="number"
                inputMode="numeric"
                min={4}
                max={FLOW_GAMES_LIMITS.coins}
                value={d.coins}
                onChange={(e) => form.update({ coins: e.target.value })}
              />
            )}
          </Field>
          <Field
            label="Batch sizes"
            hint="Up to 6, separated by commas."
            error={form.errors.batches}
            className="min-w-0"
          >
            {(props) => (
              <Input
                {...props}
                autoComplete="off"
                placeholder="e.g. 20, 5, 1"
                value={d.batches}
                onChange={(e) => form.update({ batches: e.target.value })}
              />
            )}
          </Field>
        </div>
        {run.play.real.length > 0 && (
          <p className="text-xs text-sub">
            Changing the coins clears the rounds timed with real coins, and taking a batch size off
            clears its round. Undo brings them back.
          </p>
        )}
        <fieldset className="min-w-0 space-y-2">
          <legend className="text-sm font-medium text-text">
            Seconds a flip, for each station
          </legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {run.players.map((name, i) => (
              <Field key={`${i}-${name}`} label={name} className="min-w-0">
                {(props) => (
                  <Input
                    {...props}
                    type="number"
                    inputMode="decimal"
                    min={0.5}
                    max={10}
                    step={0.5}
                    aria-label={`${name}: seconds a flip`}
                    value={d.flipSeconds[i] ?? ""}
                    onChange={(e) => {
                      const next = [...d.flipSeconds];
                      next[i] = e.target.value;
                      form.update({ flipSeconds: next });
                    }}
                  />
                )}
              </Field>
            ))}
          </div>
          {form.errors.flipSeconds && (
            <p className="text-xs text-danger">{form.errors.flipSeconds}</p>
          )}
          <p className="text-xs text-sub">
            Try one slow station (4 seconds) to see where the coins wait.
          </p>
        </fieldset>
        {problem && <p className="text-sm text-danger">{problem}</p>}
      </ItemForm>
    </SectionCard>
  );
}

/* ── Simulation ──────────────────────────────────────────────────────── */

/**
 * One row per station: when it flipped each batch, for the chosen batch
 * size. The station names are page text (text-xs, never smaller), not SVG
 * text that shrinks with a phone's width; each row's bars are an SVG of
 * their own, stretched across the same width, so the rows share one scale.
 */
function Timeline({ run }: { run: RunOf<"penny"> }) {
  const play = run.play;
  const [batch, setBatch] = useState<number>(play.batches[play.batches.length - 1] ?? play.coins);
  const shown = play.batches.includes(batch) ? batch : play.batches[0];
  const s = pennySchedule({ flipSeconds: play.flipSeconds, coins: play.coins, batch: shown });
  const end = Math.max(1, s.allDoneSeconds);
  const W = 240;
  const H = 14;
  const x = (t: number) => (t / end) * W;
  return (
    <div className="min-w-0 space-y-2">
      <ToggleGroup<number>
        label="Timeline for"
        value={shown}
        onValueChange={setBatch}
        size="sm"
        options={play.batches.map((b) => ({ value: b, label: `Batches of ${b}` }))}
      />
      <div
        role="img"
        aria-label={`Timeline for batches of ${shown}: the first coins out after ${secondsText(s.firstOutSeconds)}, all done after ${secondsText(s.allDoneSeconds)}.`}
        className="min-w-0 max-w-xl space-y-1"
      >
        {run.players.map((name, w) => (
          <div key={`${w}-${name}`} className="flex min-w-0 items-center gap-2">
            <span data-station-name="" className="w-20 shrink-0 truncate text-xs text-sub">
              {name}
            </span>
            <svg
              viewBox={`0 0 ${W} ${H}`}
              preserveAspectRatio="none"
              className="h-4 min-w-0 flex-1"
              aria-hidden="true"
            >
              {s.spans[w]?.map(([from, to], b) => (
                <rect
                  key={b}
                  x={x(from)}
                  y={0}
                  width={Math.max(0.5, x(to) - x(from) - 0.5)}
                  height={H}
                  rx={2}
                  className={b % 2 === 0 ? "fill-accent" : "fill-accent opacity-60"}
                />
              ))}
            </svg>
          </div>
        ))}
      </div>
      <p className="text-xs text-sub">
        Each bar is one batch at one station. Gaps are the time a station waits for the batch before
        it.
      </p>
    </div>
  );
}

/**
 * The figures for each batch size: simulated, and yours where you played
 * it. What changed is said once, as the chart's summary below it.
 */
function ResultsTable({ run }: { run: RunOf<"penny"> }) {
  const results = pennyResults(run.play);
  const real = results.some((r) => r.real);
  return (
    <div className="min-w-0 space-y-2">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="pb-2 text-left text-xs text-sub">Seconds, by batch size</caption>
          <thead>
            <tr className="text-xs text-sub">
              <th scope="col" className="px-2 py-1 text-left font-medium">
                Batch size
              </th>
              <th scope="col" className="px-2 py-1 text-right font-medium">
                First coins out
              </th>
              <th scope="col" className="px-2 py-1 text-right font-medium">
                All done
              </th>
              <th scope="col" className="px-2 py-1 text-right font-medium">
                Waiting, all stations
              </th>
              {real && (
                <>
                  <th scope="col" className="px-2 py-1 text-right font-medium">
                    Yours: first out
                  </th>
                  <th scope="col" className="px-2 py-1 text-right font-medium">
                    Yours: all done
                  </th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {results.map((r) => (
              <tr key={r.batch} className="border-t border-border">
                <th scope="row" className="px-2 py-1 text-left font-normal text-text">
                  {r.batch}
                </th>
                <td className="px-2 py-1 text-right font-data">{fmt(r.firstOutSeconds)}</td>
                <td className="px-2 py-1 text-right font-data">{fmt(r.allDoneSeconds)}</td>
                <td className="px-2 py-1 text-right font-data">
                  {fmt(r.idleSeconds.reduce((t, i) => t + i, 0))}
                </td>
                {real && (
                  <>
                    <td className="px-2 py-1 text-right font-data">
                      {r.real?.firstOutSeconds === undefined ? "–" : fmt(r.real.firstOutSeconds)}
                    </td>
                    <td className="px-2 py-1 text-right font-data">
                      {r.real?.allDoneSeconds === undefined ? "–" : fmt(r.real.allDoneSeconds)}
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ── Real coins ──────────────────────────────────────────────────────── */

interface Watch {
  batch: number;
  startedAt: number;
  firstOut?: number;
}

/**
 * A stopwatch for one batch size at a time: Start, then First coins out,
 * then All done, which saves the round (a batch size timed before is
 * replaced, with Undo), or Cancel timing, which saves nothing. Each
 * station's own time can be typed afterwards.
 */
function RealCoins({
  run,
  results,
  onStart,
  onRecord,
  onTimingChange,
}: {
  run: RunOf<"penny">;
  results: ReturnType<typeof pennyResults>;
  onStart: (batch: number) => void;
  onRecord: PennyActions["recordReal"];
  /** Whether the stopwatch is running (Save settings waits while it is). */
  onTimingChange: (timing: boolean) => void;
}) {
  const play = run.play;
  const [batch, setBatch] = useState<number>(play.batches[0]);
  const shown = play.batches.includes(batch) ? batch : play.batches[0];
  const [watch, setWatch] = useState<Watch | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [problem, setProblem] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  useVisibilityTick(watch !== null, 250, () => setNow(Date.now()));
  const firstRef = useRef<HTMLButtonElement>(null);
  const startRef = useRef<HTMLButtonElement>(null);
  const elapsed = (t: number) => Math.round((t - (watch?.startedAt ?? t)) / 100) / 10;
  const existing = results.find((r) => r.batch === shown)?.real;
  useEffect(() => onTimingChange(watch !== null), [watch, onTimingChange]);
  // Start is off while the watch runs: focus it once it's back on.
  const focusStart = () => requestAnimationFrame(() => startRef.current?.focus());

  const start = () => {
    const t = Date.now();
    setWatch({ batch: shown, startedAt: t });
    setNow(t);
    setProblem(null);
    setStatus(null);
    onStart(shown);
    // Focus the next press, so the person can keep their eyes on the coins.
    requestAnimationFrame(() => firstRef.current?.focus());
  };
  const firstOut = () => {
    if (!watch || watch.firstOut !== undefined) return;
    setWatch({ ...watch, firstOut: elapsed(Date.now()) });
  };
  const allDone = () => {
    if (!watch) return;
    const all = elapsed(Date.now());
    const real: PennyReal = {
      batch: watch.batch,
      ...(watch.firstOut !== undefined ? { firstOutSeconds: Math.min(watch.firstOut, all) } : {}),
      allDoneSeconds: all,
    };
    const why = onRecord(real, "stopwatch");
    setProblem(why);
    if (!why) {
      setWatch(null);
      setStatus(`Batches of ${real.batch}: all done after ${secondsText(all)}.`);
      focusStart();
    }
  };
  const cancel = () => {
    setWatch(null);
    setProblem(null);
    setStatus("Timing cancelled. Nothing was saved.");
    focusStart();
  };

  return (
    <SectionCard title="Play with real coins" icon={Coins} contentClassName="space-y-3">
      <p className="text-sm text-sub">
        Choose a batch size, press Start as the first station begins, First coins out when the first
        batch leaves the last station, and All done at the end.
      </p>
      <ToggleGroup<number>
        label="Batch size"
        value={shown}
        onValueChange={(b) => {
          if (!watch) setBatch(b);
        }}
        size="sm"
        options={play.batches.map((b) => ({
          value: b,
          label: `Batches of ${b}`,
          disabled: watch !== null && b !== shown,
        }))}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button ref={startRef} type="button" onClick={start} disabled={watch !== null}>
          <Play aria-hidden="true" />
          Start
        </Button>
        <Button
          ref={firstRef}
          type="button"
          variant="outline"
          onClick={firstOut}
          disabled={!watch || watch.firstOut !== undefined}
        >
          First coins out
        </Button>
        <Button type="button" variant="outline" onClick={allDone} disabled={!watch}>
          All done
        </Button>
        {watch && (
          <Button type="button" variant="ghost" onClick={cancel}>
            <X aria-hidden="true" />
            Cancel timing
          </Button>
        )}
        {watch && (
          <span className="font-data text-2xl text-text" aria-hidden="true">
            {formatClock(elapsed(now))}
          </span>
        )}
      </div>
      {watch?.firstOut !== undefined && (
        <p className="text-sm text-text">First coins out after {secondsText(watch.firstOut)}.</p>
      )}
      {problem && <p className="text-sm text-danger">{problem}</p>}
      {status && (
        <p role="status" className="text-sm text-sub">
          {status}
        </p>
      )}
      {existing && !watch && (
        <StationTimes
          key={`${shown}-${existing.stationSeconds?.join(",") ?? ""}`}
          run={run}
          real={existing}
          onRecord={onRecord}
        />
      )}
    </SectionCard>
  );
}

/** Each station's own time for a batch size played, typed afterwards. */
function StationTimes({
  run,
  real,
  onRecord,
}: {
  run: RunOf<"penny">;
  real: PennyReal;
  onRecord: PennyActions["recordReal"];
}) {
  const [times, setTimes] = useState<string[]>(() =>
    run.players.map((_, i) =>
      real.stationSeconds?.[i] === undefined ? "" : String(real.stationSeconds[i])
    )
  );
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  /** Every station's time, or the reason the times can't be saved. */
  const validateStationTimes = (): number[] | string => {
    if (times.some((t) => t.trim() === "")) return "Give a time for every station.";
    const nums = times.map((t) => Number(t));
    if (nums.some((n) => !Number.isFinite(n) || n < 0 || n > FLOW_GAMES_LIMITS.seconds))
      return `Each time is from 0 to ${FLOW_GAMES_LIMITS.seconds} seconds.`;
    return nums;
  };
  const save = () => {
    const v = validateStationTimes();
    if (typeof v === "string") {
      setProblem(v);
      return;
    }
    const why = onRecord({ ...real, stationSeconds: v }, "stations");
    setProblem(why);
    setSaved(why === null);
  };
  return (
    <details className="rounded-md border border-border p-3">
      <summary className="min-h-11 cursor-pointer py-2 text-sm text-text">
        Each station&apos;s time for batches of {real.batch} (optional)
      </summary>
      <div className="mt-2 space-y-3">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {run.players.map((name, i) => (
            <Field key={`${i}-${name}`} label={name} className="min-w-0">
              {(props) => (
                <Input
                  {...props}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={FLOW_GAMES_LIMITS.seconds}
                  aria-label={`${name}: seconds, batches of ${real.batch}`}
                  value={times[i] ?? ""}
                  onChange={(e) => {
                    setSaved(false);
                    setTimes((t) => t.map((x, k) => (k === i ? e.target.value : x)));
                  }}
                />
              )}
            </Field>
          ))}
        </div>
        <Button type="button" variant="outline" size="sm" onClick={save}>
          Save station times
        </Button>
        {problem && <p className="text-sm text-danger">{problem}</p>}
        {saved && (
          <p role="status" className="text-sm text-sub">
            Station times saved.
          </p>
        )}
      </div>
    </details>
  );
}
