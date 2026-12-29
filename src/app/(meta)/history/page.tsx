"use client";

import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Search, Download, Sparkles, Calendar } from "lucide-react";
import { DayHeading, byDay } from "@/components/history/days";
import { InkArt } from "@/components/ink/ink-art";
import { ToneIcon } from "@/components/ink/tone-icon";
import { AmrStill } from "@/components/shared/amr-still";
import { useHistory } from "@/lib/history/use-history";
import { useHistoryStore } from "@/lib/history/history-store";
import { useAuth } from "@/lib/auth/auth-provider";
import { getSectionForTool } from "@/lib/constants/sections";
import { tools as ALL_TOOLS } from "@/lib/constants/tools";
import { formatActionLabel } from "@/lib/history/event-actions";
import {
  exportEventsAsCSV,
  exportEventsAsJSON,
  exportEventsAsMarkdown,
} from "@/lib/history/export";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { savedTime } from "@/lib/utils/formatters";
import type { HistoryEvent } from "@/lib/history/types";
import { hourglassArt } from "@/lib/ink/drawings/pages/hourglass";
import { SECTION_TONE } from "@/lib/ink/drawings/section-tone";
import { AMR_NO_MATCH_FILTER } from "@/lib/mascot/pictures/no-match-filter";
import { AMR_NOTHING_YET } from "@/lib/mascot/pictures/nothing-yet";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";

const RANGE_PRESETS = [
  { id: "7d", label: "7 days", days: 7 },
  { id: "30d", label: "30 days", days: 30 },
  { id: "90d", label: "90 days", days: 90 },
  { id: "all", label: "All", days: null },
] as const;

type RangeId = (typeof RANGE_PRESETS)[number]["id"];

const TOOL_NAMES = new Map(ALL_TOOLS.map((t) => [t.id, t.name]));
const toolName = (toolId: string) => TOOL_NAMES.get(toolId) ?? toolId;
const TOOL_ICONS = new Map(ALL_TOOLS.map((t) => [t.id, t.icon]));

/** The tool's own icon on its section's wash, as its card wears it on the home page. */
function ToolMark({ toolId }: { toolId: string }) {
  const Icon = TOOL_ICONS.get(toolId);
  const tone = SECTION_TONE[getSectionForTool(toolId)?.id ?? ""];
  if (!Icon) return null;
  return (
    <ToneIcon tone={tone ?? "accent"} seedKey={toolId} className="h-8 w-8">
      <Icon className="h-4 w-4" aria-hidden="true" />
    </ToneIcon>
  );
}

function timeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  // Not below 0: a clock that ran fast leaves events a little ahead of now.
  const sec = Math.max(0, Math.round(diffMs / 1000));
  if (sec < 60) return `${sec}s ago`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.round(hr / 24);
  return `${day}d ago`;
}

