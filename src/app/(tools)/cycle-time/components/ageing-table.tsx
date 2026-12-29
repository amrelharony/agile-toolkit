"use client";

/**
 * Ageing work in progress: the stories and cards in progress or in review
 * on either board, oldest first, aged like a cycle time (the start day is
 * 1). One older than the finished items' P85 is tinted: it's likely to
 * miss the service-level expectation. Two columns warn before that: how it
 * compares with finished work in its stage, and how many finished items
 * that got this old still made the expectation (lib/flow/pace). A blocked one can be raised as an
 * impediment in one step.
 */

import { VerifyStart } from "./verify-start";
import { AlertTriangle } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { Badge } from "@/components/ui/badge";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { SendToMenu } from "@/components/handoff/send-to-menu";
import { BARRIER } from "@/lib/ink/drawings/options/signs";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Impediment } from "@/lib/stores/workspace-types";
import { ageText, paceText, type AgeingItem, type ItemPace } from "@/lib/flow";
import { chanceText } from "../pace-text";
import type { HandoffLink } from "@/lib/handoffs/types";
import { cn } from "@/lib/utils";
import { AgeKey, AgeMeter, ageScale } from "./age-meter";

const STAGE_LABEL: Record<string, string> = { in_progress: "In progress", review: "Review" };
/** Where an item is, as a phrase: "is blocked (in review for 3 days)". */
const STAGE_PHRASE: Record<string, string> = { in_progress: "in progress", review: "in review" };

/** The impediment raised from a blocked item: its title, stage and age. */
export function blockedTitle(
  a: Pick<AgeingItem, "title" | "stage" | "ageDays" | "evidence">
): string {
  if (a.ageDays === null) return a.title + " is blocked (" + ageText(a) + ")";
  const age = ageText(a);
  return `${a.title} is blocked (${STAGE_PHRASE[a.stage] ?? "in progress"} for ${age})`;
}
const KIND_LABEL = { story: "Sprint board", card: "Flow board" } as const;

export const CYCLE_TIME_TOOL = "cycle-time";

/**
 * Where an item was raised as an impediment: the impediments that came
 * from it. Read from the impediments, since a story or card keeps no links
 * of its own, so "Sent · Open" survives a reload and Undo of the send.
 */
export function impedimentLinks(impediments: readonly Impediment[], itemId: string): HandoffLink[] {
  return impediments
    .filter((i) => i.sourceRef?.tool === CYCLE_TIME_TOOL && i.sourceRef.id === itemId)
    .map((i) => ({ route: "impediment", targetId: i.id, at: i.raisedAt }));
}

