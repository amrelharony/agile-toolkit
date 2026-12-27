import { readFileSync } from "node:fs";
import path from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DataTable } from "@/components/shared/data-table";
import { PeoplePicker, PersonPicker } from "@/components/team/person-picker";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

/**
 * A pasted link or email address has no space to wrap at. On a phone it made
 * 90 pages wider than the screen. The page's rule breaks it where it doesn't
 * fit, and a flex, inline-flex or table cell, which sizes itself to its
 * longest word first, may shrink below it.
 */

const LINK = "https://files.example.com/averylongfilenamewithoutanyspaces/and-more-of-it.pdf";
const css = readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  ""
);
const rule = (selector: RegExp) => css.match(selector)?.[1] ?? "";

describe("a word too long for its box", () => {
  it("breaks anywhere on the page, only when it doesn't fit", () => {
    // `anywhere` here would let every table and flex row squeeze ordinary words.
    expect(rule(/\n\s*body \{([^}]*accent-color[^}]*)\}/)).toMatch(/overflow-wrap: break-word;/);
  });

  it("wraps in a chart's value box, which Recharts keeps on one line", () => {
    const box = rule(/\n\.recharts-default-tooltip \{([^}]*)\}/);
    expect(box).toMatch(/max-width: min\(20rem, 70vw\);/);
    expect(box).toMatch(/white-space: normal !important;/);
    expect(box).toMatch(/overflow-wrap: anywhere;/);
  });

  it("wraps in the note under a person's name", () => {
    render(<PersonPicker label="Owner" value={LINK} onChange={() => {}} />);
    expect(screen.getByText(`“${LINK}” isn’t on the team.`)).toHaveClass("min-w-0");
  });

  it("wraps in a picked person's chip", () => {
    render(<PeoplePicker label="Approvers" values={[LINK]} onChange={() => {}} />);
    expect(screen.getByText(LINK)).toHaveClass("[overflow-wrap:anywhere]");
  });

  it("doesn't widen a form's grid through a label or an error", () => {
    const { container } = render(
      <Field label={`Type of ${LINK}`} error={`“${LINK}” is on the list already.`}>
        {(props) => <Input {...props} />}
      </Field>
    );
    expect(container.firstElementChild).toHaveClass("min-w-0");
  });

  it("wraps in a table's card on a phone", () => {
    render(
      <DataTable
        rows={[{ id: "1", name: "Row", owner: LINK }]}
        rowKey={(r) => r.id}
        columns={[
          { key: "name", header: "Name", cell: (r) => r.name },
          { key: "owner", header: "Owner", cell: (r) => r.owner },
        ]}
      />
    );
    const cell = screen.getAllByText(LINK).find((el) => el.tagName === "DD");
    expect(cell).toHaveClass("min-w-0");
  });
});
