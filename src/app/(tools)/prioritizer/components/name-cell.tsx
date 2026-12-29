"use client";

/**
 * An item's name and description, edited in place: each saves when the
 * field is left (or on Enter for the name) and only after an edit. A name
 * can't be emptied: blanking it puts the name back and says so, instead of
 * quietly keeping a field that no longer matches what's saved. Escape
 * drops the edit.
 */

import { useRef, useState } from "react";
import { Textarea } from "@/components/ui/textarea";
import { BlurTextarea, ONE_LINE_AREA, oneLineText } from "@/components/shared/blur-fields";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { useTypedDraft } from "@/hooks/use-typed-draft";
import { cn } from "@/lib/utils";
import { NAME_MAX } from "../hub-form";
import { itemName } from "../method-text";

export function NameCell({
  name,
  description,
  onRename,
  onDescribe,
}: {
  name: string;
  description?: string;
  onRename: (name: string) => void;
  onDescribe: (description: string | undefined) => void;
}) {
  const announce = useAnnounce();
  const [draft, setDraft] = useTypedDraft(name);
  const [note, setNote] = useState<string | null>(null);
  // Escape blurs the field too: the blur that follows must not save.
  const cancelled = useRef(false);
  const label = itemName(name);

  const commit = () => {
    if (cancelled.current) {
      cancelled.current = false;
      return;
    }
    const next = draft.trim().replace(/\s+/g, " ");
    if (next === name) return;
    if (!next) {
      setDraft(name);
      setNote("A name can't be empty, so it was kept.");
      announce(`A name can't be empty: kept “${label}”.`);
      return;
    }
    setNote(null);
    onRename(next.slice(0, NAME_MAX));
  };

  return (
    <div className="flex min-w-0 flex-col gap-1.5 md:min-w-[12rem] print:min-w-[13rem]">
      {/* Wraps: two stories that start alike read the same in a one-line box.
          w-0 min-w-full: the box fills its column and never widens it, which
          a box sized by its words would do to the table. */}
      <Textarea
        rows={1}
        value={draft}
        maxLength={NAME_MAX}
        onChange={(e) => setDraft(oneLineText(e.target.value))}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            e.currentTarget.blur();
          }
          if (e.key === "Escape") {
            cancelled.current = true;
            setDraft(name);
            e.currentTarget.blur();
          }
        }}
        aria-label={`Name of ${label}`}
        className={cn(ONE_LINE_AREA, "w-0 min-w-full bg-surface-deep text-sm")}
      />
      {note && <p className="text-xs text-warning">{note}</p>}
      <BlurTextarea
        value={description ?? ""}
        onCommit={(v) => onDescribe(v.trim() ? v : undefined)}
        placeholder="Description (optional)"
        rows={2}
        className={cn(
          "resize-none bg-surface-deep text-xs",
          !description?.trim() && "print:hidden"
        )}
        aria-label={`Description of ${label}`}
      />
    </div>
  );
}