export function AgeingTable({
  items,
  sleDays,
  medianDays,
  goalDays,
  paces,
  preview,
}: {
  items: AgeingItem[];
  /** The SLE the ages are checked against (the P85), once it may be quoted. */
  sleDays: number | null;
  /** The finished items' median, once it may be quoted: a mark to see the ages by. */
  medianDays: number | null;
  /** The days each item is hoped to finish within: the target set, else the SLE. */
  goalDays: number | null;
  /** Each item's pace, by `kind:id`. */
  paces: ReadonlyMap<string, ItemPace>;
  /** Example items can't be sent anywhere. */
  preview: boolean;
}) {
  const impediments = useWorkspaceStore((s) => s.impediments) ?? [];
  const paceOf = (a: AgeingItem) => paces.get(`${a.kind}:${a.id}`);
  const anyStage = items.some((a) => paceOf(a)?.stage);
  const anyChance = items.some((a) => paceOf(a)?.chance);
  const marks = { p50: medianDays, p85: sleDays, goal: goalDays };
  const scale = ageScale(
    items.flatMap((a) => (a.ageDays === null ? [] : [a.ageDays])),
    marks
  );
  const columns: DataTableColumn<AgeingItem>[] = [
    {
      key: "title",
      header: "Item",
      primary: true,
      cell: (a) => (
        <span className="flex flex-wrap items-center gap-2">
          <span
            // A long link breaks, so the other columns stay in view beside it.
            className={cn(
              "min-w-[10rem] print:!min-w-0 text-sm [overflow-wrap:anywhere]",
              a.overP85 ? "font-medium text-warning" : "text-text"
            )}
          >
            {a.title}
          </span>
          {a.blocked && (
            <Badge variant="outline" className="gap-1 border-danger/40 text-xs text-danger">
              <InkArt drawing={BARRIER} still className="h-5 w-5" />
              Blocked
            </Badge>
          )}
        </span>
      ),
    },
    { key: "stage", header: "Stage", cell: (a) => STAGE_LABEL[a.stage] ?? a.stage },
    { key: "board", header: "Board", hiddenBelow: "lg", cell: (a) => KIND_LABEL[a.kind] },
    {
      key: "owner",
      header: "Owner",
      cell: (a) =>
        a.owner ? (
          <span className="block min-w-[6rem] [overflow-wrap:anywhere] print:min-w-0">
            {a.owner}
          </span>
        ) : (
          <span className="text-sub">—</span>
        ),
    },
    {
      key: "age",
      header: "Age",
      align: "right",
      sortValue: (a) => a.ageDays ?? -1,
      cell: (a) =>
        a.ageDays === null ? (
          <div className="text-left text-sm text-sub">
            {ageText(a)}
            {!preview && <VerifyStart item={a} />}
          </div>
        ) : (
          <span className="block md:w-28 print:w-20">
            <span
              className={cn("font-data", a.overP85 ? "font-semibold text-warning" : "text-text")}
            >
              {a.overP85 && (
                <AlertTriangle className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
              )}
              {ageText(a)}
              {a.overP85 && sleDays !== null && (
                <span className="sr-only">, older than the {sleDays}-day SLE</span>
              )}
            </span>
            <AgeMeter days={a.ageDays} over={a.overP85 === true} scale={scale} marks={marks} />
          </span>
        ),
    },
    ...(anyStage
      ? [
          {
            key: "pace",
            header: "Pace in this stage",
            cell: (a: AgeingItem) => {
              const stage = paceOf(a)?.stage ?? null;
              return (
                <span
                  className={cn("text-sm", stage?.band === "behind" ? "text-warning" : "text-sub")}
                >
                  {paceText(stage) ?? "—"}
                </span>
              );
            },
          },
        ]
      : []),
    ...(anyChance && goalDays !== null
      ? [
          {
            key: "chance",
            header: `Finish within ${goalDays === 1 ? "1 day" : `${goalDays} days`}?`,
            cell: (a: AgeingItem) => (
              <span className="text-sm text-text">{chanceText(paceOf(a))}</span>
            ),
          },
        ]
      : []),
    {
      key: "send",
      header: <span className="sr-only">Send</span>,
      sortLabel: "Send",
      align: "right",
      cell: (a) =>
        a.blocked && !preview ? (
          <SendToMenu
            routes={["impediment"]}
            item={{
              title: blockedTitle(a),
              ...(a.owner ? { owner: a.owner, raisedBy: a.owner } : {}),
              sourceRef: { tool: CYCLE_TIME_TOOL, id: a.id },
            }}
            sentTo={impedimentLinks(impediments, a.id)}
            getLinks={() => impedimentLinks(useWorkspaceStore.getState().impediments ?? [], a.id)}
            // The links are read back from the impediments, so there is nothing to store.
            onLinksChange={() => undefined}
          />
        ) : null,
    },
  ];
  return (
    <>
      <AgeKey marks={marks} />
      <DataTable
        className="print:[&_td]:!px-1 print:[&_th]:!px-1 print:[&_td]:!whitespace-normal print:[&_td]:[overflow-wrap:anywhere] print:[&_th:first-child]:w-1/5 print:[&_th:nth-last-child(2)]:w-[17%] print:[&_th:nth-last-child(3)]:w-[17%]"
        columns={columns}
        rows={items}
        rowKey={(a) => `${a.kind}:${a.id}`}
      />
    </>
  );
}
