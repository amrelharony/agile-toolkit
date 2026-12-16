"use client";

import { useSyncExternalStore } from "react";

const never = () => () => {};
const onClient = () => true;
const onServer = () => false;

/**
 * False in the server HTML and while React hydrates it, true from the render
 * right after hydration, and true from the first render for anything that
 * mounts later (a client-side navigation, an editor opened by a click).
 *
 * Unlike useMounted (state flipped in an effect), a component that mounts
 * after hydration never renders a "not yet" frame, so a field it renders can
 * take focus as it mounts.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(never, onClient, onServer);
}
