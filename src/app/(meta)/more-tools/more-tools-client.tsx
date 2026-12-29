"use client";

import { useId, useRef } from "react";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { InkArt } from "@/components/ink/ink-art";
import { ToolCard } from "@/components/shared/tool-card";
import { AmrStill } from "@/components/shared/amr-still";
import { SECTION_TONE } from "@/lib/ink/drawings/section-tone";
import type { InkDrawing } from "@/lib/ink/types";
import { getSectionForTool } from "@/lib/constants/sections";
import type { ToolDefinition } from "@/lib/constants/tools";
import { getShelfToolsByCategory } from "@/lib/tools/catalog";
import { useToolVisibility } from "@/lib/tools/use-visible-tools";
import { AMR_SHELF } from "@/lib/mascot/pictures/shelf";
import {
  COARSE_SCROLL_FADE,
  scrollFadeMask,
  scrollFadeStyle,
  useScrollEdges,
} from "@/app/(tools)/canvas/hooks/use-scroll-edges";

/** The id of a category's heading: the anchor the jump chips link to. */
function shelfHeadingId(category: string): string {
  return `shelf-${category.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`;
}

const toolsWord = (n: number) => (n === 1 ? "tool" : "tools");

/**
 * The navigation section most of a category's tools belong to: the shelf goes by
 * the registry's categories, but its chip colours go by section.
 */
function sectionOf(tools: readonly ToolDefinition[]): string {
  const count = new Map<string, number>();
  let most = "";
  for (const tool of tools) {
    const id = getSectionForTool(tool.id)?.id ?? "";
    const n = (count.get(id) ?? 0) + 1;
    count.set(id, n);
    if (n > (count.get(most) ?? 0) || !most) most = id;
  }
  return most;
}

/**
 * The "More tools" shelf: everything built for a neighbouring audience, by
 * registry category, with the switch that lists them in navigation and
 * search again. The list itself is static (lib/tools/catalog); only the
 * switch follows the visitor's preference.
 */
export function MoreToolsClient({
  sectionArt = {},
}: {
  /** A drawing per category, with navigation sections as a fallback. */
  sectionArt?: Record<string, InkDrawing>;
}) {
  const { showAll, setShowAll, shelfCount } = useToolVisibility();
  const switchId = useId();
  const groups = getShelfToolsByCategory();
  // A phone hides the chips' scrollbar: the end that still hides chips fades
  // (audit V3 S08), as the canvas strips do. A mouse keeps its scrollbar.
  const chipsRef = useRef<HTMLUListElement>(null);
  const chipEdges = useScrollEdges(chipsRef, "x");

  return (
    <div className="container-tool space-y-8 py-8">
      <header className="space-y-4">
        <div className="panel flex items-start gap-3 px-4 py-4 sm:gap-4 sm:px-6 sm:py-5">
          <AmrStill picture={AMR_SHELF} size="sm" decorative />
          <div className="min-w-0 space-y-2">
            <h1 className="text-fluid-h2 font-display font-bold leading-tight text-text">
              More tools
            </h1>
            <p className="max-w-2xl text-sub">
              The toolkit is built for Scrum masters and agile teams, so these {shelfCount} tools
              for work beyond the everyday (AI products, security, reliability, strategy, team
              design, hiring and more) stay off the home page and the sidebar. Search still finds
              them, under More tools. Every one still works and keeps its guide; open it from here,
              or show them all.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-4">
          <Switch id={switchId} checked={showAll} onCheckedChange={setShowAll} />
          <Label htmlFor={switchId} className="cursor-pointer text-sm text-text">
            Show these tools in navigation and search
          </Label>
        </div>
        {/* Below lg the shelf is one long column (over 6,000px on a phone):
            a row of chips, scrolling sideways, jumps to each category. */}
        <nav aria-label="Jump to a category" className="lg:hidden">
          {/* relative: the chips' sr-only counts are absolutely positioned, and
              without a containing block they escape this scroller and widen
              the page (the .scroll-x-snap lesson). */}
          <ul
            ref={chipsRef}
            className={`relative -mx-1 flex gap-2 overflow-x-auto overscroll-x-contain px-1 py-1 print:flex-wrap ${COARSE_SCROLL_FADE}`}
            style={scrollFadeStyle(scrollFadeMask("x", chipEdges))}
          >
            {groups.map((group) => (
              <li key={group.category} className="shrink-0">
                <a
                  href={`#${shelfHeadingId(group.category)}`}
                  className="inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-card px-3 text-sm text-text transition-colors hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent pointer-coarse:min-h-11"
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-[58%_42%_55%_45%/47%_60%_40%_53%]"
                    style={{
                      background: `var(--pigment-${SECTION_TONE[sectionOf(group.tools)] ?? "accent"})`,
                    }}
                    aria-hidden="true"
                  />
                  {group.category}{" "}
                  <span className="font-mono text-xs text-sub">
                    {group.tools.length}{" "}
                    <span className="sr-only">{toolsWord(group.tools.length)}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </header>

      {groups.map((group) => {
        const headingId = shelfHeadingId(group.category);
        const art = sectionArt[group.category] ?? sectionArt[sectionOf(group.tools)];
        return (
          <section key={group.category} aria-labelledby={headingId} className="space-y-3">
            {/* scroll-mt keeps a jumped-to heading clear of the sticky header. */}
            <div className="flex items-center gap-3">
              {art && <InkArt drawing={art} still rich className="h-14 w-14 shrink-0" />}
              <h2
                id={headingId}
                className="flex min-w-0 scroll-mt-6 flex-wrap items-baseline gap-x-2 font-display text-lg font-semibold text-text"
              >
                {group.category}
                {/* One unit, so a long name never leaves "tools" alone on a line. */}
                <span className="inline-block whitespace-nowrap font-mono text-xs font-normal text-sub">
                  {group.tools.length} {toolsWord(group.tools.length)}
                </span>
              </h2>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
              {group.tools.map((tool) => {
                const Icon = tool.icon;
                return (
                  <ToolCard
                    key={tool.id}
                    toolId={tool.id}
                    href={tool.path}
                    icon={<Icon className="h-5 w-5" aria-hidden="true" />}
                    title={tool.name}
                    description={tool.description}
                    tags={tool.badge ? [tool.badge] : undefined}
                    tone={SECTION_TONE[getSectionForTool(tool.id)?.id ?? ""]}
                  />
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
