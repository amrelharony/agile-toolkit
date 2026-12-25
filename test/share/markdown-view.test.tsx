import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { ESCAPING_TOOLS, MarkdownView, parseMarkdown } from "@/components/share/markdown-view";
import { getToolById } from "@/lib/constants/tools";
import { toMarkdown as parkingLotMarkdown } from "@/app/(tools)/parking-lot/markdown";
import { improveToMarkdown } from "@/app/(tools)/improve/markdown";
import { toMarkdown as standupMarkdown } from "@/app/(tools)/standup/markdown";
import { todayLocalISO } from "@/lib/utils/formatters";
import { IMPROVEMENT } from "../stores/phase43-fixtures";

const md = `# Retro — 18 Oct 2026 (Start / Stop / Continue)

## Start
- Pair on the flaky CI job (3 votes)
  - Grouped: run tests in parallel
- Demo on Fridays

## Action items
- [ ] Fix CI — **Sam**
- [x] Book the demo slot

| # | Feature | WSJF |
|---|---|---|
| 1 | Fix card\\|declined message | 12.00 |
| 2 | Saved cards<br>for returning users | 4.00 |

> Make checkout effortless on mobile

See [the guide](/retro) or [bad](javascript:alert(1)).
`;

describe("MarkdownView", () => {
  it("parses the shapes the tool exports emit", () => {
    const types = parseMarkdown(md).map((b) => b.type);
    expect(types).toEqual([
      "heading",
      "heading",
      "list",
      "heading",
      "list",
      "table",
      "quote",
      "paragraph",
    ]);
  });

  it("renders headings, nested lists, checklists, tables, quotes and links as elements", () => {
    render(<MarkdownView markdown={md} />);
    expect(screen.getByRole("heading", { name: /Retro — 18 Oct 2026/ })).toBeInTheDocument();
    expect(screen.getByText("Grouped: run tests in parallel")).toBeInTheDocument();
    expect(screen.getByText("To do:")).toBeInTheDocument();
    expect(screen.getByText("Done:")).toBeInTheDocument();
    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(3);
    // An escaped pipe stays inside its cell.
    expect(within(table).getByText("Fix card|declined message")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "the guide" })).toHaveAttribute("href", "/retro");
  });

  it("wraps long unbroken tokens instead of widening the page, while tables keep scrolling", () => {
    // A 200-character run with no break point (a Docs ID or a hash pasted into
    // a card) widened /s#… to 676px on a 360px phone.
    const longUrl = `https://docs.google.com/document/d/${"a1B2c3D4e5".repeat(16)}/edit`;
    expect(longUrl.length).toBeGreaterThanOrEqual(200);
    const { container } = render(
      <MarkdownView
        markdown={[
          `- ${longUrl}`,
          "",
          longUrl,
          "",
          `> ${longUrl}`,
          "",
          `- [ ] Read ${longUrl}`,
          "",
          "| Link | Owner |",
          "|---|---|",
          `| ${longUrl} | Sam |`,
        ].join("\n")}
      />
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root).toHaveClass("break-words", "min-w-0");

    // Bullet, paragraph, quote and checklist text all inherit the wrap from
    // the root: none of them turns it back off.
    const prose = screen
      .getAllByText((ownText) => ownText.includes(longUrl))
      .filter((el) => !el.closest("table"));
    expect(prose.map((el) => el.tagName)).toEqual(["SPAN", "P", "BLOCKQUOTE", "SPAN"]);
    for (const el of prose) {
      expect(root).toContainElement(el);
      expect(el.closest(".break-normal")).toBeNull();
    }

    // A checklist row is a flex container, so its text span must be allowed
    // to shrink below the token's width.
    const todo = screen.getByText("To do:").parentElement as HTMLElement;
    expect(todo.parentElement).toHaveClass("flex");
    expect(todo).toHaveClass("min-w-0");

    // The table stays in its scroll wrapper and keeps its columns whole.
    const wrapper = screen.getByRole("table").parentElement as HTMLElement;
    expect(wrapper).toHaveClass("overflow-x-auto", "break-normal");
  });

  const text = (markdown: string, escaped = false) => {
    const { container, unmount } = render(<MarkdownView markdown={markdown} escaped={escaped} />);
    const shown = container.textContent;
    const italic = Array.from(container.querySelectorAll("em"), (el) => el.textContent);
    const bold = Array.from(container.querySelectorAll("strong"), (el) => el.textContent);
    unmount();
    return { shown, italic, bold };
  };

  it.each([
    "Rename user_id to team_id",
    "checkout_v2_rollout",
    "Set NEXT_PUBLIC_API_URL",
    "https://x.test/a_b_c",
    "MAX_RETRY_COUNT too low",
    "Support 2*3 and 4*5 layouts",
    "2*3*4",
    "2**8 and 2**16 seats",
    "people * days * focus",
    "_id and _rev stay",
    "__init__ and __main__",
    "نقل user_id إلى team_id",
    "الفريق_أ والفريق_ب",
    // Paths, patterns and footnote marks.
    "GET /users/*/orders/*",
    "src/*.ts, lib/*.ts",
    "src/**/*.ts and lib/**/*.ts",
    "(.*) to (.*)",
    "_.map(_.x)",
    "Login (*) or guest (*)",
    // A backslash somebody typed.
    "Move \\\\fileserver\\teams to the cloud",
    "C:\\Users\\_tmp and \\[a-z\\]",
  ])("shows a name's own underscores and stars: %s", (words) => {
    for (const md of [words, `- ${words}`, `# ${words}`]) {
      expect(text(md)).toEqual({ shown: words, italic: [], bold: [] });
    }
    const { container } = render(<MarkdownView markdown={`| A |\n|---|\n| ${words} |`} />);
    expect(container.querySelector("td")).toHaveTextContent(words);
    expect(container.querySelector("em, strong")).toBeNull();
  });

  it("crosses out what the exports cross out, and leaves other tildes alone", () => {
    const { container } = render(
      <MarkdownView
        markdown={[
          "- **Bo:** ~~Waiting for the user_id **key**~~ (resolved)",
          "",
          "| Item | State |",
          "|---|---|",
          "| ~~Move the retro\\|review~~ | Dropped |",
        ].join("\n")}
      />
    );
    const gone = Array.from(container.querySelectorAll("del"), (el) => el.textContent);
    expect(gone).toEqual(["Waiting for the user_id key", "Move the retro|review"]);
    expect(container).not.toHaveTextContent("~");
    expect(screen.getByRole("listitem")).toHaveTextContent(
      "Bo: Waiting for the user_id key (resolved)"
    );
    for (const words of ["~5 days, ~~ or so", "a~~b~~c", "/home/~~tmp~~", "~~ not this ~~"]) {
      expect(text(words)).toEqual({ shown: words, italic: [], bold: [] });
    }
  });

  it("shows a dropped point, a cleared obstacle and a resolved blocker without their tildes", () => {
    const at = "2026-12-01T09:00:00.000Z";
    const lot = parkingLotMarkdown([
      { id: "p1", text: "Rename the board", status: "dropped", createdAt: at, updatedAt: at },
    ]);
    const improve = improveToMarkdown([
      {
        ...IMPROVEMENT,
        obstacles: [{ id: "o1", text: "Nobody reviews on Fridays", status: "cleared" }],
      },
    ]);
    const now = new Date("2026-12-01T09:00:00");
    const standup = standupMarkdown(
      [
        {
          id: "s1",
          member: "Bo",
          date: todayLocalISO(now),
          yesterday: "",
          today: "",
          blockers: "Waiting for a key",
          blockerResolved: true,
          timestamp: now.getTime(),
        },
      ],
      now
    );
    for (const [markdown, crossedOut] of [
      [lot, "Rename the board"],
      [improve, "Nobody reviews on Fridays"],
      [standup, "Waiting for a key"],
    ]) {
      expect(markdown).toContain(`~~${crossedOut}~~`);
      const { container, unmount } = render(<MarkdownView markdown={markdown} />);
      expect(container.querySelector("del")).toHaveTextContent(crossedOut);
      expect(container).not.toHaveTextContent("~~");
      unmount();
    }
  });

  it("keeps the exports' own bold and italics, with such names inside them", () => {
    expect(text("_yes_, *no* and **so**.")).toEqual({
      shown: "yes, no and so.",
      italic: ["yes", "no"],
      bold: ["so"],
    });
    expect(text('**Do first: "Support 2*3 and 4*5" at 3.00.** Then _(owner: team_id)_')).toEqual({
      shown: 'Do first: "Support 2*3 and 4*5" at 3.00. Then (owner: team_id)',
      italic: ["(owner: team_id)"],
      bold: ['Do first: "Support 2*3 and 4*5" at 3.00.'],
    });
    expect(text("_Credit (https://x.test/a_b_c)_").italic).toEqual([
      "Credit (https://x.test/a_b_c)",
    ]);
    expect(text("**_both_**")).toEqual({ shown: "both", italic: ["both"], bold: ["both"] });
    expect(text("**المالك:** سارة").bold).toEqual(["المالك:"]);
  });

  it("shows a mark that a tool escaped as the character it is", () => {
    // The Notebook, Team Time, Quiz, Card Decks and Audience Wall escape every
    // mark; the Hiring Kit only one that opens a line.
    expect(text("Rename order\\_id \\[draft\\] to new\\_id", true)).toEqual({
      shown: "Rename order_id [draft] to new_id",
      italic: [],
      bold: [],
    });
    expect(text("**2\\*3 grid\\*:** a \\<br\\> tag, C\\\\D", true)).toEqual({
      shown: "2*3 grid*: a <br> tag, C\\D",
      italic: [],
      bold: ["2*3 grid*:"],
    });
    expect(text("- one\n  - two\\_b", true).shown).toBe("onetwo_b");
    expect(text("\\# Not a heading", true).shown).toBe("# Not a heading");
    // Not an escape: a pattern or a path typed as it is, and code.
    expect(text("Match \\d+\\.csv in C:\\temp", true).shown).toBe("Match \\d+\\.csv in C:\\temp");
    expect(text("Run `a\\_b`", true).shown).toBe("Run a\\_b");
    // Every tool escapes a "|", also outside a table.
    expect(text("- Yes \\| No").shown).toBe("Yes | No");
  });

  it("knows which tools escape the marks", () => {
    const TOOLS = path.resolve(__dirname, "../../src/app/(tools)");
    const LIB = path.resolve(__dirname, "../../src/lib");
    // The backslash those tools' markdown.ts puts before a mark other than "|".
    const escapes = (file: string) => {
      const source = existsSync(file) ? readFileSync(file, "utf8") : "";
      return /replace\(\/[^\n]*[*#][^\n]*, "\\\\\$1"\)/.test(source);
    };
    const found = readdirSync(TOOLS).filter((id) =>
      [TOOLS, LIB].some((dir) => escapes(path.join(dir, id, "markdown.ts")))
    );
    expect(found.sort()).toEqual(Array.from(ESCAPING_TOOLS));
    for (const id of found) expect(getToolById(id)?.path, id).toBe(`/${id}`);
  });

  it("shows a code fence as its own lines, without the fence", () => {
    const code = (markdown: string) => {
      const { container, unmount } = render(<MarkdownView markdown={markdown} />);
      const blocks = Array.from(container.querySelectorAll("pre"), (el) => el.textContent);
      const rest = Array.from(container.querySelectorAll("p, h2, h3, h4"), (el) => el.textContent);
      unmount();
      return { blocks, rest };
    };
    const gherkin = "Given a saved card\nWhen I pay\nThen user_id is charged *once*";
    expect(
      code(`### 1. Pay\n\n\`\`\`gherkin\n${gherkin}\n\n${gherkin}\n\`\`\`\n\n### 2. Refund`)
    ).toEqual({ blocks: [`${gherkin}\n\n${gherkin}`], rest: ["1. Pay", "2. Refund"] });
    // It ends a paragraph it follows, and a longer fence holds a shorter one.
    expect(code("Free text\n````gherkin\nGiven ```x```\n```\nThen y\n````\nAfter")).toEqual({
      blocks: ["Given ```x```\n```\nThen y"],
      rest: ["Free text", "After"],
    });
    // Never closed: it runs to the end of the text, and nothing is lost.
    expect(code("Before\n\n```\none\n\ntwo").blocks).toEqual(["one\n\ntwo"]);
  });

  it("never renders HTML or unsafe links from the snapshot", () => {
    const { container } = render(
      <MarkdownView markdown={'<img src=x onerror="alert(1)"> and [x](javascript:alert(1))'} />
    );
    expect(container.querySelector("img")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    expect(container.textContent).toContain('<img src=x onerror="alert(1)">');
  });
});
