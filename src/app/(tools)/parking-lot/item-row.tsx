"use client";

import { useEffect, useRef, useState } from "react";
import Link from "@/components/motion/transition-link";
import { Check, CircleSlash, Pencil, RotateCcw, Send, Trash2 } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { personPaint } from "@/components/ink/person-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { PersonPicker } from "@/components/team/person-picker";
import { cn } from "@/lib/utils";
import { getHandoffRoute, liveLink } from "@/lib/handoffs/registry";
import { nib } from "@/lib/ink/draft";
import { carIn } from "@/lib/ink/drawings/options/parking-lot";
import { TOOL_TEXT_MAX, type HandoffLink, type ParkingLotItem } from "@/lib/stores/workspace-types";
import {
  PARKING_ROUTES,
  ROUTE_PLACE,
  STATUS_LABEL,
  isParkingRoute,
  parkedWhen,
  validateParkingDraft,
  type ParkingDraft,
  type ParkingField,
  type ParkingRoute,
  type ParkingValues,
} from "@/lib/parking-lot/model";

/** The menu's names for the routes. */
export const ROUTE_MENU_LABEL: Readonly<Record<ParkingRoute, string>> = {
  "backlog-story": "Backlog story",
  impediment: "Impediment",
  "retro-action": "Retro action",
};

/** The stamp a decided point carries; an open one keeps a plain badge. */
const STAMP: Record<Exclude<ParkingLotItem["status"], "open">, string> = {
  discussed: "text-text",
  sent: "text-success",
  dropped: "text-sub",
};

/** One slanted line of the car park, along the top of its bay. */
const BAY_LINE = nib("M5 20Q40 12 83 3", 2, 4);

/** An open point's place in the car park: a bay, and a car in the paint of whoever raised it. */
function Bay({ raisedBy }: { raisedBy?: string }) {
  return (
    <span
      className="pointer-events-none relative block sm:row-span-2 print:hidden"
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 88 22"
        className="absolute inset-x-0 top-2 h-auto w-full text-sub"
        focusable="false"
        data-bay=""
      >
        <path className="ink-fill-sub" d={BAY_LINE} />
      </svg>
      <span className="absolute left-1/2 top-5 block h-12 w-12 -translate-x-1/2 -rotate-12 sm:top-6 sm:h-14 sm:w-14">
        {/* Nobody named: a car without paint. */}
        <InkArt
          drawing={carIn(raisedBy ? personPaint(raisedBy) : "paper")}
          still
          rich
          className="h-full w-full"
        />
      </span>
    </span>
  );
}

