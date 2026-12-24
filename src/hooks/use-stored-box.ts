import { useEffect, useRef, useState } from "react";

/**
 * A box in an open Edit form that something outside the form can fill, such
 * as the "Fixed on" day a row's Status stamps. A box nobody typed in follows
 * what is stored; without that, Save wrote the first fix's day back over the
 * second's.
 */
export function useStoredBox(stored: string): [string, (value: string) => void] {
  const [value, setValue] = useState(stored);
  const shown = useRef(stored);
  useEffect(() => {
    const was = shown.current;
    shown.current = stored;
    setValue((now) => (now === was ? stored : now));
  }, [stored]);
  return [value, setValue];
}
