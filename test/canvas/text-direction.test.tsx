/**
 * Arabic text on the board, with English words in it ("أضف Login ثم Logout").
 *
 * No object view set a direction, so its words ran from the left and the
 * sentence read back to front. jsdom lays nothing out, so this checks that
 * whatever holds an object's words is one the rule in globals.css sets
 * (unicode-bidi isn't inherited: a parent's does nothing for it), that the
 * fields take their direction from what's typed, and that a text nobody
 * aligned starts on its own side. The order of the words themselves was
 * checked in a browser.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import postcss from "postcss";
import { ObjectRenderer } from "@/app/(tools)/canvas/components/object-renderer";
import { LineLabel } from "@/app/(tools)/canvas/components/line-label";
import { TiptapInlineEditor } from "@/app/(tools)/canvas/components/tiptap-inline-editor";
import { RichContent } from "@/app/(tools)/canvas/components/objects/object-render-primitives";
import { TextStyleSection } from "@/app/(tools)/canvas/components/property-sections/text-sections";
import type { SelectionGroups } from "@/app/(tools)/canvas/components/property-sections/shared";
import { makeText } from "@/app/(tools)/canvas/lib/create-object";
import { exportSvg } from "@/lib/whiteboard/export";
import { textSide } from "@/lib/whiteboard/text-side";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import {
  cardFixture,
  diagramShapeFixture,
  frameFixture,
  kanbanFixture,
  lineFixture,
  mindMapNodeFixture,
  shapeFixture,
  stickyFixture,
  tableFixture,
  textFixture,
  timerFixture,
  votingFixture,
} from "./object-fixtures";

const ARABIC = "أضف Login ثم Logout قبل الأحد.";

const css = readFileSync(path.resolve(__dirname, "../../src/app/globals.css"), "utf8");

/** The selector of what reads in its own text's direction. */
function plaintextSelector(): string {
  const selectors: string[] = [];
  postcss.parse(css).walkDecls("unicode-bidi", (decl) => {
    if (decl.value !== "plaintext" || decl.parent?.type !== "rule") return;
    selectors.push((decl.parent as postcss.Rule).selector);
  });
  return selectors.join(", ") || ":not(*)";
}

const show = (object: WhiteboardObject, editing = false) =>
  render(<ObjectRenderer object={object} selected={false} editing={editing} />).container;

/** The elements that directly hold Arabic words, past bold and links. */
function holders(container: HTMLElement): Element[] {
  const found = new Set<Element>();
  const walk = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    if (!/[\u0600-\u06FF]/.test(walk.currentNode.textContent ?? "")) continue;
    const holder = walk.currentNode.parentElement?.closest(":not(strong, em, u, s, a, code)");
    if (holder) found.add(holder);
  }
  return Array.from(found);
}

const DRAWN: [string, WhiteboardObject][] = [
  ["a sticky", stickyFixture({ content: ARABIC })],
  ["a rich sticky", stickyFixture({ content: `<p>${ARABIC}</p><ul><li>${ARABIC}</li></ul>` })],
  ["a text box", textFixture({ content: ARABIC })],
  ["a shape", shapeFixture("rect", { content: ARABIC })],
  ["a table", tableFixture({ rows: [[ARABIC], [ARABIC]] })],
  [
    "a card",
    cardFixture({ title: ARABIC, description: ARABIC, assignee: "منى", tags: ["دخول Login"] }),
  ],
  ["a mind map topic", mindMapNodeFixture({ text: ARABIC })],
  ["a diagram shape", diagramShapeFixture({ label: ARABIC })],
  ["a frame's name", frameFixture({ label: ARABIC })],
  ["a kanban's names", kanbanFixture({ label: ARABIC, columns: ["قيد Review", "تم"] })],
  ["a vote", votingFixture({ question: ARABIC, options: ["نعم Yes", "لا No"] })],
  ["a timer's label", timerFixture({ label: ARABIC })],
  ["a line's label", lineFixture("line", { label: ARABIC })],
];

describe("text on the board reads in its own direction", () => {
  it.each(DRAWN)("%s", (_name, object) => {
    const found = holders(show(object));
    expect(found.length).toBeGreaterThan(0);
    const selector = plaintextSelector();
    for (const el of found) expect(el.matches(selector), el.outerHTML).toBe(true);
  });

  it("bold words and links stay part of their line", () => {
    // Set apart, an Arabic word in bold at a line's start would no longer
    // make the line an Arabic one.
    const container = show(
      stickyFixture({
        content: `<p><strong>أضف</strong> Login <a href="https://example.com">ثم</a></p>`,
      })
    );
    const selector = plaintextSelector();
    expect(container.querySelector("p")!.matches(selector)).toBe(true);
    for (const el of Array.from(container.querySelectorAll("strong, a"))) {
      expect(el.matches(selector)).toBe(false);
    }
  });
});

