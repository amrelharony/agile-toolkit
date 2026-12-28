import { useCallback, useMemo, useRef, useState } from "react";
import { sameStored } from "@/lib/utils/put-back";
import { keepTyped, replaceTyped, type TypedForm } from "@/lib/utils/replace-typed";

/** A sort in the making, the row it was opened on, and what its boxes held then. */
interface Held<D> {
  draft: D;
  base: D;
  filled: D;
}

const heldFrom = <D>(draft: D, base = draft): Held<D> => ({ draft, base, filled: draft });

/**
 * The sort being made or looked at, in the Motivators and the Values tab.
 * `replace` puts another one in its place ("New sort", "Open"), with Undo when
 * something in it wasn't saved; `keep` is for a delete that empties it.
 * `onReplaced` runs each time another one shows that way.
 */
export function useSortDraft<D extends { id: string | null }>(
  blank: () => D,
  onReplaced: () => void
) {
  const [draft, setDraft] = useState<D>(blank);
  /** The sort as it was when it opened here: a save writes only what was changed since. */
  const base = useRef(draft);
  const filled = useRef(draft);
  // An Undo is pressed long after its render: it needs the sort of that moment.
  const now = useRef({ draft, onReplaced });
  now.current = { draft, onReplaced };

  const put = useCallback((held: Held<D>) => {
    base.current = held.base;
    filled.current = held.filled;
    setDraft(held.draft);
  }, []);
  /** `row`: the sort as stored, where `d` holds more than that (a save). */
  const show = useCallback((d: D, row?: D) => put(heldFrom(d, row)), [put]);
  const form = useMemo<TypedForm<Held<D>>>(
    () => ({
      read: () => ({ draft: now.current.draft, base: base.current, filled: filled.current }),
      unsaved: () => !sameStored(now.current.draft, filled.current),
      show: (held) => {
        put(held);
        now.current.onReplaced();
      },
    }),
    [put]
  );
  const replace = (next: D, label: string) => replaceTyped(form, heldFrom(next), label);
  const keep = () => keepTyped(form);
  return { draft, setDraft, base, show, replace, keep };
}
