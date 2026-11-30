/**
 * The 2020 Scrum Guide's credit: the one source of it. The credit box, every
 * copied part, Amr's read_section, the export and the generated
 * guide-2020.ts's header (scripts/import-scrum-guide.mjs) all use it, and
 * test/scrum-guide/credit.test.ts pins it once. It is a licence notice
 * (CC BY-SA 4.0 §3(a): the creators, the © notice, the licence and its
 * address, the source, and that the text is unchanged), not a privacy line,
 * so it isn't in lib/site/disclosures.ts.
 *
 * A contract module of the tools plan's phase 3 base: no imports, and
 * frozen. Wording for owner approval (P3.5 Wording 1).
 */

const TITLE = "The 2020 Scrum Guide™";
const AUTHORS = "Ken Schwaber and Jeff Sutherland";
const COPYRIGHT = `© 2020 ${AUTHORS}`;
const LICENCE = "Creative Commons Attribution-ShareAlike 4.0 International licence (CC BY-SA 4.0)";
const NOTES = "The notes marked 'From the toolkit' are ours and not part of the Guide.";
const ENDORSEMENT = "This site isn't connected with or endorsed by the Guide's authors.";

export const GUIDE_ATTRIBUTION = {
  title: TITLE,
  authors: AUTHORS,
  /** The Guide's own © line. */
  copyright: COPYRIGHT,
  licence: LICENCE,
  licenceShort: "CC BY-SA 4.0",
  /** The licence's legal code, which carries its warranty disclaimer. */
  licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0/legalcode",
  source: "scrumguides.org",
  sourceUrl: "https://scrumguides.org/scrum-guide.html",
  unchanged: "Shown here unchanged, from scrumguides.org.",
  notes: NOTES,
  endorsement: ENDORSEMENT,
  /** The whole credit, as plain text (the box links the licence and the source). */
  text: `${TITLE} by ${AUTHORS}. ${COPYRIGHT}. Offered under the ${LICENCE}. Shown here unchanged, from scrumguides.org. ${NOTES} ${ENDORSEMENT}`,
  /** The credit under a copied part or a quote. */
  short: `From ${TITLE} by ${AUTHORS}, ${COPYRIGHT}, under CC BY-SA 4.0, shown unchanged (scrumguides.org).`,
} as const;
