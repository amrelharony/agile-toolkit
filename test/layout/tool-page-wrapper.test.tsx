import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToString } from "react-dom/server";
import { render, screen } from "@testing-library/react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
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
const HIDDEN_ON_COMPACT = '[class~="compact-board:!hidden"]';

describe("ToolPageWrapper's board layout (a board that is the whole page on a phone)", () => {
  // Mobile-first Canvas PR 7: on a compact board the canvas is the page.
  // `layout="board"` drops the padding, the header panel and the cards
  // around the tool there, keeping one sr-only h1; every other tool keeps
  // the default page layout, unchanged.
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
    // and none of the compact classes.
    const html = renderToString(page());
    expect(renderToString(page("page"))).toBe(html);
    expect(html).not.toContain("compact-board:");
    const { container } = render(page());
    expect(container.querySelectorAll("h1")).toHaveLength(1);
  });

  it("keeps a single h1 for each layout of the board page", () => {
    const { container } = render(page("board"));
    const root = container.firstElementChild as HTMLElement;
    expect(root).toHaveClass(
      "container-tool",
      "compact-board:!p-0",
      "compact-board:!max-w-none",
      // No transform runs while the board lays out.
      "compact-board:!animate-none"
    );
    const headings = Array.from(container.querySelectorAll("h1"));
    expect(headings).toHaveLength(2);
    const [srOnly, visible] = headings;
    // A compact board: the header panel is display:none, the sr-only h1
    // shows. Wider: the other way round. Never both, never neither.
    expect(srOnly).toHaveClass("sr-only", "hidden", "compact-board:block");
    expect(srOnly).toHaveTextContent("Canvas");
    const header = container.querySelector("header")!;
    expect(header).toContainElement(visible);
    expect(header).toHaveClass("compact-board:!hidden");
    expect(header).not.toContainElement(srOnly);
  });

  it("hides the cards around the tool on a compact board from the first paint", async () => {
    const guide = (await getGuide("wsjf"))!;
    const { container } = render(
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
    // How this works, wrapped so CSS hides it before hydration knows.
    const details = container.querySelector("details")!;
    expect(details.closest(HIDDEN_ON_COMPACT)).not.toBeNull();
    // The tool itself never is.
    expect(screen.getByText("Board").closest(HIDDEN_ON_COMPACT)).toBeNull();
  });
});
