"use client";

/**
 * Kotter check: an initiative against the eight steps for leading a change,
 * each Not yet, Partly or Done, with a note. A line says how many are done
 * and the first gap. Loaded with the tab (next/dynamic), so the page
 * doesn't carry it until someone opens it.
 */

import { ToggleGroup } from "@/components/ui/toggle-group";
import { ADKAR_ACTIONS } from "@/lib/history/event-actions";
import type { AdkarInitiative, KotterStatus, KotterStep } from "@/lib/stores/workspace-types";
import { ADKAR_ADD_MAX, KOTTER_STATUSES } from "@/lib/stores/workspace-types";
import {
  KOTTER_CREDIT,
  KOTTER_INTRO,
  KOTTER_LABEL,
  KOTTER_STATUS_LABEL,
  KOTTER_STEPS,
  kotterStatusOf,
  kotterSummaryText,
  withKotterStep,
} from "@/lib/adkar/kotter";
import { KotterStairs } from "./kotter-stairs";
import type { Lens } from "./lens";
import { NoteInput } from "./note-input";

const STATUS_OPTIONS = KOTTER_STATUSES.map((s) => ({ value: s, label: KOTTER_STATUS_LABEL[s] }));

export function KotterCheck({ initiative: i, lens }: { initiative: AdkarInitiative; lens: Lens }) {
  const setStatus = (step: KotterStep, status: KotterStatus) => {
    if (kotterStatusOf(i.kotter, step) === status && i.kotter?.[step]) return;
    const ok = lens.change((x) => withKotterStep(x, step, { status, on: lens.today }));
    if (!ok) return;
    lens.record(ADKAR_ACTIONS.KOTTER_STEP_SET, { step, status });
    lens.announce(`${KOTTER_LABEL[step]}: ${KOTTER_STATUS_LABEL[status]}`);
  };
  const setNote = (step: KotterStep, note: string) => {
    lens.change((x) => withKotterStep(x, step, { note: note || null }));
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-sub">{KOTTER_INTRO}</p>
      <p className="text-sm font-medium text-text">{kotterSummaryText(i.kotter)}</p>
      <KotterStairs kotter={i.kotter} />
      <ol className="space-y-2">
        {KOTTER_STEPS.map((step, k) => {
          const label = KOTTER_LABEL[step];
          return (
            <li key={step} className="space-y-2 rounded-lg border border-border bg-card p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="min-w-0 flex-1 basis-48 text-sm text-text">
                  <span className="text-sub">{k + 1}. </span>
                  {label}
                </p>
                <ToggleGroup
                  label={`${label} (${i.name})`}
                  size="sm"
                  options={STATUS_OPTIONS}
                  value={kotterStatusOf(i.kotter, step)}
                  onValueChange={(s) => setStatus(step, s)}
                />
              </div>
              <NoteInput
                label={`Note on “${label}” for ${i.name}`}
                value={i.kotter?.[step]?.note ?? ""}
                max={ADKAR_ADD_MAX.note}
                placeholder="e.g. Shared at the all-hands"
                onCommit={(note) => setNote(step, note)}
              />
            </li>
          );
        })}
      </ol>
      <p className="text-xs text-sub">
        {KOTTER_CREDIT.text}{" "}
        <a
          href={KOTTER_CREDIT.href}
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2 hover:text-text"
        >
          About the 8 steps
        </a>
      </p>
    </div>
  );
}
