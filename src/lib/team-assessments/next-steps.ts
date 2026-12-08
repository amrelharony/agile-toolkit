/**
 * Team Assessments' data-aware next steps (the tools plan's P3.1), in order:
 *   1. the newest team round of the last 30 days that nobody has taken
 *      anywhere yet: talk about it at the retro;
 *   2. focus lines sent to Retro Actions or the Impediment Tracker that
 *      aren't done: follow them up;
 *   3. a Zombie Scrum team round of the last 60 days that no stakeholders'
 *      round is paired with: ask the stakeholders (P3.1b);
 *   4. a check run twice or more whose newest round is over 91 days old:
 *      run it again.
 *
 * Rows go through the tool's reader (`readTeamRounds`): example rounds and
 * a coach's own conflict views never count (no step names a conflict),
 * and a check's name comes from the catalog's meta, so this
 * module loads no instrument. A send counts only while its target is
 * still there: a retro topic or action while its card is on a retro board,
 * an impediment while it exists, so one deleted there can be raised again.
 * A retro action is done when its card is, or when what it was sent on to
 * finished (`isActionDone` with `targetDoneIn`), or when a copy of it
 * carried onto a later retro is, down the chain. Pure: no store, no React,
 * no "use client" module (lib/tools/next-steps.ts calls it through a lazy
 * rule).
 */

import { instrumentMeta } from "@/lib/assessments/catalog";
import { isActionDone, targetDoneIn } from "@/lib/retro/actions";
import type { HandoffLink, RetroCard, Workspace } from "@/lib/stores/workspace-types";
import type { NextStep } from "@/lib/tools/next-steps";
import { isExampleId } from "@/lib/utils/example-id";
import { ZOMBIE_CHECK } from "./checks";
import {
  PAIR_WITHIN_DAYS,
  isConflictView,
  linkIsLive,
  linkTargetsOf,
  pairOf,
  readTeamRounds,
} from "./rounds";

/** What the rule reads from the workspace. */
export interface TeamAssessmentStepsInput {
  rounds: Workspace["assessmentRounds"];
  boards: Workspace["retroBoards"];
  impediments: Workspace["impediments"];
  kanbanBoards: Workspace["kanbanBoards"];
  stories: Workspace["stories"];
}

/** A round this recent with nothing sent is worth a retro. */
const TALK_WITHIN_DAYS = 30;
/** A check run twice or more is due again after this long. */
const RUN_AGAIN_AFTER_DAYS = 91;

/** `day` moved by `n` days (YYYY-MM-DD, read in UTC so it never shifts). */
function addDays(day: string, n: number): string {
  const t = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(t.getTime())) return day;
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

