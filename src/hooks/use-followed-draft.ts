import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { followUntouched } from "@/lib/utils/follow-untouched";
import { sameStored } from "@/lib/utils/put-back";

// useLayoutEffect warns when React renders on the server (the prerender).
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * How a form's `draft` takes a change made elsewhere: `was` is what it last
 * started from, `now` what it would start from at this moment.
 */
export type FollowDraft<D> = (draft: D, was: D, now: D) => D;

/**
 * The draft of a form, started from `initial`: the item as it is now, not as
 * it was when the form opened. When the item changes elsewhere while the form
 * is open (another tab, another device, an agent), the fields nobody has
 * typed in follow it, so saving never puts their old values back.
 * `fresh` gives what the form would start from at this moment. With `follow`
 * off the draft stays as it was filled: an add form, whose defaults may move
 * while someone is typing. Fields that only make sense together (minutes and
 * their total) need a `follow` of their own, which moves them together.
 *
 * `start` is a draft kept from an earlier visit to the form: it fills the form
 * once, on opening. Never hand it in through `initial`, which has to read the
 * item: a form that follows its own typing takes every correction back.
 */
export function useFollowedDraft<D extends object>(
  initial: D | (() => D),
  follow: boolean | FollowDraft<D> = true,
  start?: D
): [draft: D, setDraft: Dispatch<SetStateAction<D>>, fresh: () => D] {
  const initialRef = useRef(initial);
  initialRef.current = initial;
  const fresh = useCallback(() => {
    const i = initialRef.current;
    return typeof i === "function" ? (i as () => D)() : i;
  }, []);

  const [first] = useState(fresh);
  const [draft, setDraft] = useState<D>(start ?? first);
  const seen = useRef(first);
  // Looks after every render: `initial` is mostly a new object each time. Before
  // the page is painted, so that a Save pressed at that moment never holds the
  // new item beside the old draft and takes the change for something typed.
  useIsomorphicLayoutEffect(() => {
    const was = seen.current;
    const now = fresh();
    // An `initial` that reads otherwise each time (a new id) isn't a change.
    if (sameStored(was, now) || !sameStored(now, fresh())) return;
    seen.current = now;
    if (!follow) return;
    const take = follow === true ? followUntouched : follow;
    setDraft((d) => take(d, was, now));
  });

  return [draft, setDraft, fresh];
}
