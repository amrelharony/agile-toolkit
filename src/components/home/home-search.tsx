"use client";

import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { HeadingIcon, paintedIn } from "@/components/ink/heading-icon";
import Link from "@/components/motion/transition-link";
import { ArrowUpRight, Search, X } from "lucide-react";
import { AmrBeside } from "@/components/shared/amr-still";
import { Input } from "@/components/ui/input";
import { useHydrated } from "@/hooks/use-hydrated";
import { getSectionForTool } from "@/lib/constants/sections";
import type { ToolDefinition } from "@/lib/constants/tools";
import { SECTION_TONE } from "@/lib/ink/drawings/section-tone";
import { AMR_NO_MATCH_SEARCH } from "@/lib/mascot/pictures/no-match-search";
import { isShelved } from "@/lib/tools/catalog";
import { useToolVisibility } from "@/lib/tools/use-visible-tools";
import { useVisibleArea } from "@/lib/layout/use-visible-area";
import { searchToolGroups } from "@/lib/search/tool-search";

function ResultLink({
  tool,
  onKeyDown,
  shelfNote = false,
}: {
  tool: ToolDefinition;
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
  shelfNote?: boolean;
}) {
  return (
    <Link
      href={tool.path}
      onKeyDown={onKeyDown}
      data-tool-result=""
      className="flex min-h-12 items-center gap-3 rounded-md px-3 py-2 hover:bg-accent/10 focus-visible:bg-accent/10 focus-visible:outline-none"
    >
      {/* The icon on a dab of its section's colour, as in the Ctrl+K search. */}
      <span
        className="flex shrink-0 px-1"
        style={paintedIn(SECTION_TONE[getSectionForTool(tool.id)?.id ?? ""])}
      >
        <HeadingIcon icon={tool.icon} seed={tool.id} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-text">
          {tool.name}
          {/* A "More tools" tool named outright, listed outside the shelf's group. */}
          {shelfNote && (
            <>
              {" "}
              <span className="ml-1 rounded-md border border-border px-1 text-xs font-normal text-sub">
                More tools
              </span>
            </>
          )}
        </span>
        <span className="line-clamp-2 text-xs text-sub">{tool.description}</span>
      </span>
      <ArrowUpRight size={16} className="shrink-0 text-sub" aria-hidden="true" />
    </Link>
  );
}

/**
 * Inline tool search on the home page — the same synonym-aware ranking as
 * the Ctrl/Cmd+K palette, without having to know the shortcut. Hits from the
 * "More tools" shelf are listed under their own heading unless the visitor
 * has turned "Show all tools" on; a tool's whole name, id or alias
 * (TOOL_ALIASES in lib/search/tool-search, such as "A/B") lists it first,
 * whatever its shelf.
 */
export function HomeSearch() {
  const [query, setQuery] = useState("");
  const hydrated = useHydrated(); // Text typed before hydration would be lost.
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  function resetSearch() {
    setQuery("");
    field.current?.focus();
  }

  const { showAll } = useToolVisibility();
  const trimmed = query.trim();
  const area = useVisibleArea(!!trimmed);
  const compact = !!trimmed && !!area && area.height < 460;
  useEffect(() => {
    const input = field.current;
    if (!compact || !input || document.activeElement !== input) return;
    // Only on opening the results or resizing the keyboard. Never fight a
    // deliberate scroll, or move the page for each letter.
    const viewport = window.visualViewport;
    if (!viewport || viewport.scale !== 1) return;
    const bounds = input.getBoundingClientRect();
    const above = bounds.top - viewport.offsetTop - 64;
    const needed = bounds.bottom + 136 - viewport.offsetTop - viewport.height;
    if (needed > 0 && above > 0)
      window.scrollBy({ top: Math.min(above, needed), behavior: "instant" });
  }, [compact, area?.height]);

  const { main, shelved } = useMemo(
    () => searchToolGroups(trimmed, 6, showAll),
    [trimmed, showAll]
  );
  const count = main.length + shelved.length;

  function navigateSearch(e: KeyboardEvent<HTMLElement>) {
    if (e.nativeEvent.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "Escape" && query) {
      e.preventDefault();
      e.stopPropagation();
      resetSearch();
      return;
    }
    if (!trimmed) return;
    const items = Array.from(
      document
        .getElementById(id + "-results")
        ?.querySelectorAll<HTMLAnchorElement>("[data-tool-result]") ?? []
    );
    if (e.key === "Enter" && e.target === field.current && items.length) {
      e.preventDefault();
      items[0].click();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const index = items.indexOf(e.target as HTMLAnchorElement);
      if (!items.length || (index < 0 && e.target !== field.current)) return;
      e.preventDefault();
      const next = index + (e.key === "ArrowDown" ? 1 : -1);
      (items[next] ?? field.current)?.focus();
    }
  }

  return (
    <div
      data-compact={compact || undefined}
      className="toolkit-search relative w-full"
      role="search"
      aria-label="Find a tool"
    >
      <label htmlFor={id} className="sr-only">
        Search tools
      </label>
      <Search
        className="pointer-events-none absolute left-4 top-4 h-5 w-5 text-accent"
        aria-hidden="true"
      />
      <Input
        id={id}
        ref={field}
        onKeyDown={navigateSearch}
        type="search"
        enterKeyHint="search"
        value={query}
        disabled={!hydrated}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search tools, e.g. retro"
        className="pl-11 pr-12"
        autoComplete="off"
        aria-controls={trimmed ? `${id}-results` : undefined}
      />
      {query && (
        <button
          type="button"
          aria-label="Clear search"
          className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center rounded-lg text-sub hover:bg-accent/10"
          onClick={resetSearch}
        >
          <X size={18} aria-hidden="true" />
        </button>
      )}
      {trimmed && (
        <div
          id={`${id}-results`}
          className="panel mt-2 p-1 text-left break-words"
          role="region"
          aria-label="Search results"
          aria-live="polite"
        >
          {count === 0 ? (
            <AmrBeside picture={AMR_NO_MATCH_SEARCH} className="px-3 py-2">
              <p className="text-sm text-sub">
                No tools match “{trimmed}”. Try a task (retro, estimate) or a method (OKR, WSJF).
              </p>
            </AmrBeside>
          ) : (
            <>
              <p className="px-3 py-2 text-xs text-sub">
                {count} {count === 1 ? "match" : "matches"} shown
                <span className="hidden md-fine:inline"> · Use ↑ ↓ to select, Enter to open</span>
              </p>
              {main.length > 0 && (
                <ul>
                  {main.map((tool) => (
                    <li key={tool.id}>
                      <ResultLink
                        tool={tool}
                        onKeyDown={navigateSearch}
                        shelfNote={!showAll && isShelved(tool)}
                      />
                    </li>
                  ))}
                </ul>
              )}
              {shelved.length > 0 && (
                <div className={main.length > 0 ? "mt-1 border-t border-border pt-1" : undefined}>
                  <p className="px-3 pb-1 pt-1.5 text-xs text-sub">
                    <Link href="/more-tools" className="font-medium hover:text-accent">
                      More tools
                    </Link>{" "}
                    — off the main navigation
                  </p>
                  <ul>
                    {shelved.map((tool) => (
                      <li key={tool.id}>
                        <ResultLink tool={tool} onKeyDown={navigateSearch} />
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
