"use client";

import { useState } from "react";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Field } from "@/components/ui/field";
import { getToolById } from "@/lib/constants/tools";
import type { TeamMember } from "@/lib/stores/workspace-types";
import type { Handover, OwnedWork } from "@/lib/team/owned-work";

/**
 * The two questions the Team page asks about someone's work: rename it too
 * (they have a new name), and who gets it (they are leaving).
 */

/** "1 item", "3 items". */
export const items = (n: number, kind = "") => `${n} ${kind}${n === 1 ? "item" : "items"}`;

const NOT_COVERED =
  "Canvas cards, past standup updates and names typed in other lists stay as they are.";

/** "2 stories in Sprint Cockpit", one line for each tool. */
function WorkList({ work, count }: { work: OwnedWork; count: "open" | "all" }) {
  const lines = work.tools
    .map((t) => ({ ...t, n: count === "open" ? t.open : t.open + t.closed }))
    .filter((t) => t.n > 0);
  return (
    <ul className="max-h-48 list-disc space-y-1 overflow-y-auto pl-5 text-sm text-text">
      {lines.map((t) => (
        <li key={`${t.toolId}/${t.one}`}>
          {t.n} {t.n === 1 ? t.one : t.many} in {getToolById(t.toolId)?.name ?? t.toolId}
        </li>
      ))}
    </ul>
  );
}

export function RenameWorkDialog({
  from,
  work,
  onRename,
  onClose,
  fallbackFocus,
}: {
  /** The name the items still have. */
  from: string;
  work: OwnedWork;
  onRename: () => void;
  onClose: () => void;
  fallbackFocus: () => readonly HTMLElement[];
}) {
  const all = work.open + work.closed;
  const still = `${all === 1 ? "is" : "are"} still under “${from}”`;
  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && onClose()}
      tone="default"
      title={`Rename ${from}'s items too?`}
      description={
        work.closed === 0
          ? `${items(all, "open ")} ${still}.`
          : work.open > 0
            ? `${items(all)} ${still}, ${work.open} of them open.`
            : `${items(all)} ${still}, ${all === 1 ? "not open any more" : "none of them open"}.`
      }
      confirmLabel={`Rename ${items(all)}`}
      cancelLabel="Leave them"
      onConfirm={onRename}
      fallbackFocus={fallbackFocus}
    >
      <WorkList work={work} count="all" />
      <p className="text-xs text-sub">{NOT_COVERED}</p>
    </ConfirmDialog>
  );
}

/** A native select sized like <Input>: 44 px on touch, denser only for a mouse at md+. */
const SELECT_CLASS =
  "flex h-11 pointer-fine:md:h-9 w-full rounded-md border border-input bg-card px-3 py-1 text-base pointer-fine:md:text-sm text-text shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

export function LeaveDialog({
  name,
  work,
  others,
  onRemove,
  onClose,
  fallbackFocus,
}: {
  name: string;
  work: OwnedWork;
  /** Who is left to give the work to. */
  others: readonly TeamMember[];
  onRemove: (handover: Handover) => void;
  onClose: () => void;
  fallbackFocus: () => readonly HTMLElement[];
}) {
  // "stay", "nobody", or "to:<member id>". It starts on what changes nothing.
  const [choice, setChoice] = useState("stay");
  const heir = others.find((m) => choice === `to:${m.id}`);
  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && onClose()}
      picture={null}
      title={`Remove ${name} from the team?`}
      description={`${items(work.open, "open ")} ${work.open === 1 ? "belongs" : "belong"} to ${name}.`}
      confirmLabel={`Remove ${name}`}
      onConfirm={() =>
        onRemove(
          heir ? { to: "person", name: heir.name } : { to: choice === "nobody" ? "nobody" : "stay" }
        )
      }
      fallbackFocus={fallbackFocus}
    >
      <WorkList work={work} count="open" />
      <Field label={work.open === 1 ? "Their open item" : `Their ${items(work.open, "open ")}`}>
        {(props) => (
          <select
            {...props}
            className={SELECT_CLASS}
            value={heir || choice === "nobody" ? choice : "stay"}
            onChange={(e) => setChoice(e.target.value)}
          >
            <option value="stay">Leave under {name}</option>
            <option value="nobody">Clear the owner</option>
            {others.map((m) => (
              <option key={m.id} value={`to:${m.id}`}>
                {work.open === 1 ? "Give it to" : "Give them to"} {m.name.trim()}
              </option>
            ))}
          </select>
        )}
      </Field>
      <p className="text-xs text-sub">
        {work.closed > 0 &&
          (work.closed === 1
            ? "1 item that isn't open stays under their name. "
            : `${items(work.closed)} that aren't open stay under their name. `)}
        {NOT_COVERED}
      </p>
    </ConfirmDialog>
  );
}
