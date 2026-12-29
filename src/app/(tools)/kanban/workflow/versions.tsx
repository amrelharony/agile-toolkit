"use client";

import { useMemo, useState } from "react";
import { InkCircle } from "@/components/ink/ink-circle";
import { Button } from "@/components/ui/button";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { NotEnoughData } from "@/components/shared/not-enough-data";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { useToday } from "@/hooks/use-today";
import type { KanbanColumnId, WorkflowVersion } from "@/lib/stores/workspace-types";
import {
  BOARD_NAME,
  COMPARE_WEEKS,
  WORKFLOW_TEXT_MAX,
  WORKFLOW_VERSIONS_MAX,
  compareBoard,
  compareVersion,
  versionChanges,
  withSavedVersion,
  type CompareSide,
  type CompareWeeks,
  type WorkflowBoard,
} from "@/lib/kanban/workflow";
import type { FlowItem } from "@/lib/flow/types";
import { BLOCK_TRACKING_SINCE } from "@/lib/flow/block-stamps";
import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import { KANBAN_ACTIONS } from "@/lib/history/event-actions";
import { cheer } from "@/lib/celebrate/cheer";
import type { Validation } from "@/lib/utils/form";
import { blockedShareIn, type BlockRows, type CompareBlocked } from "./blocked-share";
import { TextField } from "./fields";
import type { WorkflowController } from "./use-workflow";
import { BeforeAfter } from "./workflow-art";

interface VersionDraft {
  note: string;
  expect: string;
}

const EMPTY: VersionDraft = { note: "", expect: "" };
const TOO_LONG = `Keep it under ${WORKFLOW_TEXT_MAX + 1} characters.`;

export function validateVersion(
  d: VersionDraft
): Validation<{ note?: string; expect?: string }, "note" | "expect"> {
  const note = d.note.trim();
  const expect = d.expect.trim();
  const errors: Partial<Record<"note" | "expect", string>> = {};
  if (note.length > WORKFLOW_TEXT_MAX) errors.note = TOO_LONG;
  if (expect.length > WORKFLOW_TEXT_MAX) errors.expect = TOO_LONG;
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, values: { ...(note ? { note } : {}), ...(expect ? { expect } : {}) } };
}

const DATE_STYLE = { day: "numeric", month: "short", year: "numeric" } as const;

/** "12 Nov 2026" */
const dayText = (iso: string) => new Date(iso).toLocaleDateString("en-GB", DATE_STYLE);

/** A local "YYYY-MM-DD" as "22 Nov 2026": read as that local day, not as UTC midnight. */
const localDayText = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", DATE_STYLE);
};

const WEEK_OPTIONS = COMPARE_WEEKS.map((w) => ({
  value: String(w),
  label: `${w} weeks`,
}));

/**
 * Versions: save the workflow as a numbered version (with what changed and
 * what the team expects), then compare a board's flow before and after any
 * version was saved: the board the version described, else the one the
 * definition describes, else the one in view.
 */
