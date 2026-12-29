/**
 * The shield over the checklist: six fields, each painted from the bottom to
 * the share of its section's items that are ticked.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { SectionShield, shieldFields } from "@/app/(tools)/ai-safety-checklist/section-shield";
import { ACT_SECTION, ITEM_IDS, SECTIONS, checklistState } from "@/lib/ai-safety/checklist";

afterEach(cleanup);

const EVERY = Array.from(ITEM_IDS);
const ticked = (...ids: string[]) =>
  checklistState({ checks: Object.fromEntries(ids.map((id) => [id, true])) }).sections;
const field = (sections: ReturnType<typeof ticked>, id: string) =>
  shieldFields(sections).find((f) => f.id === id)!;

describe("a field's paint", () => {
  it("stands at the bottom with nothing ticked, and at the top with everything", () => {
    for (const f of shieldFields(ticked())) expect(f).toMatchObject({ share: 0, done: false });
    for (const f of shieldFields(ticked(...EVERY)))
      expect(f).toMatchObject({ share: 1, done: true });
    expect(field(ticked(), "privacy").level).toBe(88);
    expect(field(ticked(...EVERY), "privacy").level).toBe(14);
  });

  it("stands on the notch of the items ticked", () => {
    // Privacy has four items: its field runs from 88 up to 14.
    const { share, level, notches } = field(ticked("pii-scrub", "consent"), "privacy");
    expect(share).toBe(0.5);
    expect(level).toBe(51);
    expect(notches).toEqual([69.5, 51, 32.5]);
    // Security has six: one ticked is the first of its five notches.
    const security = field(ticked("jailbreak"), "security");
    expect(security.notches).toHaveLength(5);
    expect(security.level).toBe(security.notches[0]);
  });

  it("is left out when the section doesn't apply, whatever was ticked in it", () => {
    const sections = checklistState({
      checks: { "act-approval": true, "retrieval-access": true },
      notApplicable: [ACT_SECTION],
    }).sections;
    expect(field(sections, ACT_SECTION)).toMatchObject({ applies: false, share: 0, done: false });
  });
});

it("draws one field a section, with its picture and name, out of a reader's way", () => {
  const { container } = render(<SectionShield sections={ticked("pii-scrub")} />);
  expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
  const fields = Array.from(container.querySelectorAll("[data-field]"));
  expect(fields.map((f) => f.getAttribute("data-field"))).toEqual(SECTIONS.map((s) => s.id));
  expect(fields.map((f) => f.getAttribute("data-share"))).toEqual([
    "0.25",
    "0.00",
    "0.00",
    "0.00",
    "0.00",
    "0.00",
  ]);
  expect(container.querySelectorAll("[data-ink]")).toHaveLength(SECTIONS.length);
  for (const s of SECTIONS) expect(container).toHaveTextContent(s.title);
  expect(container.innerHTML).not.toContain("NaN");
});
