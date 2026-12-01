"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { HiringBankQuestion } from "@/lib/hiring/bank";
import { HIRING_KIND_LABEL, plural } from "@/lib/hiring/model";

/**
 * "Add from the bank": the bank's questions for one competency that the
 * plan doesn't have yet, each with what to listen for; tick the ones to
 * add. Loaded on first use (next/dynamic), with the page's own bank.
 */
export function BankDialog({
  open,
  onOpenChange,
  competencyName,
  choices,
  room,
  onAdd,
  returnFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  competencyName: string;
  choices: readonly HiringBankQuestion[];
  /** How many more questions the plan has room for. */
  room: number;
  onAdd: (picked: HiringBankQuestion[]) => void;
  returnFocus: () => HTMLElement | null | undefined;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl" onCloseAutoFocus={() => returnFocus()?.focus()}>
        {open && (
          <BankPicker
            competencyName={competencyName}
            choices={choices}
            room={room}
            onAdd={(picked) => {
              onAdd(picked);
              onOpenChange(false);
            }}
            onCancel={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function BankPicker({
  competencyName,
  choices,
  room,
  onAdd,
  onCancel,
}: {
  competencyName: string;
  choices: readonly HiringBankQuestion[];
  room: number;
  onAdd: (picked: HiringBankQuestion[]) => void;
  onCancel: () => void;
}) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const full = picked.size >= room;
  const toggle = (id: string) =>
    setPicked((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <>
      <DialogHeader>
        <DialogTitle>Add from the bank: {competencyName}</DialogTitle>
        <DialogDescription>
          {choices.length === 0
            ? "The bank has no more questions for this competency. Write your own instead."
            : "Our own questions about real work, each with what to listen for. Tick the ones to add."}
        </DialogDescription>
      </DialogHeader>
      {choices.length > 0 && (
        <fieldset className="min-w-0 space-y-2">
          <legend className="sr-only">Bank questions for {competencyName}</legend>
          {choices.map((q) => {
            const checked = picked.has(q.id);
            return (
              <label
                key={q.id}
                className="flex min-w-0 cursor-pointer items-start gap-3 rounded-md border border-border p-3 pointer-coarse:min-h-11"
              >
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4 shrink-0 accent-accent"
                  checked={checked}
                  disabled={!checked && full}
                  onChange={() => toggle(q.id)}
                />
                <span className="min-w-0 space-y-1">
                  <span className="block text-sm text-text">{q.text}</span>
                  <span className="block text-xs text-sub">
                    {HIRING_KIND_LABEL[q.kind]} · Listen for: {q.lookFor.join("; ")}
                  </span>
                </span>
              </label>
            );
          })}
          {full && room < choices.length && (
            <p role="status" className="text-xs text-sub">
              The plan has room for {plural(room, "more question", "more questions")}.
            </p>
          )}
        </fieldset>
      )}
      <DialogFooter className="flex flex-wrap gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        {choices.length > 0 && (
          <Button
            type="button"
            disabled={picked.size === 0}
            onClick={() => onAdd(choices.filter((q) => picked.has(q.id)))}
          >
            {picked.size === 0 ? "Add questions" : `Add ${plural(picked.size, "question")}`}
          </Button>
        )}
      </DialogFooter>
    </>
  );
}
