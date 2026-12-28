/**
 * What a method's editor saves when the row or item changed while it was
 * open (another tab, an agent): `editedOver`, for a method's inputs. Pure.
 */

import { editedOver } from "@/lib/utils/edited-over";
import { sameStored } from "@/lib/utils/put-back";
import type { Values } from "./methods/types";

/**
 * Inputs that only read right together. A reach of 900 typed beside "per
 * quarter" is not 900 per month, who comes each week says nothing about
 * another period, and a date moved under Fixed date is lost
 * under another profile.
 */
const TOGETHER: readonly (readonly string[])[] = [
  ["reach", "reachPeriod", "reachPeople"],
  ["urgency", "fixedDate"],
];

/**
 * The inputs as they read `now`, with what the form changed since it
 * `opened` written over them. Where the form changed one of TOGETHER's
 * inputs, all of them go as it shows them.
 */
export function editedInputs<T extends Values>(now: T, opened: T, edited: T): T {
  const out = editedOver(now, opened, edited);
  const shown: Values = {};
  for (const keys of TOGETHER) {
    if (keys.every((k) => sameStored(opened[k], edited[k]))) continue;
    for (const k of keys) shown[k] = edited[k];
  }
  return { ...out, ...shown };
}
