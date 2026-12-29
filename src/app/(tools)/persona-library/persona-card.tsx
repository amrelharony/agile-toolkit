"use client";

import Link from "@/components/motion/transition-link";
import { Pencil, Trash2 } from "lucide-react";
import { Balloon } from "@/components/ink/balloon";
import { InkArt } from "@/components/ink/ink-art";
import { personPaint } from "@/components/ink/person-badge";
import { Tally } from "@/components/ink/tally";
import { IconButton } from "@/components/ui/icon-button";
import type {
  Persona,
  PersonaEvidence,
  PersonaTier,
  StrategyMap,
} from "@/lib/stores/workspace-types";
import { EVIDENCE_LABEL, LIST_LABEL, PERSONA_LISTS, TIER_LABEL } from "@/lib/personas/model";
import { LIST_ART } from "@/lib/ink/drawings/options/persona-library";
import { cn } from "@/lib/utils";
import { PersonaPortrait } from "./persona-portrait";

/** The ribbon's paint by tier. */
const RIBBON: Record<PersonaTier, string> = {
  primary: "ink-fill-accent",
  secondary: "ink-fill-info",
  anti: "ink-fill-danger",
};

const EVIDENCE_TONE: Record<PersonaEvidence, string> = {
  assumed: "text-warning",
  some: "text-info",
  researched: "text-success",
};
/** The interviews drawn one by one. */
const MANY = 8;

/** A strip cut to a swallow's tail. */
const RIBBON_SHAPE = "M0.6 1.4L99.2 0.8L92 12.2L99 23.2L0.8 22.8Z";

/** The sheets it rests on: none for a guess, two once it is researched. */
const SHEETS: Record<PersonaEvidence, number> = { assumed: 0, some: 1, researched: 2 };

