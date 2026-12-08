/**
 * The Management Kit's data-aware next steps (lib/tools/next-steps.ts calls
 * `managementKitSteps` through a lazy rule, with today). Boards are read
 * only through `readDelegationBoards`, and example boards never count. In
 * order:
 *   1. agreed areas past their "check again by" day: check the levels again
 *      (the board with the most of them);
 *   2. a board with a saved round whose areas aren't all agreed yet: agree
 *      a level for each (the board with the most still open);
 *   3. an agreed team value set with no line live in the Working Agreement
 *      (a line counts only while its rule is still there): turn the values
 *      into working agreements (the newest such set).
 * Each opens its board or set (`?doc=`). Value sets are read only through
 * `readTeamValueSets`, and example sets never count.
 *
 * Pure: no store, no React, no "use client" module.
 */

import type { DelegationBoard, Workspace } from "@/lib/stores/workspace-types";
import type { NextStep } from "@/lib/tools/next-steps";
import { isExampleId } from "@/lib/utils/example-id";
import { WA_ID, normalizeAgreement } from "@/lib/working-agreement/model";
import { areasText, isOverdue, readDelegationBoards, readTeamValueSets } from "./model";

/** What the rule reads from the workspace. */
export interface ManagementKitStepsInput {
  boards: Workspace["delegationBoards"];
  sets: Workspace["teamValueSets"];
  agreements: Workspace["workingAgreements"];
}

const href = (id: string) => `/management-kit?doc=${encodeURIComponent(id)}`;

/** The board with the most areas `count` finds (the first on a tie), and how many; null for none. */
function most(
  boards: readonly DelegationBoard[],
  count: (b: DelegationBoard) => number
): { board: DelegationBoard; n: number } | null {
  let best: { board: DelegationBoard; n: number } | null = null;
  for (const board of boards) {
    const n = count(board);
    if (n > 0 && (!best || n > best.n)) best = { board, n };
  }
  return best;
}

/** Its next steps, given today (YYYY-MM-DD). */
export function managementKitSteps(s: ManagementKitStepsInput, today: string): NextStep[] {
  const boards = readDelegationBoards(s.boards).filter((b) => !isExampleId(b.id));
  const steps: NextStep[] = [];

  // 1. Levels whose check-again day has passed.
  const due = most(boards, (b) => b.areas.filter((a) => isOverdue(a, today)).length);
  if (due) {
    steps.push({
      id: "management-kit-check-again",
      label: "Check the delegation levels again",
      detail: `${areasText(due.n)} on ${due.board.title || "a board"} ${due.n === 1 ? "was" : "were"} due for a check.`,
      href: href(due.board.id),
    });
  }

  // 2. A round is in, but some areas still have no level.
  const open = most(boards, (b) =>
    b.areas.some((a) => a.lastRound) ? b.areas.filter((a) => a.level === undefined).length : 0
  );
  if (open) {
    steps.push({
      id: "management-kit-agree-levels",
      label: "Agree a level for each decision area",
      detail: `${areasText(open.n)} on ${open.board.title || "a board"} ${open.n === 1 ? "has" : "have"} no agreed level yet.`,
      href: href(open.board.id),
    });
  }

  // 3. Agreed values that none of the set's lines has carried into the Working Agreement yet.
  const raw = (s.agreements ?? []).find((d) => d?.id === WA_ID);
  const rules = new Set(raw ? normalizeAgreement(raw).rules.map((r) => r.id) : []);
  const set = readTeamValueSets(s.sets)
    .filter((v) => !isExampleId(v.id) && v.agreed.length > 0)
    .filter(
      (v) =>
        !(v.lines ?? []).some((l) =>
          (l.sentTo ?? []).some((k) => k.route === "agreement-rule" && rules.has(k.targetId))
        )
    )
    .sort((a, b) => (b.agreedAt ?? b.updatedAt).localeCompare(a.agreedAt ?? a.updatedAt))[0];
  if (set) {
    steps.push({
      id: "management-kit-values-to-agreement",
      label: "Turn your team values into working agreements",
      detail: `${set.title || "Your team values"}: send what each value looks like to the Working Agreement.`,
      href: href(set.id),
    });
  }

  return steps;
}
