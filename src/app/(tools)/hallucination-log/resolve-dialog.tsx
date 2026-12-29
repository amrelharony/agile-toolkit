"use client";

/**
 * Resolving a hallucination. The check icon on an open incident opens this
 * dialog, which asks what fixed it (with a retest reference if there is
 * one) or why it stays as an accepted limitation, and writes the answer to
 * the incident's `fixApplied`: the field the agent's
 * tool.hallucination_log.mark_resolved already requires. An incident that
 * was reopened keeps its earlier note, and the dialog starts from it.
 */

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { LABELLED, MENDED } from "@/lib/ink/drawings/options/hallucination-log";
import type { Hallucination } from "@/lib/stores/workspace-types";
import { shortText } from "@/lib/utils/cut-text";

export type ResolutionKind = "fixed" | "accepted";

const ACCEPTED_PREFIX = "Accepted limitation: ";

/**
 * An "Accepted limitation" lead-in in any case, ended by a colon or a dash
 * or standing alone: the one test compose and split both use, so a typed
 * "accepted limitation - legacy" is stored and read back as accepted.
 */
const ACCEPTED_LEAD = /^accepted limitation\s*(?:[:\u2013\u2014-]\s*|$)/i;
const RETEST_OPEN = " (retest: ";

/**
 * Caps for the two parts. With the prefix and the retest wrapper they stay
 * under the 2000 characters the agent's mark_resolved allows for fixApplied.
 */
export const RESOLUTION_NOTE_MAX = 1700;
export const RETEST_MAX = 200;

/** The id of an incident's resolve or reopen button (one shows at a time), where focus goes back to. */
export const resolveActionId = (id: string) => `hallucination-resolve-${id}`;

/** The note as it will be stored after the prefix: an accepted one without a typed lead-in. */
export function resolutionBody(kind: ResolutionKind, note: string): string {
  const text = note.trim();
  return kind === "accepted" ? text.replace(ACCEPTED_LEAD, "") : text;
}

/**
 * The fixApplied text for a resolution: the note, marked "Accepted
 * limitation: " when it is one (once, however it was typed), and the
 * retest reference after it.
 */
export function composeFixApplied(kind: ResolutionKind, note: string, retest = ""): string {
  const body = resolutionBody(kind, note);
  const base = kind === "accepted" ? `${ACCEPTED_PREFIX}${body}` : body;
  const ref = retest.trim();
  return ref ? `${base}${RETEST_OPEN}${ref})` : base;
}

/**
 * Where the dialog starts: an earlier resolution split back into its kind,
 * note and retest reference, so saving it again rewrites the reference
 * rather than adding a second one.
 */
export function splitFixApplied(fixApplied: string | undefined): {
  kind: ResolutionKind;
  note: string;
  retest: string;
} {
  const text = fixApplied?.trim() ?? "";
  if (ACCEPTED_LEAD.test(text)) {
    // The dialog asks no retest for an accepted limitation, so any stays in the note.
    return { kind: "accepted", note: text.replace(ACCEPTED_LEAD, ""), retest: "" };
  }
  const at = text.lastIndexOf(RETEST_OPEN);
  if (at > 0 && text.endsWith(")")) {
    return {
      kind: "fixed",
      note: text.slice(0, at).trimEnd(),
      retest: text.slice(at + RETEST_OPEN.length, -1).trim(),
    };
  }
  return { kind: "fixed", note: text, retest: "" };
}

const OUTCOMES = [
  { value: "fixed" as const, label: "Fixed", art: MENDED },
  { value: "accepted" as const, label: "Accepted limitation", art: LABELLED },
];

export function ResolveDialog({
  item,
  onResolve,
  onClose,
}: {
  /** The incident being resolved; null keeps the dialog closed. */
  item: Hallucination | null;
  onResolve: (id: string, fixApplied: string) => void;
  onClose: () => void;
}) {
  // The incident last shown: `item` is already null when the dialog has
  // closed and Radix hands focus back.
  const lastId = useRef<string | null>(null);
  useEffect(() => {
    if (item) lastId.current = item.id;
  }, [item]);
  return (
    <Dialog open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="max-w-md"
        // Back to the incident's button: the check icon after Cancel, the
        // Reopen button that takes its place after a save.
        onCloseAutoFocus={(e) => {
          const id = lastId.current;
          const button = id ? document.getElementById(resolveActionId(id)) : null;
          if (button) {
            e.preventDefault();
            button.focus();
          }
        }}
      >
        {/* Mounted while open, so each opening starts from the stored note. */}
        {item && <ResolveForm key={item.id} item={item} onResolve={onResolve} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function ResolveForm({
  item,
  onResolve,
  onClose,
}: {
  item: Hallucination;
  onResolve: (id: string, fixApplied: string) => void;
  onClose: () => void;
}) {
  const start = splitFixApplied(item.fixApplied);
  const [kind, setKind] = useState<ResolutionKind>(start.kind);
  const [note, setNote] = useState(start.note);
  const [retest, setRetest] = useState(start.retest);
  const [error, setError] = useState<string | null>(null);
  const accepted = kind === "accepted";

  const save = () => {
    if (!resolutionBody(kind, note)) {
      setError(accepted ? "Say why it's accepted as a limitation." : "Say what fixed it.");
      return;
    }
    onResolve(item.id, composeFixApplied(kind, note, accepted ? "" : retest));
    onClose();
  };

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <DialogHeader>
        <DialogTitle>Resolve incident</DialogTitle>
        <DialogDescription className="break-words">
          {item.feature || shortText(item.input, 80)}
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-1.5">
        <span className="text-sm text-text" aria-hidden="true">
          Outcome
        </span>
        <ToggleGroup
          label="Outcome"
          size="sm"
          options={OUTCOMES}
          value={kind}
          onValueChange={(v) => {
            setKind(v);
            setError(null);
          }}
        />
      </div>
      <Field
        label={accepted ? "Why it's accepted" : "What fixed it"}
        hint={
          accepted
            ? "Why it stays as it is, and what users are told."
            : "The prompt, retrieval or model change that stopped it."
        }
        required
        error={error ?? undefined}
      >
        {(p) => (
          <Textarea
            {...p}
            rows={3}
            value={note}
            maxLength={RESOLUTION_NOTE_MAX}
            onChange={(e) => {
              setNote(e.target.value);
              setError(null);
            }}
          />
        )}
      </Field>
      {!accepted && (
        <Field
          label="Retest reference (optional)"
          hint="An eval run, test case or link that shows it no longer happens."
        >
          {(p) => (
            <Input
              {...p}
              value={retest}
              maxLength={RETEST_MAX}
              onChange={(e) => setRetest(e.target.value)}
            />
          )}
        </Field>
      )}
      <DialogFooter className="gap-2 sm:gap-0">
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit">Mark resolved</Button>
      </DialogFooter>
    </form>
  );
}
