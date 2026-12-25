"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { SpaceScore } from "@/lib/stores/workspace-types";

type DimensionKey = "satisfaction" | "performance" | "activity" | "communication" | "efficiency";

/** A pulse waiting on the user: the one Add pulse built, and the ones it would replace. */
export interface PendingReplace {
  score: SpaceScore;
  logged: SpaceScore[];
}

/**
 * Asks before a new pulse replaces the one already logged for its quarter
 * (audit E10/T054: the replacement used to commit at once, with a toast
 * after the fact). Shows the logged and the new values side by side; Cancel
 * keeps the logged pulse and the draft. A quarter holding more than one
 * pulse (from the old add_score, or a write through the generic
 * workspace.space_pulse CRUD) shows each, and all of them are replaced.
 */
export function ReplacePulseDialog({
  pending,
  dimensions,
  onCancel,
  onConfirm,
}: {
  pending: PendingReplace | null;
  dimensions: readonly { key: DimensionKey; label: string }[];
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const quarter = pending?.score.quarter ?? "";
  const logged = pending?.logged ?? [];
  const heading = (i: number) => (logged.length === 1 ? "Logged" : `Logged ${i + 1}`);
  return (
    <Dialog open={pending !== null} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Replace the {quarter} pulse?</DialogTitle>
          <DialogDescription>
            {logged.length === 1
              ? `${quarter} already has a pulse. Saving this one replaces it.`
              : `${quarter} has ${logged.length} pulses. Saving this one replaces all of them.`}
          </DialogDescription>
        </DialogHeader>
        {pending && (
          <div className="table-wrap-responsive">
            <table className="w-full text-sm">
              <caption className="sr-only">Logged and new scores for {quarter}</caption>
              <thead>
                <tr className="text-left text-xs text-sub border-b border-border">
                  <th scope="col" className="py-1.5 pr-3 font-normal">
                    Dimension
                  </th>
                  {logged.map((l, i) => (
                    <th key={l.id} scope="col" className="py-1.5 pr-3 font-normal">
                      {heading(i)}
                    </th>
                  ))}
                  <th scope="col" className="py-1.5 pr-3 font-normal">
                    New
                  </th>
                </tr>
              </thead>
              <tbody>
                {dimensions.map((d) => (
                  <tr key={d.key} className="border-b border-border">
                    <th scope="row" className="py-1.5 pr-3 text-left font-normal text-text">
                      {d.label}
                    </th>
                    {logged.map((l) => (
                      <td key={l.id} className="py-1.5 pr-3 font-data">
                        {l[d.key]}
                      </td>
                    ))}
                    <td className="py-1.5 pr-3 font-data text-text">{pending.score[d.key]}</td>
                  </tr>
                ))}
                <tr>
                  <th scope="row" className="py-1.5 pr-3 text-left align-top font-normal text-text">
                    Description
                  </th>
                  {logged.map((l) => (
                    <td key={l.id} className="py-1.5 pr-3 align-top text-xs text-sub">
                      <span className="line-clamp-3 [overflow-wrap:anywhere]">
                        {l.description ?? "—"}
                      </span>
                    </td>
                  ))}
                  <td className="py-1.5 pr-3 align-top text-xs text-text">
                    <span className="line-clamp-3 [overflow-wrap:anywhere]">
                      {pending.score.description ?? "—"}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
        <DialogFooter className="gap-2 sm:gap-0">
          <Button type="button" variant="outline" onClick={onCancel} autoFocus>
            Cancel
          </Button>
          <Button type="button" variant="destructive" onClick={onConfirm}>
            Replace pulse
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
