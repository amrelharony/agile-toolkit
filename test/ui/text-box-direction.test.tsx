/**
 * Arabic typed into a box starts at the right, as it does on paper; an empty
 * box keeps its English example at the left, and so does what isn't words (a
 * number, a date, an address). jsdom lays nothing out, so this checks what
 * the browser is told; where the words then stand was checked in a browser.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import postcss from "postcss";
import { BlurInput, BlurTextarea } from "@/components/shared/blur-fields";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

const css = postcss.parse(
  readFileSync(path.resolve(__dirname, "../../src/app/globals.css"), "utf8")
);

/** The side the page's base styles start a plain box's text on: the last rule that fits it. */
function side(html: string): string | undefined {
  const host = document.createElement("div");
  host.innerHTML = html;
  const box = host.firstElementChild!;
  let found: string | undefined;
  css.walkRules(/^:where\(/, (rule) => {
    if (!box.matches(rule.selector)) return;
    rule.walkDecls("text-align", (decl) => {
      found = decl.value;
    });
  });
  return found;
}

describe("the shared text boxes", () => {
  it.each([undefined, "text", "search"])("take their side from the words (type %s)", (type) => {
    render(<Input aria-label="Box" type={type} defaultValue="مراجعة صفحة الدفع" />);
    expect(screen.getByLabelText("Box")).toHaveAttribute("dir", "auto");
  });

  it.each(["number", "date", "time", "month", "email", "url", "tel", "password"])(
    "leave a box that holds no words as it was (type %s)",
    (type) => {
      render(<Input aria-label="Box" type={type} />);
      expect(screen.getByLabelText("Box")).not.toHaveAttribute("dir");
    }
  );

  it("do the same for a long text and for the boxes that save when you leave them", () => {
    render(
      <>
        <Textarea aria-label="Notes" />
        <BlurInput aria-label="Name" value="" onCommit={vi.fn()} />
        <BlurTextarea aria-label="Story" value="" onCommit={vi.fn()} />
        <BlurInput aria-label="Points" type="number" value="5" onCommit={vi.fn()} />
      </>
    );
    for (const name of ["Notes", "Name", "Story"]) {
      expect(screen.getByLabelText(name)).toHaveAttribute("dir", "auto");
    }
    expect(screen.getByLabelText("Points")).not.toHaveAttribute("dir");
  });

  it("keep the side a caller chose", () => {
    render(
      <>
        <Input aria-label="Code" dir="ltr" />
        <Textarea aria-label="JSON" dir="ltr" />
      </>
    );
    expect(screen.getByLabelText("Code")).toHaveAttribute("dir", "ltr");
    expect(screen.getByLabelText("JSON")).toHaveAttribute("dir", "ltr");
  });
});

describe("a plain text box", () => {
  it.each(["<textarea></textarea>", "<input>", '<input type="text">', '<input type="search">'])(
    "starts its text where the words do: %s",
    (html) => {
      expect(side(html)).toBe("start");
    }
  );

  it.each(['<input type="number">', '<input type="date">', '<input type="email">', "<select>"])(
    "stays at the left when it holds no words of its own: %s",
    (html) => {
      expect(side(html)).toBe("left");
    }
  );
});
