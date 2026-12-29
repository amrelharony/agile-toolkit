"use client";

import Link from "@/components/motion/transition-link";
import { getSectionForTool } from "@/lib/constants/sections";
import { getToolById } from "@/lib/constants/tools";
import { getVisibleTools, isShelved, isVipOnly } from "@/lib/tools/catalog";
import { useToolVisibility } from "@/lib/tools/use-visible-tools";
import { cn } from "@/lib/utils";
import { ToolPicture } from "@/components/ink/tool-picture";

const MAX_RELATED = 4;

/** Lines may break after a slash: "Progress/Plans/Problems" broke inside a word instead. */
const breakable = (words: string) =>
  words.split("/").flatMap((part, i) => (i === 0 ? [part] : ["/", <wbr key={i} />, part]));

/**
 * "More in <section>" under a tool: the next few tools for the same job.
 *
 * Each tool used to be a dead end — the only way on was back to the home
 * grid. Starting after the current tool (and wrapping) gives neighbouring
 * pages different suggestions instead of the same first four. Tools on the
 * "More tools" shelf are skipped — unless the current tool is shelved too,
 * because then its neighbours are what the visitor came for. VIP tools are
 * never suggested here and don't suggest anything themselves. Each shows its own
 * drawing, as on the home cards, or its icon on the section's wash until then.
 *
 * `stacked`: in a narrow panel (the canvas's Help), one under another, with
 * no line above them.
 */
export function RelatedTools({ toolId, stacked = false }: { toolId: string; stacked?: boolean }) {
  const { byId: visible } = useToolVisibility();
  const section = getSectionForTool(toolId);
  if (!section) return null;

  const current = getToolById(toolId);
  if (current && isVipOnly(current)) return null;
  const pool =
    current && isShelved(current) ? new Map(getVisibleTools(true).map((t) => [t.id, t])) : visible;
  const at = section.toolIds.indexOf(toolId);
  const order = [...section.toolIds.slice(at + 1), ...section.toolIds.slice(0, at)];
  const related = order
    .flatMap((id) => pool.get(id) ?? [])
    .filter((tool) => !isVipOnly(tool))
    .slice(0, MAX_RELATED);
  if (related.length === 0) return null;

  return (
    <nav
      data-chrome="related"
      aria-labelledby="related-tools-heading"
      className={stacked ? undefined : "mt-10 border-t border-border pt-6 @container"}
    >
      <h2 id="related-tools-heading" className="mb-3 text-sm font-semibold text-text">
        More in {section.label}
      </h2>
      <ul className={cn("grid gap-2", !stacked && "@lg:grid-cols-2 @4xl:grid-cols-4")}>
        {related.map((tool) => {
          return (
            <li key={tool.id}>
              {/* Not a panel, so no frame: the next tool's header grows from
                  this tile's spot instead, and the tile still loads ahead. */}
              <Link
                href={tool.path}
                frame="spot"
                className="flex h-full items-start gap-3 rounded-xl border border-rule bg-card p-3 transition-colors hover:border-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <ToolPicture tool={tool} className="-my-1 -ml-1 h-14 w-14" />
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-text">{tool.name}</span>
                  <span className="mt-0.5 line-clamp-2 block text-xs text-sub">
                    {breakable(tool.description)}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
