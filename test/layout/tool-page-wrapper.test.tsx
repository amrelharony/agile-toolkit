import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToString } from "react-dom/server";
import { render, screen } from "@testing-library/react";
import { BOARD_PAGE_ATTR, ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ToolGuideProvider } from "@/components/tool-frame/tool-guide-context";
import { TooltipProvider } from "@/components/ui/tooltip";
import { getGuide } from "@/lib/tools/guides";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

describe("ToolPageWrapper's first download", () => {
  // Only a tool page (toolId) shows them, and they import most tools' stores:
  // a page without a toolId (the comics, the book) mustn't download them.
  const src = readFileSync(
    path.join(process.cwd(), "src/components/layout/tool-page-wrapper.tsx"),
    "utf8"
  );
  const staticImports = Array.from(src.matchAll(/^import[^;]*?from\s+["']([^"']+)["']/gm)).map(
    (m) => m[1]
  );

  it.each(["@/components/shared/insights-engine", "@/components/tool-frame/next-step"])(
    "loads %s on the client only, never statically",
    (spec) => {
      expect(staticImports).not.toContain(spec);
      // Client-only: both render nothing on the server, and a server-rendered
      // dynamic part's HTML can be swapped for its empty fallback mid-hydration.
      const start = src.indexOf(`import("${spec}")`);
      expect(start).toBeGreaterThan(-1);
      const call = src.slice(start).split(");")[0];
      expect(call).toMatch(/\{\s*ssr:\s*false\s*\}/);
    }
  );

  it("keeps the How this works bar a static import, since it's in the server HTML", () => {
    expect(staticImports).toContain("@/components/tool-frame/how-it-works");
  });
});

