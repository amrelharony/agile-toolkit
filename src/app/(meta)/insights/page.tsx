"use client";

import { useMemo } from "react";
import { motion } from "framer-motion";
import { Bar, BarChart, CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from "recharts";
import { Legend } from "@/components/charts/chart-legend";
import {
  asDrawn,
  baseAxis,
  chartTheme,
  nameTooltipStyle,
  valueAxis,
} from "@/components/charts/chart-theme";
import { BarValues, barMark, columnMark, dotMark } from "@/components/charts/marks";
import { useNameAxis } from "@/components/charts/name-axis";
import { ruledColumns, ruledRows } from "@/components/charts/ruled-grid";
import { useChartMotion } from "@/components/charts/use-chart-motion";
import { ChartCard } from "@/components/shared/chart-card";
import { SectionCard } from "@/components/shared/section-card";
import {
  Calendar,
  CalendarDays,
  Flame,
  ListOrdered,
  Sparkles,
  Target,
  TrendingUp,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import { HeadingIcon, turnOf } from "@/components/ink/heading-icon";
import { InkArt } from "@/components/ink/ink-art";
import { FLAG_PLANTED, FLAME, TALLY_SLIP } from "@/lib/ink/drawings/options/signs";
import type { InkDrawing } from "@/lib/ink/types";
import { ToolPicture } from "@/components/ink/tool-picture";
import { AmrStill } from "@/components/shared/amr-still";
import { useHistory } from "@/lib/history/use-history";
import { tools as ALL_TOOLS } from "@/lib/constants/tools";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { generateHistoryInsightPrompts } from "@/lib/ai-prompts/history-insights";
import { useAuth } from "@/lib/auth/auth-provider";
import { useOwnerState } from "@/lib/auth/use-is-owner";
import { cn } from "@/lib/utils";
import { lightbulbArt } from "@/lib/ink/drawings/pages/lightbulb";
import { todayLocalISO } from "@/lib/utils/formatters";
import { addDays } from "@/lib/flow/days";
import { AMR_NOTHING_YET } from "@/lib/mascot/pictures/nothing-yet";

const HEATMAP_DAYS = 35;
const ACCENT = "var(--chart-1)";

/**
 * The heatmap's paint, from a day with nothing to the busiest quarter: flat
 * steps, each with a number in ink or in paper that reads on it in every theme.
 */
const HEAT_STEPS = [
  { share: 0, text: "text-sub" },
  { share: 12, text: "text-text" },
  { share: 27, text: "text-text" },
  { share: 45, text: "text-text" },
  { share: 100, text: "text-bg" },
] as const;
const heatPaint = (step: number) =>
  `color-mix(in srgb, ${ACCENT} ${HEAT_STEPS[step].share}%, var(--card))`;

/** The reader's own day (local time), so an evening's work counts on that evening. */
function dayKey(d: Date): string {
  return todayLocalISO(d);
}

function generateDayKeys(daysBack: number): string[] {
  const keys: string[] = [];
  const today = new Date();
  for (let i = daysBack - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    keys.push(dayKey(d));
  }
  return keys;
}

export default function InsightsPage() {
  const chartMotion = useChartMotion();
  const { profile } = useAuth();
  const { isOwner, visitor } = useOwnerState();
  const { events } = useHistory({ limit: 5000 });
  // A signed-in owner's history syncs from every browser on the account
  // (HistorySyncProvider); a visitor's stays in this one. While auth is
  // loading, or an owner's session awaits its re-check (and may already
  // hold events from other browsers), it names neither.
  const where = isOwner
    ? " on your account, from every browser you've signed in on"
    : visitor
      ? " in this browser"
      : "";

  const stats = useMemo(() => {
    const total = events.length;
    const milestones = events.filter((e) => e.isMilestone).length;

    // Counts for every day with an event; the charts and the heatmap each
    // take their own last days from it.
    const countsByDay = new Map<string, number>();
    for (const e of events) {
      const at = new Date(e.occurredAt);
      if (Number.isNaN(at.getTime())) continue;
      const k = dayKey(at);
      countsByDay.set(k, (countsByDay.get(k) ?? 0) + 1);
    }
    const dailySeries = generateDayKeys(30).map((day) => {
      // The week that ends on this day, reaching back before the chart's first.
      let week = 0;
      for (let back = 0; back < 7; back++) week += countsByDay.get(addDays(day, -back) ?? "") ?? 0;
      return {
        day: day.slice(5),
        events: countsByDay.get(day) ?? 0,
        average: Math.round((week / 7) * 10) / 10,
      };
    });
    const mostADay = Math.max(...dailySeries.map((d) => d.events));

    // Tool usage tally
    const toolCounts = new Map<string, number>();
    for (const e of events) toolCounts.set(e.toolId, (toolCounts.get(e.toolId) ?? 0) + 1);
    const toolSeries = Array.from(toolCounts.entries())
      .map(([toolId, count]) => ({
        toolId,
        name: ALL_TOOLS.find((t) => t.id === toolId)?.name ?? toolId,
        events: count,
      }))
      .sort((a, b) => b.events - a.events)
      .slice(0, 8);

    const busiestTool = toolSeries[0]?.name ?? "—";
    const busiest = ALL_TOOLS.find((t) => t.id === toolSeries[0]?.toolId);

    // Streak: longest run of consecutive days with at least one event, over
    // everything kept, as the total beside it.
    let bestStreak = 0;
    let curStreak = 0;
    let lastDay: string | undefined;
    for (const k of Array.from(countsByDay.keys()).sort()) {
      curStreak = addDays(lastDay, 1) === k ? curStreak + 1 : 1;
      if (curStreak > bestStreak) bestStreak = curStreak;
      lastDay = k;
    }

    // Heatmap (35 days × 1) — value buckets for cell colour
    const heatmapKeys = generateDayKeys(HEATMAP_DAYS);
    const heatmap = heatmapKeys.map((day) => ({
      day,
      count: countsByDay.get(day) ?? 0,
    }));
    const maxHeat = Math.max(1, ...heatmap.map((h) => h.count));
    const hottest = heatmap.reduce((a, b) => (b.count >= a.count ? b : a));

    return {
      total,
      milestones,
      busiestTool,
      busiest,
      bestStreak,
      dailySeries,
      peakDay: dailySeries.findIndex((d) => d.events === mostADay),
      toolSeries,
      heatmap,
      maxHeat,
      hottest,
    };
  }, [events]);
  const toolAxis = useNameAxis(stats.toolSeries.map((t) => t.name));

  const aiConfig = useMemo(() => generateHistoryInsightPrompts(events), [events]);

  const greeting = profile?.display_name ? `${profile.display_name.split(" ")[0]}'s` : "Your";

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: "easeOut" }}
      className="container-meta"
    >
      {/* Header */}
      <div className="panel ink-host mb-6 flex items-start justify-between gap-3 flex-wrap px-4 py-4 sm:px-6 sm:py-5">
        <div className="flex min-w-0 flex-1 basis-[26rem] items-start gap-3 sm:gap-4">
          <InkArt
            drawing={lightbulbArt}
            boil
            rich
            className="h-14 w-14 shrink-0 sm:h-[5.5rem] sm:w-[5.5rem]"
          />
          <div>
            <h1 className="text-fluid-h2 font-display font-bold text-text leading-tight">
              {greeting} activity
            </h1>
            <p className="text-fluid-body text-sub mt-1">
              What you&apos;ve done across the tools{where}, counted by day in your time zone. It
              counts actions, not performance.
            </p>
          </div>
        </div>
        <AiPromptGenerator config={aiConfig} />
      </div>

      {events.length === 0 ? (
        <EmptyState visitor={visitor} />
      ) : (
        <>
          {/* KPI cards.
              Container queries on each card mean the internal layout
              decides on its own card width — collapsing the sidebar
              shrinks each card without crossing a viewport breakpoint,
              and we still want the icon to drop below the value at
              narrow widths (< 11rem ≈ 176 px). */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
            <KpiCard
              icon={Target}
              label="Total events"
              value={stats.total.toString()}
              picture={<KpiArt drawing={TALLY_SLIP} />}
            />
            <KpiCard
              icon={Trophy}
              label="Milestones"
              value={stats.milestones.toString()}
              picture={<KpiArt drawing={FLAG_PLANTED} />}
            />
            <KpiCard
              icon={Flame}
              label="Best streak"
              value={`${stats.bestStreak}d`}
              picture={<KpiArt drawing={FLAME} />}
            />
            <KpiCard
              icon={Sparkles}
              label="Busiest tool"
              value={stats.busiestTool}
              isName
              picture={
                stats.busiest && (
                  <ToolPicture
                    tool={stats.busiest}
                    className="hidden h-11 w-11 @[11rem]:flex @sm:h-14 @sm:w-14"
                  />
                )
              }
            />
          </div>

          {/* Daily activity */}
          <ChartCard
            title="Daily activity (last 30 days)"
            icon={Calendar}
            height={224}
            className="mb-6"
          >
            <BarChart data={stats.dailySeries} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
              <CartesianGrid {...ruledRows} />
              <XAxis {...baseAxis} dataKey="day" minTickGap={16} />
              <YAxis {...valueAxis} width={28} allowDecimals={false} />
              <Tooltip
                cursor={{ fill: chartTheme.gridColor }}
                contentStyle={chartTheme.tooltipStyle}
              />
              <Bar {...chartMotion} {...columnMark} dataKey="events" fill={ACCENT} />
            </BarChart>
          </ChartCard>

          {/* Two-column: tool usage + heatmap */}
          <div className="grid lg:grid-cols-2 gap-6 mb-6">
            <ChartCard title="Top tools by activity" icon={ListOrdered} height={336}>
              <BarChart
                data={stats.toolSeries}
                layout="vertical"
                margin={{ top: 10, right: 40, left: 8, bottom: 8 }}
              >
                <CartesianGrid {...ruledColumns} />
                <XAxis {...valueAxis} type="number" allowDecimals={false} />
                <YAxis dataKey="name" {...toolAxis} />
                <Tooltip cursor={{ fill: chartTheme.gridColor }} contentStyle={nameTooltipStyle} />
                <Bar {...chartMotion} {...barMark} dataKey="events" fill={ACCENT}>
                  <BarValues lying />
                </Bar>
              </BarChart>
            </ChartCard>

            {/* @container: this card chooses its own grid density based
                on its width, so the heatmap squeezes into 7 cols × 5 rows
                beside the top tools, and spreads to 14 cols × ~3 rows when
                the card has the page to itself. */}
            <SectionCard
              title="Activity heatmap (last 35 days)"
              icon={CalendarDays}
              titleSize="sm"
              className="@container"
            >
              {/* Five whole weeks, so each column is one weekday, in both
                  widths. The cells say their dates themselves. */}
              <div
                aria-hidden="true"
                className="mb-1 grid grid-cols-7 gap-1.5 text-center text-xs text-sub @2xl:grid-cols-[repeat(14,minmax(0,1fr))]"
              >
                {stats.heatmap.slice(0, 14).map((cell, i) => (
                  <span key={cell.day} className={i < 7 ? undefined : "hidden @2xl:block"}>
                    {weekday(cell.day)}
                  </span>
                ))}
              </div>
              {/* The counts live only in colour and a hover title, so each
                  cell carries its day + count as text for screen readers. */}
              <ol
                aria-label="Events per day"
                className="grid grid-cols-7 @2xl:grid-cols-[repeat(14,minmax(0,1fr))] gap-1.5"
              >
                {stats.heatmap.map((cell, i) => {
                  const step = Math.ceil((cell.count / stats.maxHeat) * 4);
                  return (
                    <li
                      key={cell.day}
                      className={cn(
                        "aspect-square overflow-hidden rounded-sm border",
                        HEAT_STEPS[step].text,
                        // Today, ringed by hand as on a wall calendar.
                        i === stats.heatmap.length - 1
                          ? "border-text ring-2 ring-text ring-offset-2 ring-offset-[var(--card)]"
                          : "border-border"
                      )}
                      style={{ backgroundColor: heatPaint(step) }}
                      title={`${cell.day}: ${cell.count} ${cell.count === 1 ? "event" : "events"}`}
                    >
                      <span
                        className="block pl-1 pt-0.5 text-left text-xs leading-tight"
                        aria-hidden="true"
                      >
                        {dayInMonth(cell.day, i === 0)}
                      </span>
                      <span className="sr-only">
                        {cell.day}: {cell.count} {cell.count === 1 ? "event" : "events"}
                      </span>
                    </li>
                  );
                })}
              </ol>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-xs text-sub">
                <span>
                  Busiest day: {weekday(stats.hottest.day)}, {monthDay(stats.hottest.day)}, with{" "}
                  {stats.hottest.count} {stats.hottest.count === 1 ? "event" : "events"}
                </span>
                <span className="flex items-center gap-1.5">
                  less
                  <span className="inline-flex gap-0.5" aria-hidden="true">
                    {HEAT_STEPS.map((s, step) => (
                      <span
                        key={s.share}
                        className="h-3.5 w-3.5 rounded-sm border border-border"
                        style={{ backgroundColor: heatPaint(step) }}
                      />
                    ))}
                  </span>
                  more
                </span>
              </div>
            </SectionCard>
          </div>

          {/* Trend line */}
          <ChartCard title="30-day trend" icon={TrendingUp} badge="experimental" height={224}>
            <LineChart data={stats.dailySeries} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
              <CartesianGrid {...ruledRows} />
              <XAxis {...baseAxis} dataKey="day" minTickGap={16} />
              <YAxis {...valueAxis} width={28} allowDecimals={false} />
              <Tooltip
                cursor={{ stroke: chartTheme.gridColor }}
                contentStyle={chartTheme.tooltipStyle}
                itemSorter={asDrawn}
              />
              <Legend
                wrapperStyle={{ paddingTop: "8px", ...chartTheme.legendStyle }}
                iconType="line"
                itemSorter={null}
              />
              <Line
                {...chartMotion}
                type="linear"
                dataKey="events"
                name="Events a day"
                stroke={ACCENT}
                legendType="plainline"
                strokeWidth={2}
                strokeLinejoin="round"
                // The busiest day and today: the two a reader looks for.
                dot={({ cx, cy, index }) =>
                  index === stats.peakDay || index === stats.dailySeries.length - 1 ? (
                    <circle key={index} cx={cx} cy={cy} {...dotMark(ACCENT)} />
                  ) : (
                    <g key={index} />
                  )
                }
                activeDot={{ r: 5 }}
              />
              <Line
                {...chartMotion}
                type="monotone"
                dataKey="average"
                name="Average of the last 7 days"
                stroke="var(--text)"
                legendType="plainline"
                strokeWidth={2}
                strokeDasharray="5 4"
                dot={false}
                activeDot={{ r: 4 }}
              />
            </LineChart>
          </ChartCard>
        </>
      )}
    </motion.div>
  );
}

