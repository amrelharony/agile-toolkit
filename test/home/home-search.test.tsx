import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

const prefs = vi.hoisted(() => ({ showAll: false }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/",
}));
vi.mock("@/lib/tools/tool-prefs", () => ({
  useToolPrefs: () => ({ favorites: [], recent: [], showAllTools: prefs.showAll }),
}));

import { HomeSearch } from "@/components/home/home-search";
import { getToolById } from "@/lib/constants/tools";
import { resetToolSearchIndex } from "@/lib/search/tool-search";

beforeEach(() => {
  prefs.showAll = false;
  resetToolSearchIndex();
});

afterEach(() => cleanup());

function search(query: string) {
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: query } });
  return screen.getByRole("region", { name: "Search results" });
}

/** The tool links listed, in order (the shelf's own "More tools" link left out). */
function toolLinks(region: HTMLElement): HTMLAnchorElement[] {
  return within(region)
    .getAllByRole("link")
    .filter((a) => a.getAttribute("href") !== "/more-tools") as HTMLAnchorElement[];
}

// SYS-06 / S03: with Show all off, every everyday hit was listed above the
// "More tools" heading, so a shelved tool typed by its whole name came last;
// and "Squad Health Check" listed Sprint Comparison first.
describe("HomeSearch, a tool named outright", () => {
  it.each([
    ["Squad Health Check", "health-check"],
    ["Team Time", "team-time"],
    ["SPACE Pulse", "space-pulse"],
    ["Agentic Workflow Designer", "agentic-workflow"],
    // An alias: Agile at Work was listed first for these.
    ["A/B", "ab-calculator"],
    ["a/b", "ab-calculator"],
    ["a b", "ab-calculator"],
    ["AB", "ab-calculator"],
  ])("lists %j's tool first", (query, id) => {
    render(<HomeSearch />);
    const links = toolLinks(search(query));
    expect(links[0]).toHaveAttribute("href", getToolById(id)!.path);
    expect(links.filter((a) => a.getAttribute("href") === getToolById(id)!.path)).toHaveLength(1);
  });

  it("marks a shelved tool listed first as More tools, and lists no other shelved tool above the heading", () => {
    render(<HomeSearch />);
    const region = search("SPACE Pulse");
    const links = toolLinks(region);
    expect(links[0]).toHaveAccessibleName(/^SPACE Pulse More tools/);
    for (const link of links.slice(1)) expect(link).not.toHaveAccessibleName(/More tools/);
  });

  it("keeps shelved hits under their heading for any other query", () => {
    render(<HomeSearch />);
    const region = search("space pulse survey");
    const shelfLink = within(region).getByRole("link", { name: "More tools" });
    const shelfList = shelfLink.closest("div")!;
    const shelved = toolLinks(shelfList).map((a) => a.getAttribute("href"));
    expect(shelved).toContain(getToolById("space-pulse")!.path);
    for (const link of toolLinks(region)) expect(link).not.toHaveAccessibleName(/More tools/);
  });

  it("adds no mark with Show all on", () => {
    prefs.showAll = true;
    render(<HomeSearch />);
    const links = toolLinks(search("SPACE Pulse"));
    expect(links[0]).toHaveAttribute("href", getToolById("space-pulse")!.path);
    expect(links[0]).not.toHaveAccessibleName(/More tools/);
  });
});

// Enter on the field opens the first listed tool, and the count line counts
// what is listed: both must follow the tool named outright, even when it
// comes off the "More tools" shelf to the top of the list.
describe("HomeSearch, Enter and the count with a tool named outright", () => {
  it("opens a shelved tool named outright on Enter", () => {
    render(<HomeSearch />);
    search("SPACE Pulse");
    const opened: string[] = [];
    const record = (e: MouseEvent) => {
      const link = (e.target as HTMLElement).closest("a");
      if (link) opened.push(link.getAttribute("href") ?? "");
      e.preventDefault();
    };
    document.addEventListener("click", record, true);
    try {
      fireEvent.keyDown(screen.getByRole("searchbox"), { key: "Enter" });
    } finally {
      document.removeEventListener("click", record, true);
    }
    expect(opened).toEqual([getToolById("space-pulse")!.path]);
  });

  it.each(["SPACE Pulse", "space pulse survey"])("counts every tool listed for %j", (query) => {
    render(<HomeSearch />);
    const region = search(query);
    const line = within(region).getByText(/^\d+ match(es)? shown/);
    expect(Number(/^\d+/.exec(line.textContent ?? "")![0])).toBe(toolLinks(region).length);
  });
});
