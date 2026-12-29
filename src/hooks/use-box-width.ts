"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const LEAST = 16;

/**
 * How wide an element is on the page, in CSS pixels, read as it is attached
 * (before it's painted) and each time that changes; 0 until then, and where
 * nothing is laid out. For a drawing that sets its words for the room it has,
 * rather than shrinking them with it.
 *
 * Once it's known, a width no drawing could stand in is passed over: a panel being
 * hidden, or the page being photographed, reads as a few pixels for a moment, and what
 * was drawn for those would still be there, stretched, on the first frame after.
 */
export function useBoxWidth<T extends Element>(): [(el: T | null) => void, number] {
  const [width, setWidth] = useState(0);
  const watch = useRef<ResizeObserver | null>(null);
  const attach = useCallback((el: T | null) => {
    watch.current?.disconnect();
    watch.current = null;
    if (!el) return;
    const read = () => {
      const now = Math.floor(el.getBoundingClientRect().width);
      setWidth((known) => (known > 0 && now < LEAST ? known : now));
    };
    read();
    if (typeof ResizeObserver === "undefined") return;
    watch.current = new ResizeObserver(read);
    watch.current.observe(el);
  }, []);
  useEffect(() => () => watch.current?.disconnect(), []);
  return [attach, width];
}