describe("a text's side", () => {
  it("is its own language's, unless someone picked one", () => {
    const box = (extra = {}) =>
      show(textFixture({ content: ARABIC, ...extra })).querySelector<HTMLElement>(
        '[data-canvas-object-kind="text"]'
      )!.style.textAlign;
    expect(box()).toBe("start");
    expect(box({ align: "left" })).toBe("left");
    expect(box({ align: "center" })).toBe("center");
  });

  it("isn't picked for a new text box", () => {
    const ctx = { id: "t", boardId: "b", z: 1, now: "2026-01-01T00:00:00.000Z" };
    expect(makeText(ctx as never, { x: 0, y: 0, w: 10, h: 10 })).not.toHaveProperty("align");
  });

  it("is each cell's own in a table, headers too", () => {
    const cells = Array.from(
      show(tableFixture({ rows: [["A"], [ARABIC]] })).querySelectorAll<HTMLElement>("th, td")
    );
    expect(cells.map((c) => c.style.textAlign)).toEqual(cells.map(() => "start"));
    expect(cells.length).toBeGreaterThan(1);
  });

  it("is what the bar shows as picked", () => {
    const bar = (content: string) => (
      <TextStyleSection
        sel={{ texts: [textFixture({ content })] } as unknown as SelectionGroups}
        onPatch={vi.fn()}
      />
    );
    const { rerender } = render(bar(ARABIC));
    expect(screen.getByRole("radio", { name: "Align right" })).toBeChecked();
    rerender(bar("Login first"));
    expect(screen.getByRole("radio", { name: "Align left" })).toBeChecked();
  });

  it("goes by the first letter, past numbers, signs and tags", () => {
    expect(textSide(ARABIC)).toBe("right");
    expect(textSide("<p>- 1. <strong>أضف</strong> Login</p>")).toBe("right");
    expect(textSide("שלום")).toBe("right");
    expect(textSide("Login ثم Logout")).toBe("left");
    // Arabic digits are no letters: the word after them decides.
    expect(textSide("٣ items")).toBe("left");
    expect(textSide("")).toBe("left");
  });
});

describe("a list's bullets and a quote's bar", () => {
  const LIST = `<ul><li><p>${ARABIC}</p></li></ul>`;

  it("go on the side their words start", () => {
    const { container } = render(
      <RichContent html={`<p>Login</p>${LIST}<blockquote><p>${ARABIC}</p></blockquote>`} />
    );
    expect(container.querySelector("ul")).toHaveAttribute("dir", "rtl");
    expect(container.querySelector("blockquote")).toHaveAttribute("dir", "rtl");
    const rich = css.slice(css.indexOf(".wb-rich :is(ul, ol)"), css.indexOf(".wb-rich a {"));
    expect(rich).toContain("padding-inline-start");
    expect(rich).not.toMatch(/(padding|border)-left/);
  });

  it("keep each item beside its bullet, one that starts in the other language too", () => {
    // Set by its own first letter, "Logout" stood at the far side of the note
    // from its bullet, and so did a number.
    const { container } = render(
      <RichContent
        html={`<ul><li><p>أضف Login</p><ol><li><p>Logout</p></li></ol></li><li><p>123</p></li></ul><ol><li><p>Logout ثم</p></li><li><p>مراجعة</p></li></ol>`}
      />
    );
    const [arabic, english] = Array.from(container.querySelectorAll(".wb-rich > :is(ul, ol)"));
    expect(arabic).toHaveAttribute("dir", "rtl");
    // A list within it goes by it.
    expect(arabic.querySelector("ol")).not.toHaveAttribute("dir");
    expect(english).toHaveAttribute("dir", "ltr");
    const side = (dir: string) => {
      const found: string[] = [];
      postcss.parse(css).walkDecls("text-align", (decl) => {
        const rule = decl.parent as postcss.Rule;
        if (rule.selector === `.wb-rich :is(ul, ol)[dir="${dir}"]`) found.push(decl.value);
      });
      return found;
    };
    expect([side("rtl"), side("ltr")]).toEqual([["right"], ["left"]]);
  });

  it("do as it's typed too, and nothing of it is saved", async () => {
    const onCommit = vi.fn();
    const { container, unmount } = render(
      <TiptapInlineEditor initialText={LIST} onCommit={onCommit} label="Sticky note text" />
    );
    await act(async () => {});
    expect(container.querySelector("ul")).toHaveAttribute("dir", "rtl");
    act(() =>
      screen.getByRole("textbox").dispatchEvent(new FocusEvent("focusout", { bubbles: true }))
    );
    expect(onCommit).toHaveBeenCalled();
    for (const [text] of onCommit.mock.calls) expect(text).toBe(LIST);
    unmount();
  });
});

describe("a field on the board takes its direction from what's typed", () => {
  it.each<[string, WhiteboardObject]>([
    ["Shape text", shapeFixture("rect", { content: ARABIC })],
    ["Frame name", frameFixture({ label: ARABIC })],
    ["Card title", cardFixture({ title: ARABIC })],
    ["Mind-map node text", mindMapNodeFixture({ text: ARABIC })],
    ["Diagram shape label", diagramShapeFixture({ label: ARABIC })],
    ["Vote question", votingFixture({ question: ARABIC })],
    ["Timer label", timerFixture({ label: ARABIC })],
    ["Line label", lineFixture("line", { label: ARABIC })],
  ])("%s", (label, object) => {
    show(object, true);
    expect(screen.getByLabelText(label)).toHaveAttribute("dir", "auto");
  });

  it("a connector's label", () => {
    render(
      <svg>
        <LineLabel
          id="c"
          name="Connector"
          at={{ x: 0, y: 0 }}
          label={undefined}
          color="#fff"
          editing
        />
      </svg>
    );
    expect(screen.getByLabelText("Connector label")).toHaveAttribute("dir", "auto");
  });
});

describe("an exported SVG", () => {
  it("reads each line its own way, a text box's from its own side", () => {
    let href = "";
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      href = this.href;
    });
    exportSvg({ id: "board-1", name: "Retro" } as never, [
      textFixture({ x: 0, y: 0, w: 400, h: 27, content: ARABIC }),
    ]);
    click.mockRestore();
    const svg = decodeURIComponent(href);
    expect(svg).toContain("text, tspan, div { unicode-bidi: plaintext }");
    // 40 px of margin, then the box's width.
    expect(svg).toMatch(/text-anchor="end"[^>]*><tspan x="440" /);
  });
});
