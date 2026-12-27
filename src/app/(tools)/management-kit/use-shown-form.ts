import { useEffect, useState } from "react";

export type ShownForm = "new" | "edit" | null;

/**
 * The form open beside a picker: New, Edit on the item shown, or none.
 * Edit follows the item someone picks, but goes with one that has gone
 * (deleted in another tab, or cleared with the example): it never opens on
 * the next one shown, which would take the words meant for the other.
 */
export function useShownForm(
  shown: { id: string } | null,
  all: readonly { id: string }[]
): [form: ShownForm, setForm: (form: ShownForm) => void] {
  const [open, setOpen] = useState<ShownForm>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const gone = !shown || (editId !== null && !all.some((x) => x.id === editId));
  const form = open === "edit" && gone ? null : open;
  const nextId = form === "edit" && shown ? shown.id : null;
  useEffect(() => {
    if (form !== open) setOpen(form);
    setEditId(nextId);
  }, [form, open, nextId]);
  return [form, setOpen];
}
