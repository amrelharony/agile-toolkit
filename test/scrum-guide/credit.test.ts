/**
 * lib/scrum-guide/credit.ts — the one source of the 2020 Scrum Guide's
 * credit (CC BY-SA 4.0 §3(a)), pinned here once. The credit box, copied
 * parts, Amr's read_section, the export and the generated module's header
 * all read it, so none of them pins its own copy.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GUIDE_ATTRIBUTION } from "@/lib/scrum-guide/credit";

describe("the Scrum Guide's credit", () => {
  it("says who made it, its © line, its licence, its source, that it is unchanged and that we're not endorsed", () => {
    expect(GUIDE_ATTRIBUTION.text).toBe(
      "The 2020 Scrum Guide™ by Ken Schwaber and Jeff Sutherland. © 2020 Ken Schwaber and Jeff Sutherland. Offered under the Creative Commons Attribution-ShareAlike 4.0 International licence (CC BY-SA 4.0). Shown here unchanged, from scrumguides.org. The notes marked 'From the toolkit' are ours and not part of the Guide. This site isn't connected with or endorsed by the Guide's authors."
    );
  });

  it("has a short form for a copied part", () => {
    expect(GUIDE_ATTRIBUTION.short).toBe(
      "From The 2020 Scrum Guide™ by Ken Schwaber and Jeff Sutherland, © 2020 Ken Schwaber and Jeff Sutherland, under CC BY-SA 4.0, shown unchanged (scrumguides.org)."
    );
  });

  it("links the licence's legal code and the Guide's page, over https", () => {
    expect(GUIDE_ATTRIBUTION.licenceUrl).toBe(
      "https://creativecommons.org/licenses/by-sa/4.0/legalcode"
    );
    expect(GUIDE_ATTRIBUTION.sourceUrl).toBe("https://scrumguides.org/scrum-guide.html");
    expect(GUIDE_ATTRIBUTION.title).toBe("The 2020 Scrum Guide™");
    expect(GUIDE_ATTRIBUTION.copyright).toBe("© 2020 Ken Schwaber and Jeff Sutherland");
  });

  it("has every part inside the whole credit", () => {
    const { text, title, authors, copyright, licence, notes, endorsement } = GUIDE_ATTRIBUTION;
    for (const part of [title, authors, copyright, licence, notes, endorsement]) {
      expect(text).toContain(part);
    }
  });

  it("has no imports, so the importer script can load it on its own", () => {
    const source = readFileSync(path.join(process.cwd(), "src/lib/scrum-guide/credit.ts"), "utf8");
    expect(source).not.toMatch(/^import /m);
  });
});
