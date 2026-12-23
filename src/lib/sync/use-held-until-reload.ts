"use client";

import { useSyncExternalStore } from "react";
import { syncEngine } from "./engine";

const subscribe = (onChange: () => void) => syncEngine.subscribeHeldUntilReload(onChange);
const isHeld = () => syncEngine.isHeldUntilReload();
const notOnServer = () => false;

/**
 * Whether a restore replaced the account under this page, which then stops
 * syncing until it reloads (syncEngine.holdUntilReload). Follows the hold as
 * it starts, so a warning can stay on screen for as long as the page does.
 */
export function useHeldUntilReload(): boolean {
  return useSyncExternalStore(subscribe, isHeld, notOnServer);
}
