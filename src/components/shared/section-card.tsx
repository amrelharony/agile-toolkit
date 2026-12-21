"use client";

import type { LucideIcon } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";
import { cn } from "@/lib/utils";

interface SectionCardProps {
  /** Heading text — short, descriptive. */
  title: React.ReactNode;
  /** Optional Lucide icon rendered to the left of the title. */
  icon?: LucideIcon;
  /**
   * Override the default icon colour (`text-accent`). Use a single
   * Tailwind colour utility, e.g. `text-accent-green` or `text-warning`.
   */
  iconClassName?: string;
  /**
   * Optional content rendered to the right of the title in a flex row
   * (e.g. ExportButton, AiPromptGenerator, Add button).
   */
  actions?: React.ReactNode;
  /**
   * Optional content rendered next to the title text (after it) but
   * before the actions cluster — e.g. a "— Total: 30 min" suffix or
   * a Badge.
   */
  titleSuffix?: React.ReactNode;
  /** Pass-through to the outer Card. */
  className?: string;
  /** Pass-through to the CardHeader. */
  headerClassName?: string;
  /** Pass-through to the CardContent. */
  contentClassName?: string;
  /**
   * When true the body is rendered without a CardContent wrapper —
   * for cases where the child needs to control its own padding.
   */
  bareContent?: boolean;
  /**
   * For a card that is a form: its body sits in a ReadyFieldset, so no field
   * in it takes typing before React has hydrated the page (text typed then
   * would be wiped by the first render after it). The fieldset goes round
   * the body, so `contentClassName` still lays out the children, and it adds
   * no spacing of its own.
   */
  gateUntilHydrated?: boolean;
  /**
   * Title size token. Defaults to "base" matching the codebase
   * dominant pattern (`text-base font-display text-text`).
   */
  titleSize?: "sm" | "base" | "lg";
  children: React.ReactNode;
}

/**
 * Standardised content card used across most tools.
 *
 * Replaces the recurring 8-line pattern:
 *
 *   <Card className="bg-surface border-border">
 *     <CardHeader className="pb-3">
 *       <div className="flex items-center justify-between">
 *         <CardTitle className="text-base font-display text-text flex items-center gap-2">
 *           <Icon className="w-4 h-4 text-accent" /> Title
 *         </CardTitle>
 *         <Actions />
 *       </div>
 *     </CardHeader>
 *     <CardContent>...</CardContent>
 *   </Card>
 *
 * With:
 *
 *   <SectionCard title="Sprint Info" icon={Presentation} actions={<Button />}>
 *     ...
 *   </SectionCard>
 *
 * For chart-specific cards use `<ChartCard>` (auto-wraps in
 * `ResponsiveContainer` and adds the `-mx-2` axis-bleed). For plain
 * content cards (forms, lists, tables, KPI groups) use this.
 */
export function SectionCard({
  title,
  icon: Icon,
  iconClassName,
  actions,
  titleSuffix,
  className,
  headerClassName,
  contentClassName,
  bareContent = false,
  gateUntilHydrated = false,
  titleSize = "base",
  children,
}: SectionCardProps) {
  const titleSizeClass =
    titleSize === "sm" ? "text-sm" : titleSize === "lg" ? "text-lg" : "text-base";
  const body = bareContent ? (
    children
  ) : (
    <CardContent className={contentClassName}>{children}</CardContent>
  );

  return (
    <Card className={className}>
      <CardHeader className={cn("pb-3", headerClassName)}>
        <div
          className={cn(
            // Wrap title + actions onto two lines on narrow viewports — the
            // previous single-row flex collapsed the title to "Sprint…" once
            // 3+ action buttons claimed the right edge. `gap-y-2` keeps the
            // two lines visually grouped.
            "flex flex-wrap items-center justify-between gap-x-3 gap-y-2"
          )}
        >
          <CardTitle
            as="h2"
            className={cn(
              titleSizeClass,
              // `flex-auto` (1 1 auto), not `flex-1` (1 1 0%): with a zero
              // basis the row never wrapped, so the title shrank to "Te…"
              // beside two buttons on a phone. Sized to its text, the title
              // keeps its line and the actions wrap below it once both don't
              // fit; when they do fit, nothing changes. `min-w-0` still lets
              // a title longer than the whole card truncate on its own line.
              "font-display text-text flex items-center gap-2 min-w-0 flex-auto",
              // A suffix ("5 of 6 areas agreed", a badge) never squeezes the
              // title to "Checkout squ…": when both don't fit on one line,
              // the suffix moves under the title.
              titleSuffix && "flex-wrap gap-y-1"
            )}
          >
            {Icon && (
              <Icon
                className={cn("w-4 h-4 shrink-0", iconClassName ?? "text-accent")}
                aria-hidden="true"
              />
            )}
            <span className="min-w-0 truncate">{title}</span>
            {titleSuffix && (
              <span className="font-sans text-sm text-sub font-normal ml-1 shrink-0">
                {titleSuffix}
              </span>
            )}
          </CardTitle>
          {actions && (
            // `max-w-full`: once the cluster wraps below the title it sizes to
            // its content, so four or five buttons ran past the card at 375 px.
            // Capped at the card's width, the buttons wrap inside it instead.
            <div className="flex min-w-0 max-w-full shrink-0 flex-wrap items-center gap-2">
              {actions}
            </div>
          )}
        </div>
      </CardHeader>
      {gateUntilHydrated ? <ReadyFieldset>{body}</ReadyFieldset> : body}
    </Card>
  );
}