export function Versions({
  controller,
  wipLimits,
  itemsFor,
  rows,
  view,
  log,
}: {
  controller: WorkflowController;
  wipLimits: Record<KanbanColumnId, number>;
  /** A board's items. */
  itemsFor: (board: WorkflowBoard) => FlowItem[];
  /** The stories and cards behind the items, as stored, with their blocked spells. */
  rows: BlockRows;
  /** The board on screen. */
  view: WorkflowBoard;
  log: (action: string, payload: Record<string, unknown>) => void;
}) {
  const announce = useAnnounce();
  const def = controller.def;
  const versions = def?.versions ?? [];
  const [comparing, setComparing] = useState<number | null>(null);

  const form = useItemForm<VersionDraft, { note?: string; expect?: string }, "note" | "expect">({
    initial: EMPTY,
    validate: validateVersion,
    onSave: (values) => {
      const cur = controller.current();
      if (!cur) return;
      const number = (cur.versions ?? []).reduce((m, v) => Math.max(m, v.version), 0) + 1;
      const saved = controller.save(
        (c) => (c ? withSavedVersion(c, values, wipLimits).def : null),
        `Saved version ${number}`
      );
      if (!saved) return;
      if (!controller.example) {
        log(KANBAN_ACTIONS.WORKFLOW_VERSION_SAVED, { version: number });
        cheer("kanban", "milestone");
      }
      announce(`Saved version ${number} of the workflow.`);
    },
  });

  return (
    <div className="space-y-4">
      {def ? (
        <ItemForm form={form} submitLabel="Save as version">
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              label="What changed"
              placeholder="e.g. Review WIP down to 2"
              value={form.draft.note}
              max={WORKFLOW_TEXT_MAX}
              error={form.errors.note}
              onChange={(v) => form.update({ note: v })}
            />
            <TextField
              label="What we expect to change"
              placeholder="e.g. Shorter cycle time"
              value={form.draft.expect}
              max={WORKFLOW_TEXT_MAX}
              error={form.errors.expect}
              onChange={(v) => form.update({ expect: v })}
            />
          </div>
          <p className="text-xs text-sub">
            A version keeps the workflow and the board&apos;s WIP limits as they are now (the latest{" "}
            {WORKFLOW_VERSIONS_MAX} are kept).
          </p>
        </ItemForm>
      ) : (
        <p className="text-sm text-sub">
          Save the Definition of Workflow first, then save versions of it as it changes.
        </p>
      )}

      {versions.length > 0 && (
        <ol className="space-y-3 @container" aria-label="Saved versions">
          {[...versions].reverse().map((v) => {
            const i = versions.indexOf(v);
            const changes = versionChanges(versions[i - 1]?.snapshot, v.snapshot);
            return (
              <li key={v.version} className="group relative @md:pl-11">
                {/* The versions hang on one line, the newest on top in the tool's paint.
                    A phone has no room beside them. */}
                <span
                  className="absolute bottom-[-1.25rem] left-4 top-9 hidden w-0 border-l-2 border-sub @md:block group-last:!hidden"
                  aria-hidden="true"
                />
                <InkCircle
                  decorative
                  seed={v.version}
                  paint={i === versions.length - 1 ? "tool" : undefined}
                  className="absolute left-0 top-1.5 hidden h-[2.125rem] w-[2.125rem] font-data @md:inline-flex"
                >
                  {v.version}
                </InkCircle>
                <div className="rounded-lg border border-border p-3">
                  <VersionRow
                    version={v}
                    changes={changes}
                    open={comparing === v.version}
                    onToggle={() => setComparing((c) => (c === v.version ? null : v.version))}
                  />
                  {comparing === v.version && (
                    <Compare
                      controller={controller}
                      version={v.version}
                      itemsFor={itemsFor}
                      rows={rows}
                      view={view}
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

function VersionRow({
  version: v,
  changes,
  open,
  onToggle,
}: {
  version: WorkflowVersion;
  changes: string[];
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="space-y-1.5">
      <p className="flex flex-wrap items-center gap-x-2 text-sm">
        <span className="font-medium text-text">Version {v.version}</span>
        <span className="text-sub">saved {dayText(v.savedAt)}</span>
      </p>
      {v.note && <p className="break-words text-sm text-text">{v.note}</p>}
      {v.expect && (
        <p className="break-words text-sm text-sub">
          <span className="font-medium text-text">Expected:</span> {v.expect}
        </p>
      )}
      {changes.length > 0 && (
        <p className="break-words text-xs text-sub">Changed: {changes.join(" · ")}</p>
      )}
      <Button type="button" size="sm" variant="outline" aria-expanded={open} onClick={onToggle}>
        Compare before and after
        <span className="sr-only"> version {v.version}</span>
      </Button>
    </div>
  );
}

const days = (n: number | null) => (n === null ? "—" : `${n} ${n === 1 ? "day" : "days"}`);
const num = (n: number | null) => (n === null ? "—" : String(n));
const pctText = (b: CompareBlocked) => (b.pct === null ? "—" : `${b.pct}%`);

function Compare({
  controller,
  version,
  itemsFor,
  rows: blockRows,
  view,
}: {
  controller: WorkflowController;
  version: number;
  itemsFor: (board: WorkflowBoard) => FlowItem[];
  rows: BlockRows;
  view: WorkflowBoard;
}) {
  const [weeks, setWeeks] = useState<CompareWeeks>(4);
  // One board for the items and the WIP count, or WIP reads 0.
  const board = compareBoard(controller.def, version) ?? view;
  const items = useMemo(() => itemsFor(board), [itemsFor, board]);
  const today = useToday();
  const result = useMemo(
    () => compareVersion(controller.def, items, { version, weeks, today, board }),
    [controller.def, items, version, weeks, today, board]
  );
  // Each side's finished items, read from their rows' blocked spells as Flow Insights reads them.
  const blocked = useMemo(() => {
    if (!result) return null;
    const now = Date.now();
    return {
      before: blockedShareIn(items, blockRows, result.before, now),
      after: blockedShareIn(items, blockRows, result.after, now),
    };
  }, [result, items, blockRows]);
  if (!result || !blocked) return null;
  const sides = (cell: (s: CompareSide) => string): [string, string] => [
    cell(result.before),
    cell(result.after),
  ];
  const { before: was, after: is } = result;
  const rows: [string, [string, string], [number | null, number | null]][] = [
    ["Median cycle time", sides((s) => days(s.median)), [was.median, is.median]],
    ["85% within", sides((s) => days(s.p85)), [was.p85, is.p85]],
    [
      "Finished per week",
      sides((s) => num(s.throughputPerWeek)),
      [was.throughputPerWeek, is.throughputPerWeek],
    ],
    ["Average WIP", sides((s) => num(s.avgWip)), [was.avgWip, is.avgWip]],
    [
      "Blocked share of cycle time",
      [pctText(blocked.before), pctText(blocked.after)],
      [blocked.before.pct, blocked.after.pct],
    ],
  ];
  const blockedHeld = blocked.before.pct === null || blocked.after.pct === null;
  return (
    <div className="mt-3 space-y-3">
      <ToggleGroup
        label="Weeks either side"
        size="sm"
        value={String(weeks)}
        onValueChange={(v) => setWeeks(Number(v) as CompareWeeks)}
        options={WEEK_OPTIONS}
      />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[15rem] text-sm">
          <caption className="sr-only">
            Flow {weeks} weeks before and after version {version} was saved
          </caption>
          <thead>
            <tr className="text-left text-xs text-sub">
              <th scope="col" className="py-1 pr-2 font-medium">
                Measure
              </th>
              <th scope="col" className="py-1 pr-2 font-medium">
                Before
              </th>
              <th scope="col" className="py-1 font-medium">
                After
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, [before, after], [from, to]]) => (
              <tr key={label} className="border-t border-border">
                <th scope="row" className="py-1.5 pr-3 text-left @md:w-1/2 font-normal text-sub">
                  {label}
                  <BeforeAfter before={from} after={to} />
                </th>
                <td className="whitespace-nowrap py-1.5 pr-3 font-data text-text">{before}</td>
                <td className="whitespace-nowrap py-1.5 font-data text-text">{after}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-sub">From the {BOARD_NAME[board]}.</p>
      {blockedHeld && (
        <p className="text-xs text-sub">
          Blocked share counts items started from {localDayText(BLOCK_TRACKING_SINCE)}, and shows
          once {MIN_SAMPLE.distribution} of them have finished on a side.
        </p>
      )}
      {result.cutShort && (
        <p className="text-xs text-sub">
          The after window has {result.after.days} of {weeks * 7} days so far: it ends today.
        </p>
      )}
      {!result.before.enough && (
        <NotEnoughData
          have={result.before.finished}
          need="distribution"
          unit={["finished item", "finished items"]}
          action="Need"
          what="cycle time before the change"
        />
      )}
      {!result.after.enough && (
        <NotEnoughData
          have={result.after.finished}
          need="distribution"
          unit={["item", "items"]}
          action="Finish"
          what="cycle time after the change"
        />
      )}
    </div>
  );
}