/** A point's words, short enough for a button's name. */
export function shortText(text: string, max = 40): string {
  const t = text.trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/** Whether any item the point was sent to still exists (a sent point with none can be reopened). */
export function hasLiveSend(item: Pick<ParkingLotItem, "sentTo">): boolean {
  return (item.sentTo ?? []).some(
    (l) => isParkingRoute(l.route) && Boolean(liveLink(item.sentTo, l.route))
  );
}

/** Where a point went, one line per route: a link to it while it lives there. */
export function SentLinks({
  links,
  name,
}: {
  links: readonly HandoffLink[] | undefined;
  /** The point's words, short, so each row's link says which point it opens. */
  name: string;
}) {
  const sent = (links ?? []).filter((l) => isParkingRoute(l.route));
  if (sent.length === 0) return null;
  return (
    <ul className="mt-1 space-y-0.5 text-xs text-sub">
      {sent.map((link) => {
        const route = getHandoffRoute(link.route);
        const live = route.exists(link.targetId);
        const done = live && route.isDone?.(link.targetId);
        const place = ROUTE_PLACE[link.route as ParkingRoute];
        return (
          <li key={`${link.route}:${link.targetId}`}>
            {live ? (
              <>
                Sent to {place}
                {done ? " (done there)" : ""} ·{" "}
                <Link
                  href={route.targetHref(link.targetId)}
                  aria-label={`Open on ${place}: ${name}`}
                  className="min-touch-coarse inline-flex items-center justify-center text-accent underline-offset-2 hover:underline"
                >
                  Open
                </Link>
              </>
            ) : (
              <>Sent to {place}, since removed there</>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** "Send to…": the three routes, each a link to the item once it was sent there. */
export function SendMenu({
  item,
  disabledReason,
  onSend,
}: {
  item: ParkingLotItem;
  /** Why this point can't be sent (an example point), or null. */
  disabledReason: string | null;
  onSend: (item: ParkingLotItem, route: ParkingRoute) => void;
}) {
  const sent = hasLiveSend(item);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          // A disabled button shows no tooltip: the example's notice says why.
          disabled={Boolean(disabledReason)}
          // Rows repeat this button: its name says which point, after the visible text.
          aria-label={`Send to… ${shortText(item.text)}${sent ? " (sent)" : ""}`}
          className="gap-1.5 text-sub hover:text-accent"
        >
          {sent ? (
            <Check className="text-success" aria-hidden="true" />
          ) : (
            <Send aria-hidden="true" />
          )}
          Send to…
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel className="text-xs font-medium text-sub">Send to</DropdownMenuLabel>
        {PARKING_ROUTES.map((routeId) => {
          const route = getHandoffRoute(routeId);
          const link = liveLink(item.sentTo, routeId);
          if (link) {
            return (
              <DropdownMenuItem key={routeId} asChild>
                <Link href={route.targetHref(link.targetId)}>
                  <span className="flex-1">{ROUTE_MENU_LABEL[routeId]}</span>
                  <span className="text-xs text-success">Sent · Open</span>
                </Link>
              </DropdownMenuItem>
            );
          }
          return (
            <DropdownMenuItem key={routeId} onSelect={() => onSend(item, routeId)}>
              {ROUTE_MENU_LABEL[routeId]}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The point's edit form, in place of its text: the same checks as parking it. */
function EditForm({
  item,
  onSave,
  onCancel,
  offerAddToRoster,
}: {
  item: ParkingLotItem;
  onSave: (opened: ParkingLotItem, values: ParkingValues) => void;
  onCancel: () => void;
  offerAddToRoster: boolean;
}) {
  const [opened] = useState(item);
  const form = useItemForm<ParkingDraft, ParkingValues, ParkingField>({
    initial: () => ({
      text: opened.text,
      meeting: opened.meeting ?? "",
      raisedBy: opened.raisedBy ?? "",
    }),
    validate: validateParkingDraft,
    onSave: (values) => onSave(opened, values),
    resetOnSave: false,
  });
  const { draft, update, errors } = form;
  // The form opens on a click of Edit: start where the words are.
  const textRef = useRef<HTMLInputElement>(null);
  useEffect(() => textRef.current?.focus(), []);
  return (
    <ItemForm form={form} submitLabel="Save" onCancel={onCancel}>
      <Field label="Point" error={errors.text} required>
        {(props) => (
          <Input
            {...props}
            ref={textRef}
            value={draft.text}
            maxLength={TOOL_TEXT_MAX.text}
            autoComplete="off"
            onChange={(e) => update({ text: e.target.value })}
          />
        )}
      </Field>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Meeting" error={errors.meeting}>
          {(props) => (
            <Input
              {...props}
              value={draft.meeting}
              maxLength={TOOL_TEXT_MAX.short}
              autoComplete="off"
              onChange={(e) => update({ meeting: e.target.value })}
            />
          )}
        </Field>
        <PersonPicker
          label="Raised by"
          value={draft.raisedBy}
          onChange={(raisedBy) => update({ raisedBy })}
          error={errors.raisedBy}
          offerAddToRoster={offerAddToRoster}
        />
      </div>
    </ItemForm>
  );
}

export interface ParkingRowProps {
  item: ParkingLotItem;
  now: Date;
  editing: boolean;
  /** Why it can't be sent (an example point), or null. */
  sendBlocked: string | null;
  offerAddToRoster: boolean;
  onDiscussed: (item: ParkingLotItem) => void;
  onDrop: (item: ParkingLotItem) => void;
  onReopen: (item: ParkingLotItem) => void;
  onSend: (item: ParkingLotItem, route: ParkingRoute) => void;
  onEdit: (item: ParkingLotItem | null) => void;
  /** `opened` is the point as it was when its editor opened. */
  onSave: (opened: ParkingLotItem, values: ParkingValues) => void;
  onDelete: (item: ParkingLotItem) => void;
}

/**
 * One parked point: its words and status, where and by whom it was raised,
 * where it was sent, and what can be done with it. An open point can be
 * marked discussed, sent on or dropped; a discussed or dropped one opened
 * again, and so can a sent one whose items were all removed there (or it
 * is dropped). Every row can be edited in place or deleted (with Undo).
 */
export function ParkingRow({
  item,
  now,
  editing,
  sendBlocked,
  offerAddToRoster,
  onDiscussed,
  onDrop,
  onReopen,
  onSend,
  onEdit,
  onSave,
  onDelete,
}: ParkingRowProps) {
  const name = shortText(item.text);
  // A sent point whose every item was removed there is decided by nothing:
  // it can be dropped or opened again, as Amr's set_status allows.
  const parked = item.status === "open" && !editing;
  const sentGone = item.status === "sent" && !hasLiveSend(item);
  const meta = [
    item.meeting,
    item.raisedBy ? `raised by ${item.raisedBy}` : null,
    parkedWhen(item, now),
  ].filter(Boolean);
  return (
    <li
      id={`parking-${item.id}`}
      className={cn(
        item.status === "open"
          ? // The lines between bays run on under the words.
            "border-t border-border p-3 first:border-t-0"
          : "rounded-lg border border-border bg-card p-3",
        parked &&
          "grid min-h-28 grid-cols-[4rem_minmax(0,1fr)] gap-x-3 py-0 pl-0 pr-3 sm:grid-cols-[5.5rem_minmax(0,1fr)] sm:gap-x-4 print:block print:min-h-0 print:p-3"
      )}
    >
      {parked && <Bay raisedBy={item.raisedBy} />}
      {editing ? (
        <EditForm
          item={item}
          offerAddToRoster={offerAddToRoster}
          onSave={onSave}
          onCancel={() => onEdit(null)}
        />
      ) : (
        <>
          {/* On a phone the buttons go under the car: a short point still leaves it its room. */}
          <div
            className={cn("min-w-0", parked && "min-h-20 pt-3 sm:min-h-0 print:min-h-0 print:pt-0")}
          >
            <div className="flex min-w-0 items-start justify-between gap-2">
              <p
                data-parking-text={item.id}
                tabIndex={-1}
                className={cn(
                  "min-w-0 break-words rounded-sm text-sm text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  item.status === "dropped" && "text-sub line-through"
                )}
              >
                {item.text}
              </p>
              {item.status === "open" ? (
                <Badge variant="outline" className="shrink-0 border-accent/40 text-text">
                  {STATUS_LABEL[item.status]}
                </Badge>
              ) : (
                <span className={cn("ink-stamp -my-0.5", STAMP[item.status])}>
                  {STATUS_LABEL[item.status]}
                </span>
              )}
            </div>
            {meta.length > 0 && (
              <p className="mt-1 break-words text-xs text-sub">{meta.join(" · ")}</p>
            )}
            <SentLinks links={item.sentTo} name={name} />
          </div>
          <div
            className={cn(
              "mt-2 flex flex-wrap items-center gap-1",
              parked && "col-span-2 -mr-2 self-start pb-3 pl-1 sm:col-span-1 sm:col-start-2 sm:pl-0"
            )}
          >
            {item.status === "open" && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="gap-1.5"
                aria-label={`Discussed: ${name}`}
                onClick={() => onDiscussed(item)}
              >
                <Check aria-hidden="true" />
                Discussed
              </Button>
            )}
            <SendMenu item={item} disabledReason={sendBlocked} onSend={onSend} />
            {(item.status === "open" || sentGone) && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="gap-1.5"
                aria-label={`Drop: ${name}`}
                onClick={() => onDrop(item)}
              >
                <CircleSlash aria-hidden="true" />
                Drop
              </Button>
            )}
            {(item.status === "discussed" || item.status === "dropped" || sentGone) && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="gap-1.5"
                aria-label={`Reopen: ${name}`}
                onClick={() => onReopen(item)}
              >
                <RotateCcw aria-hidden="true" />
                Reopen
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="gap-1.5"
              aria-label={`Edit: ${name}`}
              onClick={() => onEdit(item)}
            >
              <Pencil aria-hidden="true" />
              Edit
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="gap-1.5 text-sub hover:text-danger"
              aria-label={`Delete: ${name}`}
              onClick={() => onDelete(item)}
            >
              <Trash2 aria-hidden="true" />
              Delete
            </Button>
          </div>
        </>
      )}
    </li>
  );
}
