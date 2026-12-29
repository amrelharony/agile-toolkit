"use client";

import { useId, useState, type RefObject } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { AMR_NO_MATCH_SEARCH } from "@/lib/mascot/pictures/no-match-search";
import { GUIDE_TOP_SECTIONS, guideSection } from "@/lib/scrum-guide/ids";
import {
  GUIDE_QUERY_MAX,
  findInGuide,
  type GuideMatch,
  type GuideSearchSection,
} from "@/lib/scrum-guide/search";
import { ReadingPages } from "./reading-marks";
import { readReadingPlace, setShowNotes, useGuideReading } from "./reading-store";
import { AmrStill } from "@/components/shared/amr-still";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";

/** The switch's label. */
export const SHOW_NOTES_LABEL = "Show the toolkit's notes";
/** Said when a search finds nothing. */
export const NO_GUIDE_MATCH = "Nothing in the Guide matches those words. Try another word.";

/**
 * The parts of the Guide as the page shows them: each `[data-sg-section]`
 * under `root`, its heading from `data-sg-title` and its text from its
 * `[data-sg-line]` lines. So a search reads the server-rendered HTML and
 * loads no Guide text.
 */
export function sectionsFromDom(root: ParentNode | null): GuideSearchSection[] {
  if (!root) return [];
  return Array.from(root.querySelectorAll<HTMLElement>("[data-sg-section]")).map((el) => ({
    id: el.dataset.sgSection ?? "",
    title: el.dataset.sgTitle ?? "",
    text: Array.from(el.querySelectorAll("[data-sg-text] [data-sg-line]"))
      .map((line) => line.textContent ?? "")
      .join("\n"),
  }));
}

/**
 * The search's status line: how many parts match in all, and when that is
 * more than the list holds, that the list has the best of them.
 */
export function matchCountText(shown: number, total: number, query: string): string {
  if (total === 0) return NO_GUIDE_MATCH;
  const all = `${total} ${total === 1 ? "part matches" : "parts match"} “${query}”`;
  return total > shown ? `${all}; the best ${shown} are listed.` : `${all}.`;
}

/** "3 of 8 parts read". */
export function readCountText(read: number, total = GUIDE_TOP_SECTIONS.length): string {
  return `${read} of ${total} ${total === 1 ? "part" : "parts"} read`;
}

/**
 * Above the Reader: "Find in the Guide", the reading place ("N of 8 parts
 * read", "Pick up at …") and the switch for the toolkit's notes. Its search
 * runs over the rendered parts under `readerRef`.
 */
export function ReaderTools({ readerRef }: { readerRef: RefObject<HTMLElement | null> }) {
  const fieldId = useId();
  const place = useGuideReading((s) => s);
  const { read, last, showNotes } = readReadingPlace(place);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{
    query: string;
    matches: GuideMatch[];
    total: number;
  } | null>(null);
  const total = GUIDE_TOP_SECTIONS.length;
  const pickUp = last && read.length < total ? guideSection(last) : undefined;

  const find = () => {
    const q = query.trim();
    if (!q) {
      setResults(null);
      return;
    }
    setResults({ query: q, ...findInGuide(sectionsFromDom(readerRef.current), q) });
  };

  return (
    <div className="min-w-0 space-y-3 rounded-lg border border-border bg-card p-3">
      <form
        role="search"
        aria-label="Find in the Guide"
        onSubmit={(e) => {
          e.preventDefault();
          find();
        }}
        className="min-w-0 space-y-1.5"
      >
        <Label htmlFor={fieldId}>Find in the Guide</Label>
        {/* Disabled until hydration: text typed earlier would be lost. */}
        <ReadyFieldset>
          <div className="flex min-w-0 flex-wrap gap-2">
            <Input
              id={fieldId}
              type="search"
              value={query}
              maxLength={GUIDE_QUERY_MAX}
              placeholder="e.g. Sprint Goal"
              onChange={(e) => setQuery(e.target.value)}
              className="min-w-0 flex-[1_1_12rem]"
            />
            <Button type="submit" variant="outline" className="gap-1.5">
              <Search aria-hidden="true" />
              Find
            </Button>
          </div>
        </ReadyFieldset>
      </form>

      {/* Always there, so a new answer is announced once. */}
      <div className={results ? "flex items-center gap-3" : "contents"}>
        {results?.total === 0 && <AmrStill picture={AMR_NO_MATCH_SEARCH} size="sm" decorative />}
        <p role="status" className={results ? "min-w-0 flex-1 text-xs text-sub" : "sr-only"}>
          {results ? matchCountText(results.matches.length, results.total, results.query) : ""}
        </p>
      </div>
      {results && results.matches.length > 0 && (
        <ul aria-label="Parts that match" className="min-w-0 space-y-2">
          {results.matches.map((m) => (
            <li key={m.sectionId} className="min-w-0 rounded-md border border-border px-3 py-2">
              <a
                href={`#sg-${m.sectionId}`}
                className="inline-flex min-h-11 items-center rounded-sm text-sm font-medium text-accent underline underline-offset-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent pointer-fine:min-h-0"
              >
                {m.title}
              </a>
              {m.snippet && <p className="mt-0.5 break-words text-xs text-sub">{m.snippet}</p>}
            </li>
          ))}
        </ul>
      )}

      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          <ReadingPages read={read} pickUp={pickUp?.id} />
          <p className="text-sub" data-testid="sg-read-count">
            {readCountText(read.length, total)}
          </p>
        </div>
        {pickUp && (
          <a
            href={`#sg-${pickUp.id}`}
            className="inline-flex min-h-11 items-center rounded-sm font-medium text-accent underline underline-offset-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent pointer-fine:min-h-0"
          >
            Pick up at {pickUp.title}
          </a>
        )}
        <div className="flex min-h-11 items-center gap-2 sm:ml-auto">
          <Switch
            id={`${fieldId}-notes`}
            checked={showNotes}
            onCheckedChange={(on) => setShowNotes(on)}
          />
          <Label htmlFor={`${fieldId}-notes`} className="cursor-pointer">
            {SHOW_NOTES_LABEL}
          </Label>
        </div>
      </div>
    </div>
  );
}
