import { useEffect, useRef, useState } from "react";

/**
 * A box in an open Edit form that something outside the form can fill, such
 * as the "Fixed on" day a row's Status stamps, or the same row edited in
 * another tab. A box nobody typed in follows what is stored; without that,
 * Save wrote the first fix's day back over the second's.
 */
export function useStoredBox<T extends string | boolean | null>(
  stored: T
): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(stored);
  const shown = useRef(stored);
  useEffect(() => {
    const was = shown.current;
    shown.current = stored;
    setValue((now) => (now === was ? stored : now));
  }, [stored]);
  return [value, setValue];
}