/** "Mon" for a "YYYY-MM-DD". */
function weekday(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "short" });
}

/** "Dec 24" for a "YYYY-MM-DD". */
function monthDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** A square's number on the calendar: "24", and "Dec 1" where a month starts. */
function dayInMonth(day: string, first: boolean): string {
  const d = Number(day.slice(8));
  return first || d === 1 ? monthDay(day) : String(d);
}

/** What a figure counts, drawn where the busiest tool has its own drawing. */
function KpiArt({ drawing }: { drawing: InkDrawing }) {
  return (
    <InkArt
      drawing={drawing}
      still
      rich
      className="hidden h-11 w-11 shrink-0 @[11rem]:block @sm:h-14 @sm:w-14"
    />
  );
}

function KpiCard({
  icon,
  label,
  value,
  isName = false,
  picture,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  /** The value is a tool's name: smaller, and on as many lines as it needs. */
  isName?: boolean;
  /** Stands at the right where the card has room for it. */
  picture?: React.ReactNode;
}) {
  // @container makes this card a query parent. The label/value layout
  // adapts to the card's own width — useful when sidebar collapse changes
  // available content area without crossing a viewport breakpoint.
  //   < @sm (24rem ≈ 384 px container): tight stacked layout (default)
  //   ≥ @sm: comfortable spacing + larger value type
  return (
    <div
      className="taped @container bg-[var(--card)] border border-border rounded-lg p-3 pt-4 @sm:p-4 @sm:pt-5"
      style={turnOf(label, 7)}
    >
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2.5 text-sub text-xs">
            <HeadingIcon icon={icon} seed={label} />
            <span className="truncate">{label}</span>
          </div>
          <div
            className={cn(
              "mt-1 @sm:text-2xl @md:text-3xl font-data font-bold text-text",
              isName ? "text-base leading-snug break-words" : "text-xl truncate"
            )}
          >
            {value}
          </div>
        </div>
        {picture}
      </div>
    </div>
  );
}

function EmptyState({ visitor }: { visitor: boolean }) {
  return (
    <div
      className={cn("border border-dashed border-border rounded-lg p-12 text-center", "text-sub")}
    >
      <AmrStill picture={AMR_NOTHING_YET} decorative className="mx-auto mb-3" />
      <p className="text-sm font-medium text-text">Insights unlock as you use the toolkit</p>
      <p className="text-xs mt-1 max-w-md mx-auto">
        Open any tool — record retros, log impediments, run a planning poker session. Insights
        aggregate from your history.
      </p>
      {visitor && (
        <p className="text-xs mt-3 text-accent">
          Your history and insights are saved in this browser only.
        </p>
      )}
    </div>
  );
}
