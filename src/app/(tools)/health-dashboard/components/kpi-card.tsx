"use client";

/**
 * One KPI: its name and light, the value (or what is missing for one),
 * where it comes from, the team's limits, and a link to the source tool. The
 * dial's bands are those limits. The light's name is always written beside it.
 */

import Link from "@/components/motion/transition-link";
import { ExternalLink, type LucideIcon } from "lucide-react";
import { TrafficLight } from "@/components/ink/traffic-light";
import { NotEnoughData } from "@/components/shared/not-enough-data";
import type { HealthKpi } from "@/lib/health-dashboard/kpis";
import { limitText } from "@/lib/health-dashboard/settings";
import { cn } from "@/lib/utils";
import { STATUS_LABEL, STATUS_TEXT } from "../status-config";
import { KpiDial } from "./kpi-dial";

const UNIT: Record<HealthKpi["unit"], (v: number) => string> = {
  percent: () => "%",
  count: () => "",
  days: (v) => (v === 1 ? " day" : " days"),
};

export function KpiCard({ kpi, icon: Icon }: { kpi: HealthKpi; icon: LucideIcon }) {
  const lit = kpi.status !== null;
  const titleId = `kpi-${kpi.id}`;
  return (
    <article
      aria-labelledby={titleId}
      className="flex min-w-0 flex-col rounded-xl border border-border bg-card p-4 print:break-inside-avoid"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 basis-32 items-start gap-2">
          <Icon className="mt-0.5 h-4 w-4 shrink-0 text-sub" aria-hidden="true" />
          <h3 id={titleId} className="text-sm font-medium text-text">
            {kpi.name}
          </h3>
        </div>
        <span
          className={cn(
            "inline-flex items-center gap-1.5 text-xs font-medium",
            lit ? STATUS_TEXT[kpi.status!] : "text-sub"
          )}
        >
          <TrafficLight lit={kpi.status} className="h-7" />
          {lit ? STATUS_LABEL[kpi.status!] : kpi.hasData ? "Not enough data" : "No data"}
        </span>
      </div>

      <div className="mt-3 flex min-h-[4.5rem] items-center justify-between gap-3">
        {kpi.value !== null ? (
          <p className={cn("font-data text-4xl font-bold leading-none", STATUS_TEXT[kpi.status!])}>
            {kpi.value}
            <span className="ml-1 text-sm font-normal text-sub">{UNIT[kpi.unit](kpi.value)}</span>
          </p>
        ) : kpi.need ? (
          <NotEnoughData
            have={kpi.need.have}
            need={kpi.need.need}
            unit={kpi.need.unit}
            action={kpi.need.action}
            what={kpi.need.what}
          />
        ) : (
          // aria-label on a <p> is ignored by screen readers: the dash is
          // hidden from them and the words are read instead.
          <p className="font-data text-2xl text-sub">
            <span aria-hidden="true">—</span>
            <span className="sr-only">No value</span>
          </p>
        )}
        {!kpi.need && (
          <KpiDial id={kpi.id} limits={kpi.threshold} value={kpi.value} className="h-[4.5rem]" />
        )}
      </div>

      <p className="mt-3 text-xs text-sub">{kpi.basis}</p>
      {kpi.detail && <p className="mt-1 text-xs text-text">{kpi.detail}</p>}
      <p className="mt-2 text-xs text-sub">
        Green {limitText(kpi.id, kpi.threshold.green)} · amber{" "}
        {limitText(kpi.id, kpi.threshold.amber)}
      </p>
      <Link
        href={kpi.source.href}
        className="mt-3 inline-flex items-center gap-1 self-start text-xs font-medium text-accent hover:underline"
      >
        <ExternalLink className="h-3 w-3" aria-hidden="true" />
        {kpi.hasData ? kpi.source.label : `Open ${kpi.source.label}`}
      </Link>
    </article>
  );
}
