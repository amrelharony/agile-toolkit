"use client";

import Link from "@/components/motion/transition-link";
import { Gauge } from "lucide-react";
import { shortName } from "@/components/prioritization/method-tool";
import { AmrStill } from "@/components/shared/amr-still";
import { NotEnoughData } from "@/components/shared/not-enough-data";
import { SectionCard } from "@/components/shared/section-card";
import { AMR_OVER_CAPACITY } from "@/lib/mascot/pictures/over-capacity";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { BacklogItem } from "@/lib/stores/workspace-types";
import {
  MUST_BUDGET_MIN_SIZED,
  MUST_BUDGET_SHARE,
  settledInside,
  settledOver,
  sizeOnBacklog,
} from "@/lib/prioritization/methods/moscow";
import type { RankedRow } from "@/lib/prioritization/rank";
import { cn } from "@/lib/utils";
import { listAnd, plural } from "@/lib/charts/chart-text";
import { budgetOf, offScale, unsizedPlanned, type ToSize } from "./budget";
import {
  LIMIT_TEXT,
  bucketCounts,
  budgetLine,
  excessText,
  scalesDisagree,
  pct,
  shareText,
  typedShareText,
  unsettledText,
  unsizedMustsText,
} from "./verdict";

const NO_ITEMS: BacklogItem[] = [];

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The items named in full; past this many, "and 3 more". */
const MAX_NAMED = 5;

/** "“Card payments”, “Login” and 3 more" */
function namesOf(rows: readonly ToSize[]): string {
  const named = rows.slice(0, MAX_NAMED).map((r) => `“${shortName(r.ranked.row.title)}”`);
  const rest = rows.length - named.length;
  return listAnd(rest > 0 ? [...named, `${rest} more`] : named);
}

/**
 * Rows the budget can't count yet, by name after what's wrong with them, and
 * where they get a size on the scale the others are on: a job size in the
 * Backlog Prioritizer, or an effort through Edit.
 */
function SizeThese({
  what,
  rows,
  onBacklog,
}: {
  what: string;
  rows: readonly ToSize[];
  onBacklog: boolean;
}) {
  const one = rows.length === 1;
  return (
    <p className="text-xs text-sub">
      {what}: {namesOf(rows)}.{" "}
      {onBacklog ? (
        <>
          Give {one ? "it" : "them"} a job size in the{" "}
          <Link href="/prioritizer" className="text-accent underline-offset-2 hover:underline">
            Backlog Prioritizer
          </Link>
          .{rows.some((r) => !r.linked) && " Use Add to backlog on a row that isn't there yet."}
        </>
      ) : (
        `Use Edit on ${one ? "the row to give it" : "each row to give them"} an effort.`
      )}
    </p>
  );
}

/**
 * The Must budget bar: the Musts' share of the planned effort (Must +
 * Should + Could; Won't is out of the plan) against a marker at the ~60%
 * limit, in words as well as width. Over the limit for sure it turns to
 * the danger token and says how much Must effort to move down. It waits
 * for three planned items with a size, all on one scale (MoscowScale), and
 * names the planned items that have none or are on the other one. The share
 * counts sized items only: with only Musts unsized it reads as a floor
 * ("at least") and never as inside the limit, with only Shoulds or Coulds
 * unsized as a ceiling ("at most") and never as a move to make, and with
 * both "so far", neither; with no Must sized there's no bar at all.
 */
export function MustBudgetPanel({ rows }: { rows: readonly RankedRow[] }) {
  const items = useWorkspaceStore((s) => s.backlogItems) ?? NO_ITEMS;
  const budget = budgetOf(rows, items);
  const musts = bucketCounts(rows).must;
  const missing = unsizedPlanned(rows, items);
  const onBacklog = sizeOnBacklog(budget, missing);
  const odd = offScale(budget, rows, items);
  const share = budget.share;
  const unjudged = share !== null && musts > 0 && budget.unsizedMusts >= musts;
  const over = settledOver(budget);
  const width = share === null ? 0 : Math.min(100, Math.round(share * 100));

  return (
    <SectionCard title="Must budget" icon={Gauge}>
      <div className="space-y-3">
        {share === null ? (
          <NotEnoughData
            amr
            have={budget.sized}
            need={MUST_BUDGET_MIN_SIZED}
            unit={["planned item with an effort", "planned items with an effort"]}
            action="Size"
            what="how much of the plan the Musts take"
          />
        ) : unjudged ? (
          <p className="text-sm text-text">
            {unsizedMustsText(budget, musts)}, so the budget can&apos;t be judged: size{" "}
            {musts === 1 ? "it" : "them"} first.
          </p>
        ) : (
          <>
            <div className="flex items-center gap-3">
              {over && <AmrStill picture={AMR_OVER_CAPACITY} size="sm" decorative />}
              <p className={cn("min-w-0 text-sm", over ? "text-danger" : "text-text")}>
                {budgetLine(budget, musts)}
              </p>
            </div>
            <div className="relative h-3 rounded-full bg-muted/40">
              <div
                role="meter"
                aria-label="Musts' share of the planned effort"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(share * 100)}
                aria-valuetext={`${shareText({ ...budget, share })}, limit ${LIMIT_TEXT}`}
                className={cn(
                  "h-3 rounded-full",
                  over
                    ? "bg-danger"
                    : !settledInside(budget) ||
                        scalesDisagree(budget) ||
                        share > MUST_BUDGET_SHARE - 0.1
                      ? "bg-warning"
                      : "bg-success"
                )}
                style={{ width: `${width}%` }}
              />
              {/* The limit marker: a line at 60% across the bar. */}
              <span
                aria-hidden="true"
                className="absolute -top-1 h-5 w-0.5 bg-text"
                style={{ left: `${MUST_BUDGET_SHARE * 100}%` }}
              />
            </div>
            <p className="text-xs text-sub">
              {over
                ? excessText(budget)
                : budget.over || budget.bound === "provisional"
                  ? `${capital(shareText({ ...budget, share }))}: ${unsettledText(
                      budget,
                      budget.over ? "before moving any Musts down" : "before trusting the budget"
                    )}.`
                  : budget.bound === "lower"
                    ? `At least ${pct(share)}: ${unsizedMustsText(budget, musts)}, so the share can only rise.`
                    : scalesDisagree(budget)
                      ? "Inside the limit by job size, but over it by the efforts typed here: check the biggest Must."
                      : "Inside the limit: the Shoulds and Coulds leave room to absorb surprises."}
            </p>
          </>
        )}
        {share !== null && odd.length > 0 && (
          <SizeThese
            what={onBacklog ? "Counted in points" : "Counted by backlog job size"}
            rows={odd}
            onBacklog={onBacklog}
          />
        )}
        {share !== null && budget.scale === "jobSize" && (
          <p className="text-xs text-sub">
            Counted by the backlog&apos;s job sizes. They&apos;re relative and stop at 20, so one
            very big item can count for too little.
            {budget.typedShare !== null &&
              ` By the efforts typed here, the Musts take ${typedShareText({
                ...budget,
                typedShare: budget.typedShare,
              })}.`}
          </p>
        )}
        {missing.length > 0 && (
          <SizeThese
            what={`${plural(missing.length, "planned item has", "planned items have")} no effort`}
            rows={missing}
            onBacklog={onBacklog}
          />
        )}
      </div>
    </SectionCard>
  );
}
