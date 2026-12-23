"use client";

import { useState } from "react";
import Link from "@/components/motion/transition-link";
import { ChevronDown } from "lucide-react";
import { SECTIONS } from "@/lib/constants/sections";
import { SECTION_TONE } from "@/lib/ink/drawings/section-tone";
import type { InkDrawing } from "@/lib/ink/types";
import { useToolVisibility } from "@/lib/tools/use-visible-tools";
import type { ToolDefinition } from "@/lib/constants/tools";
import { ToolCard } from "@/components/shared/tool-card";
import { MoodReveal } from "@/components/shared/mood-reveal";
import { InkArt } from "@/components/ink/ink-art";
import { cn } from "@/lib/utils";

/** "1 tool", "3 tools", "1 title" or "2 titles". */
function countOf(n: number, noun: string): string {
  return `${n} ${n === 1 ? noun : `${noun}s`}`;
}

/**
 * "3 tools" for a section of tools, "2 titles" for one that only holds reading
 * material, and both for a mix ("1 tool, 2 titles", as the Library with Scrum
 * Guide & Patterns beside the comic and the book).
 */
function countLabel(list: ToolDefinition[]): string {
  const titles = list.filter((t) => t.kind === "reading").length;
  const tools = list.length - titles;
  if (titles === 0) return countOf(tools, "tool");
  if (tools === 0) return countOf(titles, "title");
  return `${countOf(tools, "tool")}, ${countOf(titles, "title")}`;
}

/**
 * Every visible tool, grouped by the job it serves (lib/constants/sections)
 * rather than the build-time categories. Sections start collapsed so the
 * page reads as an index, and a section's cards are only rendered once it
 * has been opened — a hundred animated cards on first paint cost more than
 * the whole rest of the page. Until then the section holds a plain list of
 * its tools' links, never seen, so every tool is linked in the server HTML
 * (audit V3 S16). A section whose tools are all on the "More tools" shelf is
 * left out.
 *
 * Each row carries its section's drawing (`sectionArt`, SECTION_ART), handed
 * down from the server page as data: importing the set here would put all of
 * it in home's JavaScript. Without it a row shows the section's icon.
 */
export function ToolSections({ sectionArt }: { sectionArt?: Record<string, InkDrawing> }) {
  const { byId: visible } = useToolVisibility();
  const sections = SECTIONS.map((s) => ({
    ...s,
    tools: s.toolIds.flatMap((id) => visible.get(id) ?? []),
  })).filter((s) => s.tools.length > 0);

  return (
    <div className="space-y-3 sm:space-y-4">
      {sections.map((section) => (
        <SectionGroup key={section.id} section={section} art={sectionArt?.[section.id]} />
      ))}
    </div>
  );
}

function SectionGroup({
  section,
  art,
}: {
  art?: InkDrawing;
  section: {
    id: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    tools: ToolDefinition[];
  };
}) {
  const [opened, setOpened] = useState(false);
  const Icon = section.icon;
  return (
    <details
      className="group overflow-hidden rounded-xl border border-rule bg-card"
      onToggle={(e) => {
        if (e.currentTarget.open) setOpened(true);
      }}
    >
      <summary
        className={cn(
          "flex cursor-pointer select-none list-none items-center justify-between gap-3",
          "px-4 py-4 transition-colors hover:bg-[var(--cardH)] sm:px-5",
          "[&::-webkit-details-marker]:hidden"
        )}
      >
        <span className="flex min-w-0 items-center gap-3">
          <ChevronDown
            className="h-4 w-4 shrink-0 text-sub transition-transform duration-200 group-open:rotate-180"
            aria-hidden="true"
          />
          {/* The negative margin lets the drawing use the row's padding instead
              of making the row taller. Still, since eleven of them stack down
              the page. */}
          {art ? (
            <InkArt
              drawing={art}
              still
              className="-my-2.5 h-11 w-11 shrink-0 sm:-my-3 sm:h-12 sm:w-12"
            />
          ) : (
            <Icon className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
          )}
          <span className="truncate font-display text-sm text-text sm:text-base">
            {section.label}
          </span>
        </span>
        <span className="shrink-0 font-mono text-xs text-sub">{countLabel(section.tools)}</span>
      </summary>
      {opened ? (
        <MoodReveal
          className="grid grid-cols-1 gap-3 p-4 pt-2 sm:grid-cols-2 sm:gap-4 sm:p-5 sm:pt-2 lg:grid-cols-3"
          duration={0.4}
          stagger={0.05}
          from={{ opacity: 0, y: 12, scale: 0.99 }}
          to={{ opacity: 1, y: 0, scale: 1, clearProps: "transform" }}
        >
          {section.tools.map((tool) => {
            const ToolIcon = tool.icon;
            return (
              <ToolCard
                key={tool.id}
                toolId={tool.id}
                href={tool.path}
                icon={<ToolIcon className="h-5 w-5" aria-hidden="true" />}
                title={tool.name}
                description={tool.description}
                tags={tool.badge ? [tool.badge] : undefined}
                tone={SECTION_TONE[section.id]}
              />
            );
          })}
        </MoodReveal>
      ) : (
        // The links search engines read. A closed section hides them,
        // group-open:hidden the moment it opens, and the cards replace them,
        // so the page looks as it did. TransitionLink like every internal
        // link (test/motion/link-coverage): it renders a plain <a href> on
        // the server, and ToolCard already brings it to the page.
        <ul className="group-open:hidden">
          {section.tools.map((tool) => (
            <li key={tool.id}>
              <Link href={tool.path} prefetch={false}>
                {tool.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