/** "3 Nov 2026": British, read in UTC. */
function dayText(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return day;
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

const checkName = (id: string) => instrumentMeta(id)?.name ?? "the check";

/** Its next steps, given today (YYYY-MM-DD). */
export function teamAssessmentSteps(s: TeamAssessmentStepsInput, today: string): NextStep[] {
  // A coach's own conflict views never count, and no step ever names one.
  const rounds = readTeamRounds(s.rounds).filter((r) => !isExampleId(r.id) && !isConflictView(r));
  if (rounds.length === 0) return [];
  const targets = linkTargetsOf({ boards: s.boards, impediments: s.impediments });
  const live = (links: readonly HandoffLink[] | undefined) =>
    (links ?? []).some((l) => linkIsLive(l, targets));
  const steps: NextStep[] = [];

  // 1. The newest recent team round that hasn't been taken anywhere.
  const since = addDays(today, -TALK_WITHIN_DAYS);
  const talk = [...rounds]
    .reverse()
    .find(
      (r) =>
        r.audience === "team" &&
        r.date >= since &&
        r.date <= today &&
        !live((r.sentTo ?? []).filter((l) => l.route === "retro-topic")) &&
        !(r.summary?.focus ?? []).some((f) => live(f.sentTo))
    );
  if (talk) {
    steps.push({
      id: "team-assessments-talk",
      label: `Talk about ${checkName(talk.instrumentId)} at the retro`,
      detail: `${talk.name}, ${dayText(talk.date)}: ${talk.responses} answered.`,
      href: `/team-assessments?round=${encodeURIComponent(talk.id)}`,
    });
  }

  // 2. Focus lines sent to Retro Actions or the Impediment Tracker and not done.
  const done = targetDoneIn({
    impediments: s.impediments,
    kanbanBoards: s.kanbanBoards,
    stories: s.stories,
  });
  // An action carried onto a later retro lives on as its copy: it's done
  // when any card down the carry chain is (as Retro Actions reads it).
  const copies = new Map<string, RetroCard[]>();
  for (const c of Array.from(targets.cards.values())) {
    const from = (c as { carriedFrom?: unknown }).carriedFrom;
    if (typeof from === "string") copies.set(from, [...(copies.get(from) ?? []), c as RetroCard]);
  }
  const doneDownChain = (card: RetroCard, seen: Set<string>): boolean => {
    if (isActionDone(card, done)) return true;
    if (seen.has(card.id)) return false;
    seen.add(card.id);
    return (copies.get(card.id) ?? []).some((c) => doneDownChain(c, seen));
  };
  let actions = 0;
  let impediments = 0;
  for (const r of rounds) {
    for (const f of r.summary?.focus ?? []) {
      let action = false;
      let impediment = false;
      for (const l of f.sentTo ?? []) {
        if (!linkIsLive(l, targets)) continue;
        if (l.route === "retro-action") {
          const card = targets.cards.get(l.targetId) as RetroCard | undefined;
          if (card && !doneDownChain(card, new Set())) action = true;
        } else if (l.route === "impediment" && !done(l)) {
          impediment = true;
        }
      }
      if (action) actions++;
      else if (impediment) impediments++;
    }
  }
  const open = actions + impediments;
  if (open > 0) {
    steps.push({
      id: "team-assessments-follow-up",
      label: `Follow up ${open} focus ${open === 1 ? "line" : "lines"} from team checks`,
      detail:
        actions > 0
          ? "Sent on from a round's summary and not done yet."
          : "Raised as impediments from a round's summary and not resolved yet.",
      href: actions > 0 ? "/retro-actions" : "/impediments",
    });
  }

  // 3. A recent Zombie Scrum team round no stakeholders' round is paired with.
  const outsideSince = addDays(today, -PAIR_WITHIN_DAYS);
  const lonely = [...rounds]
    .reverse()
    .find(
      (r) =>
        r.instrumentId === ZOMBIE_CHECK &&
        r.audience === "team" &&
        r.date >= outsideSince &&
        r.date <= today &&
        pairOf(r, rounds) === null
    );
  if (lonely) {
    steps.push({
      id: "team-assessments-stakeholders",
      label: "Ask stakeholders how the team looks from outside",
      detail: `${lonely.name}, ${dayText(lonely.date)}: no stakeholders' round is paired with it yet.`,
      href: `/team-assessments?round=${encodeURIComponent(lonely.id)}`,
    });
  }

  // 4. A check run twice or more that's due again: the longest waiting.
  const newest = new Map<string, { date: string; count: number }>();
  for (const r of rounds) {
    if (r.audience !== "team") continue;
    const seen = newest.get(r.instrumentId);
    newest.set(r.instrumentId, {
      date: seen && seen.date > r.date ? seen.date : r.date,
      count: (seen?.count ?? 0) + 1,
    });
  }
  const due = addDays(today, -RUN_AGAIN_AFTER_DAYS);
  const again = Array.from(newest.entries())
    .filter(([, v]) => v.count >= 2 && v.date < due)
    .sort((a, b) => (a[1].date < b[1].date ? -1 : a[1].date > b[1].date ? 1 : 0))[0];
  if (again) {
    const [id, v] = again;
    steps.push({
      id: "team-assessments-run-again",
      label: `Run ${checkName(id)} again`,
      detail: `Its last round was on ${dayText(v.date)}, over three months ago.`,
      href: `/team-assessments?instrument=${encodeURIComponent(id)}`,
    });
  }
  return steps;
}