describe("ToolPageWrapper on a tool's page", () => {
  it("shows How this works in the first render, server render included", async () => {
    // The guide comes from the tool's route layout, as on the real page.
    const guide = (await getGuide("wsjf"))!;
    const tree = (
      <TooltipProvider>
        <ToolGuideProvider guide={guide}>
          <ToolPageWrapper title="WSJF" description="Weighted shortest job first" toolId="wsjf">
            <p>Board</p>
          </ToolPageWrapper>
        </ToolGuideProvider>
      </TooltipProvider>
    );
    const html = renderToString(tree);
    expect(html).toContain("How this works");
    // The method text itself, not only the bar: a crawler runs no JavaScript.
    expect(html).toContain("When to use it");
    expect(html).toContain("How to run it");
    render(tree);
    expect(screen.getByText("Board")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "How this works" })).toBeInTheDocument();
  });

  it("says under the tool, in Safari, that the work is in no backup", () => {
    localStorage.setItem("agile-toolkit:canvas", JSON.stringify({ state: "x".repeat(3000) }));
    vi.spyOn(window.navigator, "vendor", "get").mockReturnValue("Apple Computer, Inc.");
    vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Safari/605.1.15"
    );
    const page = (toolId?: string) => (
      <TooltipProvider>
        <ToolPageWrapper title="Retro Board" description="Look back together" toolId={toolId}>
          <p>Board</p>
        </ToolPageWrapper>
      </TooltipProvider>
    );
    const { rerender } = render(page("retro"));
    const note = screen.getByRole("complementary", { name: "Backup" });
    expect(note).toHaveTextContent("your work is saved only here");
    expect(
      screen.getByText("Board").compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    // A page that is no tool (the comics, the book) has no work to lose.
    rerender(page());
    expect(screen.queryByRole("complementary", { name: "Backup" })).toBeNull();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("puts the guide between the title and the tool", async () => {
    const guide = (await getGuide("wsjf"))!;
    const { container } = render(
      <TooltipProvider>
        <ToolGuideProvider guide={guide}>
          <ToolPageWrapper title="WSJF" description="Weighted shortest job first" toolId="wsjf">
            <p>Board</p>
          </ToolPageWrapper>
        </ToolGuideProvider>
      </TooltipProvider>
    );
    const header = container.querySelector("header")!;
    const details = container.querySelector("details")!;
    const board = screen.getByText("Board");
    expect(header.compareDocumentPosition(details) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(details.compareDocumentPosition(board) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("hands the page's nextStep to the card under the tool (T020)", async () => {
    // No saved health check: Team Dashboard's rule asks for one.
    useWorkspaceStore.setState({ healthChecks: [], healthDashboards: [] });
    render(
      <TooltipProvider>
        <ToolPageWrapper
          title="Team Dashboard"
          description="Team KPIs"
          toolId="health-dashboard"
          showInsights={false}
          nextStep={{ preview: true }}
        >
          <p>Board</p>
        </ToolPageWrapper>
      </TooltipProvider>
    );
    // The card loads on the client only (next/dynamic), so it comes a moment later.
    const eyebrow = await screen.findByText("Next step for your own data", {}, { timeout: 15_000 });
    expect(eyebrow.closest("aside")).toHaveAccessibleName("Run a squad health check");
  }, 20_000);
});

describe("ToolPageWrapper server render", () => {
  it("renders the tool visible before hydration", () => {
    const html = renderToString(
      <ToolPageWrapper title="Retro Board" description="Run a retrospective" showInsights={false}>
        <p>Board</p>
      </ToolPageWrapper>
    );
    // A framer-motion `initial={{opacity:0}}` used to be serialised into the
    // HTML, leaving every tool page blank until the JS bundle ran.
    expect(html).not.toMatch(/opacity:\s*0/);
    expect(html).toContain("Retro Board");
    expect(html).toContain("Board");
  });
});

/** An element hidden from a compact board's first paint. */

describe("ToolPageWrapper's board layout (a board that is the whole page)", () => {
  // `layout="board"` drops the padding, the header panel and the cards
  // around the tool, keeping one sr-only h1; every other tool keeps the
  // default page layout, unchanged.
  const page = (layout?: "page" | "board") => (
    <ToolPageWrapper
      title="Canvas"
      description="Infinite whiteboard"
      showInsights={false}
      layout={layout}
    >
      <p>Board</p>
    </ToolPageWrapper>
  );

  it("leaves the default layout exactly as it was", () => {
    // The default and an explicit "page" render the same HTML, with one h1
    // and nothing of the board's.
    const html = renderToString(page());
    expect(renderToString(page("page"))).toBe(html);
    expect(html).not.toContain(BOARD_PAGE_ATTR);
    const { container } = render(page());
    expect(container.querySelectorAll("h1")).toHaveLength(1);
  });

  it("is the board and one sr-only h1, marked for the page's CSS", () => {
    const { container } = render(page("board"));
    const root = container.firstElementChild as HTMLElement;
    // No transform runs while the board lays out.
    expect(root).toHaveClass("container-tool", "!p-0", "!max-w-none", "!animate-none");
    expect(root).toHaveAttribute(BOARD_PAGE_ATTR);
    const headings = Array.from(container.querySelectorAll("h1"));
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveClass("sr-only");
    expect(headings[0]).toHaveTextContent("Canvas");
    expect(container.querySelector("header")).toBeNull();
    // globals.css hides the row of sites above it, and its padding below.
    const css = readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
    expect(css).toMatch(
      /html:has\(\[data-board-page\]\) \[data-chrome="network"\] \{\s*display: none !important;/
    );
    expect(css).toMatch(/html:has\(\[data-board-page\]\) #main-content \{\s*padding-bottom: 0;/);
    expect(BOARD_PAGE_ATTR).toBe("data-board-page");
  });

  it("has the guide in the server's HTML, out of sight, and lets it go once loaded", async () => {
    const guide = (await getGuide("wsjf"))!;
    const tree = (
      <TooltipProvider>
        <ToolGuideProvider guide={guide}>
          <ToolPageWrapper
            title="WSJF"
            description="Weighted shortest job first"
            toolId="wsjf"
            layout="board"
          >
            <p>Board</p>
          </ToolPageWrapper>
        </ToolGuideProvider>
      </TooltipProvider>
    );
    const server = document.createElement("div");
    server.innerHTML = renderToString(tree);
    const details = server.querySelector("details")!;
    expect(details).toHaveTextContent(guide.steps[0]);
    expect(details.closest("[hidden]")).not.toBeNull();
    expect(server.querySelector("[hidden]")).toHaveTextContent("Weighted shortest job first");
    const { container } = render(tree);
    expect(container.querySelector("details")).toBeNull();
    expect(screen.getByText("Board")).toBeVisible();
  });
});