export default function HistoryPage() {
  const { status } = useAuth();
  const syncStatus = useHistoryStore((s) => s.syncStatus);
  const lastSyncAt = useHistoryStore((s) => s.lastSyncAt);
  const hasAnyEvents = useHistoryStore((s) => s.events.length > 0);

  const [rangeId, setRangeId] = useState<RangeId>("30d");
  const [toolFilter, setToolFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [milestonesOnly, setMilestonesOnly] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [page, setPage] = useState(0);

  const since = useMemo(() => {
    const preset = RANGE_PRESETS.find((p) => p.id === rangeId);
    if (!preset || preset.days === null) return undefined;
    const d = new Date();
    d.setDate(d.getDate() - preset.days);
    return d.toISOString();
  }, [rangeId]);

  const { events: rawEvents, total } = useHistory({
    toolId: toolFilter === "all" ? undefined : toolFilter,
    since,
    milestonesOnly,
  });

  const filtered = useMemo(() => {
    // Trimmed: a phone's keyboard adds a space after a word it completes.
    const q = search.trim().toLowerCase();
    if (!q) return rawEvents;
    return rawEvents.filter(
      (e) =>
        // The words a row shows, then the ids behind them.
        formatActionLabel(e.action).toLowerCase().includes(q) ||
        toolName(e.toolId).toLowerCase().includes(q) ||
        e.action.toLowerCase().includes(q) ||
        e.toolId.toLowerCase().includes(q) ||
        JSON.stringify(e.payload).toLowerCase().includes(q)
    );
  }, [rawEvents, search]);

  // A day can go on over the page's end: its heading counts all of it.
  const dayCounts = useMemo(
    () => new Map(byDay(filtered).map(([day, events]) => [day, events.length])),
    [filtered]
  );

  const PAGE_SIZE = 50;
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  // Slice with the CLAMPED page, not the raw one. When `filtered` shrinks
  // without user input — the nightly `purge_old_history_events` cron trimming
  // >90-day rows while the user sits on page 3 — the footer clamped to "Page
  // 2 of 2" but the list still sliced at [100,150) and rendered empty.
  const safePage = Math.min(page, pageCount - 1);
  const visible = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: "easeOut" }}
      className="container-meta"
    >
      {/* Header */}
      <div className="panel ink-host mb-4 sm:mb-6 flex items-start justify-between gap-3 flex-wrap px-4 py-4 sm:px-6 sm:py-5">
        <div className="flex items-start gap-3 sm:gap-4">
          <InkArt
            drawing={hourglassArt}
            boil
            rich
            className="h-14 w-14 shrink-0 sm:h-[5.5rem] sm:w-[5.5rem]"
          />
          <div>
            <h1 className="text-fluid-h2 font-display font-bold text-text leading-tight">
              History
            </h1>
            <p className="text-fluid-body text-sub mt-1">
              Every meaningful action, across every tool — searchable, filterable, exportable.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs">
          {status === "authenticated" ? (
            <Badge variant={syncStatus === "error" ? "destructive" : "secondary"} className="gap-1">
              <Sparkles className="w-3 h-3" aria-hidden="true" />
              {syncStatus === "syncing"
                ? "Syncing…"
                : syncStatus === "error"
                  ? "Sync error"
                  : `Synced${lastSyncAt ? ` • ${timeAgo(lastSyncAt)}` : ""}`}
            </Badge>
          ) : status !== "loading" ? (
            // Visitors (and an owner whose check hasn't completed): nothing
            // leaves the browser, so offer the backup right here.
            <>
              <Badge variant="outline">Saved in this browser only</Badge>
              <Button
                variant="outline"
                size="sm"
                className="h-7 gap-1.5 text-xs"
                onClick={() => exportEventsAsJSON(useHistoryStore.getState().events)}
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Export JSON
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {/* Filters bar */}
      <div className="bg-[var(--card)] border border-border rounded-lg p-3 sm:p-4 mb-4 flex flex-wrap items-center gap-3">
        {/* The search takes a row of its own when less than 19rem is left for it. */}
        {/* Disabled until hydration: text typed earlier would be lost. */}
        <ReadyFieldset className="min-w-0 flex-1 basis-[19rem]">
          <div className="relative">
            <Search
              className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-sub pointer-events-none"
              aria-hidden="true"
            />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              placeholder="Search action, payload, tool…"
              className="pl-9 bg-surface-deep"
              aria-label="Search history"
            />
          </div>
        </ReadyFieldset>

        <Select
          value={toolFilter}
          onValueChange={(v) => {
            setToolFilter(v);
            setPage(0);
          }}
        >
          <SelectTrigger
            aria-label="Filter by tool"
            className="w-full sm:w-60 lg:w-72 bg-surface-deep"
          >
            <SelectValue placeholder="All tools" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All tools</SelectItem>
            {/* Reading entries (the comic) and VIP tools never record history. */}
            {ALL_TOOLS.filter((t) => t.kind !== "reading" && t.access !== "vip").map((t) => (
              <SelectItem key={t.id} value={t.id}>
                {t.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-sub cursor-pointer">
            <Switch
              checked={milestonesOnly}
              onCheckedChange={(v) => {
                setMilestonesOnly(v);
                setPage(0);
              }}
            />
            <span>Milestones</span>
          </label>
        </div>
      </div>

      {/* Range presets + count + export */}
      <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
        <div role="group" aria-label="Date range" className="flex items-center gap-1 flex-wrap">
          <Calendar className="w-3.5 h-3.5 text-sub mr-1" aria-hidden="true" />
          {RANGE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setRangeId(p.id);
                setPage(0);
              }}
              aria-pressed={rangeId === p.id}
              className={cn(
                "min-touch-coarse px-2.5 py-1 text-xs rounded-md transition-colors",
                rangeId === p.id
                  ? "bg-accent/15 text-accent border border-accent/30"
                  : "text-sub border border-transparent hover:bg-accent/5"
              )}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-sub">
            {total === 0
              ? "0 events"
              : `${filtered.length} / ${total} ${total === 1 ? "event" : "events"}`}
          </span>
          {/* A menu, not a Select: a Select remembers its last pick and
              ignores the same one, so a second JSON never downloaded. */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                aria-label="Export events"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Export
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => exportEventsAsJSON(filtered)}>
                JSON
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => exportEventsAsCSV(filtered)}>CSV</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => exportEventsAsMarkdown(filtered)}>
                Markdown
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Results list */}
      <div className="bg-[var(--card)] border border-border rounded-lg overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState hasAnyEvents={total > 0 || hasAnyEvents} />
        ) : (
          <>
            <ScrollArea className="max-h-[60vh]">
              {byDay(visible).map(([day, dayEvents]) => (
                <section
                  key={day}
                  aria-labelledby={`history-day-${day}`}
                  className="border-t border-border pb-2 first:border-t-0"
                >
                  <div className="px-3.5 pb-1 pt-4">
                    <DayHeading
                      at={dayEvents[0].occurredAt}
                      count={dayCounts.get(day) ?? dayEvents.length}
                      id={`history-day-${day}`}
                    />
                  </div>
                  <ul>
                    {dayEvents.map((event) => (
                      <EventRow
                        key={event.clientEventId}
                        event={event}
                        expanded={expanded === event.clientEventId}
                        onToggle={() =>
                          setExpanded(expanded === event.clientEventId ? null : event.clientEventId)
                        }
                        toolName={toolName(event.toolId)}
                      />
                    ))}
                  </ul>
                </section>
              ))}
            </ScrollArea>
            {pageCount > 1 && (
              <div className="flex items-center justify-between px-4 py-3 border-t border-border text-xs text-sub">
                <span>
                  Page {safePage + 1} of {pageCount}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={safePage === 0}
                    onClick={() => setPage(safePage - 1)}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={safePage >= pageCount - 1}
                    onClick={() => setPage(safePage + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </motion.div>
  );
}

function EmptyState({ hasAnyEvents }: { hasAnyEvents: boolean }) {
  return (
    <div className="p-12 text-center text-sub">
      <AmrStill
        picture={hasAnyEvents ? AMR_NO_MATCH_FILTER : AMR_NOTHING_YET}
        decorative
        className="mx-auto mb-3"
      />
      {hasAnyEvents ? (
        <>
          <p className="text-sm font-medium text-text">No matches</p>
          <p className="text-xs mt-1">Try clearing filters or a wider date range.</p>
        </>
      ) : (
        <>
          <p className="text-sm font-medium text-text">Nothing here yet</p>
          <p className="text-xs mt-1">Open any tool — actions are recorded automatically.</p>
        </>
      )}
    </div>
  );
}

/** A stretch of the thread: it takes what height the row leaves it. */
function Thread({ className }: { className?: string }) {
  return (
    <span
      className={cn("min-h-2 w-0 flex-1 border-l-2 border-dotted border-sub/70", className)}
      aria-hidden="true"
    />
  );
}

interface EventRowProps {
  event: HistoryEvent;
  toolName: string;
  expanded: boolean;
  onToggle: () => void;
}

function EventRow({ event, toolName, expanded, onToggle }: EventRowProps) {
  const payloadId = `history-payload-${event.clientEventId}`;
  return (
    // The payload sits beside the toggle, not inside it: inside the button
    // the whole JSON dump became part of the button's accessible name.
    <li className={cn("group/event", expanded && "bg-accent/5")}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        aria-controls={expanded ? payloadId : undefined}
        className={cn(
          "block w-full text-left px-4 pt-3 transition-colors",
          expanded ? "pb-0" : "pb-3",
          // Inset ring: the list scrolls inside an overflow container that
          // would clip the global offset outline at its edges.
          "hover:bg-accent/5 focus-visible:bg-accent/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
        )}
      >
        <div className="flex items-center gap-3">
          {/* A thread runs down the day, from one tool's mark to the next. */}
          <span
            className={cn("-mt-3 flex flex-col items-center self-stretch", !expanded && "-mb-3")}
          >
            <Thread className="group-first/event:invisible" />
            <ToolMark toolId={event.toolId} />
            <Thread className="group-last/event:invisible" />
          </span>
          <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
              <Badge variant="outline" className="text-xs max-w-full break-words">
                {toolName}
              </Badge>
              <span className="min-w-0 break-words text-sm font-medium text-text">
                {formatActionLabel(event.action)}
              </span>
              {event.isMilestone && (
                <Badge variant="secondary" className="text-xs px-1 py-0 shrink-0">
                  milestone
                </Badge>
              )}
              {event.syncedAt && (
                <Sparkles
                  className="w-3 h-3 text-accent shrink-0"
                  role="img"
                  aria-label="Synced to cloud"
                />
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="hidden sm:inline text-xs text-sub font-mono">
                {savedTime(event.occurredAt)}
              </span>
              <span className="text-xs text-sub">{timeAgo(event.occurredAt)}</span>
            </div>
          </div>
        </div>
      </button>
      {expanded && (
        <div id={payloadId} className="flex gap-3 px-4">
          <span className="flex w-8 shrink-0 flex-col items-center">
            <Thread className="group-last/event:invisible" />
          </span>
          <pre className="mb-3 mt-2 min-w-0 flex-1 text-xs bg-surface-deep border border-border rounded p-2 overflow-x-auto font-mono leading-tight whitespace-pre-wrap break-all">
            {JSON.stringify(event.payload, null, 2)}
          </pre>
        </div>
      )}
    </li>
  );
}
