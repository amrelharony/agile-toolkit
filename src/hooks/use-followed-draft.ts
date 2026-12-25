import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { followUntouched } from "@/lib/utils/follow-untouched";
import { sameStored } from "@/lib/utils/put-back";

/**
 * The draft of a form, started from `initial`: the item as it is now, not as
 * it was when the form opened. When the item changes elsewhere while the form
 * is open (another tab, another device, an agent), the fields nobody has
 * typed in follow it, so saving never puts their old values back.
 * `fresh` gives what the form would start from at this moment. With `follow`
 * off the draft stays as it was filled: an add form, whose defaults may move
 * while someone is typing.
 */
export function useFollowedDraft<D extends object>(
  initial: D | (() => D),
  follow = true
): [draft: D, setDraft: Dispatch<SetStateAction<D>>, fresh: () => D] {
  const initialRef = useRef(initial);
  initialRef.current = initial;
  const fresh = useCallback(() => {
    const i = initialRef.current;
    return typeof i === "function" ? (i as () => D)() : i;
  }, []);

  const [draft, setDraft] = useState<D>(fresh);
  const seen = useRef(draft);
  // Looks after every render: `initial` is mostly a new object each time.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    const was = seen.current;
    const now = fresh();
    // An `initial` that reads otherwise each time (a new id) isn't a change.
    if (sameStored(was, now) || !sameStored(now, fresh())) return;
    seen.current = now;
    if (follow) setDraft((d) => followUntouched(d, was, now));
  });

  return [draft, setDraft, fresh];
}
