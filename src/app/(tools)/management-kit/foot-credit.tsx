"use client";

/**
 * The open tab's practice credit, at the foot of the page above the
 * independence line: a plain line with a link (Decision D5). Loaded on its
 * own, so the shell never carries the sectioned kit for one line. The
 * Values tab names no practice, so it has none; the Celebration Grid tab
 * shows its own credit with the grid (the Retro summary carries it), so it
 * isn't said twice.
 */

import { SectionCreditLine } from "@/components/sectioned/section-credit";
import { PRACTICE_NAMES, practiceCredit } from "@/lib/management-kit/credit";
import type { SectionCredit } from "@/lib/sectioned/model";
import type { MkTab } from "./management-kit-client";

/** Each practice tab's credit line at the page foot. */
const TAB_CREDIT: Partial<Record<MkTab, SectionCredit>> = {
  delegation: practiceCredit(PRACTICE_NAMES.delegation),
  motivators: practiceCredit(PRACTICE_NAMES.motivators),
  merit: practiceCredit(PRACTICE_NAMES.merit),
};

export function FootCredit({ tab }: { tab: MkTab }) {
  return <SectionCreditLine credit={TAB_CREDIT[tab]} />;
}