/** One persona: badge, name, role, chips, lists, quote, context, tags and where it is used. */
export function PersonaCard({
  persona: p,
  usedOn,
  basedOn,
  highlighted,
  onEdit,
  onRemove,
}: {
  persona: Persona;
  /** The impact maps whose actors are this persona. */
  usedOn: readonly StrategyMap[];
  /** How many of its linked interviews are still in the log. */
  basedOn: number;
  /** Opened from a `?persona=` link. */
  highlighted: boolean;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const headingId = `persona-${p.id}`;
  return (
    <article
      aria-labelledby={headingId}
      tabIndex={-1}
      data-persona-card={p.id}
      className={cn(
        "ink-box @container/persona flex min-w-0 flex-col gap-3 p-4 outline-none focus-visible:ring-2 focus-visible:ring-ring",
        // On paper as wide as the sheet, its three lists side by side: low enough to share one.
        "print:grid print:grid-cols-3 print:[&>:not([data-list])]:col-span-3",
        highlighted && "border-accent"
      )}
    >
      {/* On a small card keep both actions below the portrait and the text beside it. */}
      <div className="grid grid-cols-[auto_minmax(0,1fr)] grid-rows-[auto_1fr] items-start gap-3 @[22rem]/persona:flex">
        <PersonaPortrait id={p.id} name={p.name} />
        <div className="col-start-2 row-span-2 min-w-0 flex-1 basis-36">
          <h3 id={headingId} className="break-words text-base font-semibold text-text">
            {p.name}
          </h3>
          <svg
            viewBox="0 0 100 4"
            preserveAspectRatio="none"
            className="mb-1 mt-0.5 block h-1 w-full overflow-visible"
            aria-hidden="true"
            focusable="false"
          >
            <path
              className="ink-rule ink-tone-ink"
              d="M0 2.4C30 1 66 3.4 100 1.8"
              strokeWidth={1.75}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <p className="break-words text-sm text-sub">{p.role || "Role to confirm"}</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <span className="relative inline-flex">
              <svg
                viewBox="0 0 100 24"
                preserveAspectRatio="none"
                className="absolute inset-0 h-full w-full overflow-visible"
                aria-hidden="true"
                focusable="false"
              >
                <path className="ink-paint ink-fill-paper" d={RIBBON_SHAPE} />
                <path
                  className={cn("ink-tint", RIBBON[p.tier])}
                  d={RIBBON_SHAPE}
                  style={{ opacity: 0.4 }}
                />
                <path
                  className="ink-rule ink-tone-ink"
                  d={RIBBON_SHAPE}
                  strokeWidth={1.5}
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
              <span className="relative whitespace-nowrap py-0.5 pl-2.5 pr-5 text-xs font-medium text-text">
                {TIER_LABEL[p.tier]}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Tally shape="sheet" count={SHEETS[p.evidence]} of={2} className="flex-nowrap" />
              <span className={cn("whitespace-nowrap text-xs", EVIDENCE_TONE[p.evidence])}>
                {EVIDENCE_LABEL[p.evidence]}
              </span>
            </span>
          </div>
        </div>
        <div className="col-start-1 row-start-2 flex shrink-0 items-center justify-center gap-1 print:hidden">
          <IconButton
            label={`Edit ${p.name}`}
            data-focus-key={`edit:${p.id}`}
            icon={<Pencil className="h-4 w-4" />}
            className="text-sub hover:text-text"
            onClick={onEdit}
          />
          <IconButton
            label={`Delete ${p.name}`}
            icon={<Trash2 className="h-4 w-4" />}
            className="text-sub hover:text-danger"
            onClick={onRemove}
          />
        </div>
      </div>

      {p.summary && (
        <p className="order-2 whitespace-pre-wrap break-words text-sm text-text">{p.summary}</p>
      )}

      {PERSONA_LISTS.map((list) =>
        p[list].length > 0 ? (
          <div key={list} data-list="" className="order-2">
            <h4 className="flex items-center gap-2 text-sm font-semibold text-text">
              <InkArt drawing={LIST_ART[list]} still className="h-7 w-7 shrink-0" />
              {LIST_LABEL[list]}
            </h4>
            <ul className="ink-points mt-1 space-y-0.5 text-sm text-text">
              {p[list].map((item) => (
                <li key={item} className="break-words">
                  {item}
                </li>
              ))}
            </ul>
          </div>
        ) : null
      )}

      {p.quote && (
        // Shown under the picture, its tail up at who says it; read out where it always was.
        <Balloon up tone={personPaint(p.name)} className="order-1 mb-0 mt-1.5">
          <blockquote className="break-words text-sm italic text-text">“{p.quote}”</blockquote>
        </Balloon>
      )}
      {p.context && (
        <p className="order-2 whitespace-pre-wrap break-words text-xs text-sub">
          <span className="font-medium text-text">Context: </span>
          {p.context}
        </p>
      )}
      {p.tags.length > 0 && (
        <ul className="order-2 flex flex-wrap gap-1.5" aria-label={`Tags for ${p.name}`}>
          {p.tags.map((t) => (
            <li
              key={t}
              className="rounded bg-surface-deep px-1.5 py-0.5 text-xs text-sub [overflow-wrap:anywhere]"
            >
              {t}
            </li>
          ))}
        </ul>
      )}

      <div className="order-2 mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border pt-2 text-xs text-sub">
        {usedOn.length === 0 ? (
          <span>Not on an Impact Map yet</span>
        ) : (
          <span className="min-w-0">
            Used on {usedOn.length === 1 ? "1 Impact Map" : `${usedOn.length} Impact Maps`}:{" "}
            {usedOn.map((m, i) => (
              <span key={m.id}>
                {i > 0 && ", "}
                <Link
                  href={`/impact-map?map=${encodeURIComponent(m.id)}`}
                  className="text-accent underline-offset-2 hover:underline"
                >
                  {m.title}
                </Link>
              </span>
            ))}
          </span>
        )}
        {basedOn > 0 && (
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <Tally
              shape="head"
              count={basedOn}
              limit={MANY}
              itemClassName="h-[1.125rem] w-[1.125rem]"
            />
            Based on {basedOn === 1 ? "1 interview" : `${basedOn} interviews`}
          </span>
        )}
      </div>
    </article>
  );
}
