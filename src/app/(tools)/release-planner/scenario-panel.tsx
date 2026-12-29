"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EXPORT_SKIP } from "@/lib/utils/export-skip";
import { copyToClipboard } from "@/lib/utils/export";
import { isIsoDate, type WorkingCalendar } from "@/lib/sprints/calendar";
import type { ReleasePlan } from "./plan";
import type { ItemsPlan } from "./throughput";
import {
  comparison,
  decisionBrief,
  freezeScenario,
  snapshotLine,
  type Slot,
  type Scenario,
} from "./scenarios";

export function ScenarioPanel({
  plan,
  items,
  calendar,
  pointWindow,
  captured,
  saved = [],
  onSave,
  pending,
}: {
  plan: ReleasePlan;
  items: ItemsPlan | null;
  calendar: WorkingCalendar;
  pointWindow: number | "all" | "change";
  captured: string;
  saved?: Scenario[];
  onSave: (next: Scenario[]) => void;
  pending: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [assumption, setAssumption] = useState("");
  const [decision, setDecision] = useState("");
  const [draft, setDraft] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [confirm, setConfirm] = useState<{ slot: Slot; remove: boolean; prior: Scenario } | null>(
    null
  );
  const a = saved.find((s) => s.slot === "A");
  const b = saved.find((s) => s.slot === "B");
  const canSave = !pending && (items ? !!items.forecast.when : plan.rows.length > 0);
  if (!canSave && !saved.length && !open) return null;
  const change = (slot: Slot, remove: boolean) => {
    const prior = saved.find((s) => s.slot === slot);
    if (prior && (confirm?.prior !== prior || confirm.remove !== remove)) {
      setConfirm({ slot, remove, prior });
      setStatus(
        `${remove ? "Remove" : "Replace"} scenario ${slot}? Its saved inputs will be lost.`
      );
      return;
    }
    setConfirm(null);
    const next = saved.filter((s) => s.slot !== slot);
    if (!remove) {
      if (!canSave || (decision && !isIsoDate(decision))) {
        setStatus("Finish the forecast and check the decision date.");
        return;
      }
      const frozen = freezeScenario({
        name: name.trim(),
        assumption: assumption.trim(),
        decision: decision || null,
        captured,
        slot,
        items,
        plan,
        calendar,
        pointWindow,
      });
      if (!frozen) {
        setStatus(
          "Check the dates, scope and history. A snapshot holds up to 10,000 observations."
        );
        return;
      }
      next.push(frozen);
      setName("");
      setAssumption("");
      setDecision("");
    }
    onSave(next);
    setStatus(`Scenario ${slot} ${remove ? "removed" : "saved on this device"}.`);
    setDraft(null);
  };
  return (
    <section
      className="rounded-xl border border-border bg-surface p-4 text-sm text-text print:hidden"
      {...EXPORT_SKIP}
    >
      <Button type="button" variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
        Compare release scenarios ({saved.length}/2)
      </Button>
      {open && (
        <div className="mt-4 space-y-4">
          <p>
            Save a forecast, then change the date, the slice or the scope above and save again. Each
            snapshot stays fixed until you replace it.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1">
              Private scenario name
              <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={70} />
            </label>
            <label className="space-y-1">
              Decision date (optional)
              <Input type="date" value={decision} onChange={(e) => setDecision(e.target.value)} />
            </label>
          </div>
          <label className="block space-y-1">
            Private assumption (optional)
            <Textarea
              value={assumption}
              maxLength={360}
              onChange={(e) => setAssumption(e.target.value)}
            />
          </label>
          <p className="text-xs text-sub">
            Names and assumptions stay in this browser and full backups. They are excluded from the
            decision draft and the forecast export.
          </p>
          {!canSave && <p>Finish entering a scope and its history before saving.</p>}
          {a && b && (
            <p className="rounded-lg border border-border bg-surface-deep p-3 font-medium">
              {comparison(a, b)}
            </p>
          )}
          <div className="grid gap-4 lg:grid-cols-2">
            {(["A", "B"] as const).map((slot) => {
              const s = slot === "A" ? a : b;
              return (
                <article
                  key={slot}
                  className="min-w-0 space-y-2 break-words rounded-lg border border-border p-3"
                >
                  <h3 className="font-semibold">
                    {slot} · {s?.name || s?.captured || "Available"}
                  </h3>
                  {s && (
                    <>
                      <p>{snapshotLine(s)}</p>
                      <details>
                        <summary className="cursor-pointer">Saved inputs for {slot}</summary>
                        <p className="my-2">
                          Captured {s.captured}. {s.assumption}
                        </p>
                        <p className="max-h-36 overflow-auto font-data">
                          {s.values.join(", ")}
                          {s.weights ? `. Weights ${s.weights.join(", ")}` : ""}
                        </p>
                        <p className="max-h-36 overflow-auto">
                          Working days{" "}
                          {s.calendar.workingDays
                            .map((d) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d])
                            .join(", ")}
                          . Holidays {s.calendar.holidays.join(", ") || "none"}.
                        </p>
                      </details>
                    </>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" disabled={!canSave} onClick={() => change(slot, false)}>
                      {s ? "Replace" : "Save"} scenario {slot}
                    </Button>
                    {s && (
                      <Button
                        type="button"
                        variant="danger-ghost"
                        onClick={() => change(slot, true)}
                      >
                        Remove {slot}
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          <p role="status">{status}</p>
          {confirm && (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="destructive"
                disabled={confirm.prior !== saved.find((s) => s.slot === confirm.slot)}
                onClick={() => change(confirm.slot, confirm.remove)}
              >
                Confirm {confirm.remove ? "removal" : "replacement"} of {confirm.slot}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setConfirm(null);
                  setStatus("");
                }}
              >
                Cancel
              </Button>
            </div>
          )}
          {a && b && (
            <div className="space-y-3">
              {draft === null ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDraft(decisionBrief(a, b))}
                >
                  Preview decision note
                </Button>
              ) : (
                <>
                  <label className="block">
                    Edit the decision note before copying
                    <Textarea
                      className="mt-2 min-h-64"
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                    />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      disabled={!draft.trim()}
                      onClick={async () =>
                        setStatus(
                          (await copyToClipboard(draft))
                            ? "Decision note copied."
                            : "Select the text and copy it manually."
                        )
                      }
                    >
                      Copy decision note
                    </Button>
                    <Button type="button" variant="outline" onClick={() => setDraft(null)}>
                      Discard draft
                    </Button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
