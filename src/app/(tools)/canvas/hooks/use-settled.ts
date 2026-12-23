"use client";

import { useEffect, useState } from "react";

/** How long the board has to hold still, ms. */
export const SETTLED_MS = 400;

/**
 * `value` once it has stopped changing: what reads the whole board to say
 * something about it (Amr's prompts, the insights) waits for the end of a
 * drag, not every frame of it. A new `key` (another board) is taken at once.
 */
export function useSettled<T>(value: T, key: string): T {
  const [settled, setSettled] = useState({ value, key });
  useEffect(() => {
    if (settled.value === value) return;
    const timer = setTimeout(() => setSettled({ value, key }), SETTLED_MS);
    return () => clearTimeout(timer);
  }, [value, key, settled.value]);
  return settled.key === key ? settled.value : value;
}
