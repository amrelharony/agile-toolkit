import { render, screen } from "@testing-library/react";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { Initials } from "@/components/ink/person-badge";

describe("a person's initials", () => {
  it.each([
    ["PS", ""],
    ["M", ""],
    ["MA", "scale-x-90"],
    ["MW", "scale-x-75"],
    ["山田", "scale-x-75"],
  ])("%s stays inside the ring", (letters, narrower) => {
    render(<Initials>{letters}</Initials>);
    const scale = screen.getByText(letters).className.match(/scale-x-\d+/)?.[0] ?? "";
    expect(scale).toBe(narrower);
  });

  it("is never on a badge under 28 px, where two letters don't fit", () => {
    const src = path.join(process.cwd(), "src");
    const small = readdirSync(src, { recursive: true, encoding: "utf8" })
      .filter((f) => f.endsWith(".tsx"))
      .filter((f) => /<PersonBadge\b[^>]*\bh-[1-6] /.test(readFileSync(path.join(src, f), "utf8")));
    expect(small).toEqual([]);
  });
});
