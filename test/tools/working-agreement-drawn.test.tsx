import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { CharterSheet } from "@/app/(tools)/working-agreement/charter-sheet";
import { signatories, sealOf } from "@/app/(tools)/working-agreement/charter";
import { coreDay } from "@/app/(tools)/working-agreement/core-day";
import { RoundStrip, signatureOf } from "@/app/(tools)/working-agreement/marks";
import type { CharterConsentVote, CharterRule, CharterVersion } from "@/lib/stores/workspace-types";

/** What the charter's drawings work out from the agreement: who signed, the seal, the core day. */

const rule = (id: string, votes: Record<string, CharterConsentVote>): CharterRule =>
  ({
    id,
    category: "work",
    text: id,
    consent: Object.entries(votes).map(([name, vote]) => ({ name, vote, at: "" })),
  }) as CharterRule;
const team = [{ name: "Ann" }, { name: "Sam" }];

describe("the signatures under the charter", () => {
  it("signs for somebody only once they have consented to every rule", () => {
    const { people, sealed } = signatories(
      [rule("a", { Ann: "consent", Sam: "consent" }), rule("b", { ann: "concern", Sam: "object" })],
      team
    );
    expect(people).toEqual([
      { name: "Ann", signed: true },
      { name: "Sam", signed: false },
    ]);
    expect(sealed).toBe(false);
  });

  it("never signs for somebody who hasn't answered", () => {
    const { people, sealed } = signatories([rule("a", { Ann: "consent" })], team);
    expect(people.map((p) => p.signed)).toEqual([true, false]);
    expect(sealed).toBe(false);
  });

  it("is sealed once every rule has everyone's consent", () => {
    const all = { Ann: "consent", Sam: "concern" } as const;
    expect(signatories([rule("a", all), rule("b", all)], team).sealed).toBe(true);
    expect(signatories([], team)).toEqual({
      people: [
        { name: "Ann", signed: false },
        { name: "Sam", signed: false },
      ],
      sealed: false,
    });
  });

  it("without a team list, has a line for whoever answered", () => {
    const rules = [rule("a", { Kim: "consent", Lou: "consent" }), rule("b", { Kim: "consent" })];
    expect(signatories(rules, []).people).toEqual([
      { name: "Kim", signed: true },
      { name: "Lou", signed: false },
    ]);
    // With one, an outsider stands there only once they have signed.
    expect(signatories(rules, team).people.map((p) => p.name)).toEqual(["Ann", "Sam", "Kim"]);
  });

  it("draws a line for each of twelve people, then a number", () => {
    const crowd = Array.from({ length: 15 }, (_, i) => ({ name: `Person ${i}` }));
    const { container, rerender } = render(
      <CharterSheet rules={[rule("a", {})]} roster={crowd}>
        <p>Rules</p>
      </CharterSheet>
    );
    expect(container.querySelectorAll("[data-signed]")).toHaveLength(11);
    expect(container.textContent).toContain("+4");
    rerender(
      <CharterSheet rules={[rule("a", {})]} roster={crowd.slice(0, 12)}>
        <p>Rules</p>
      </CharterSheet>
    );
    expect(container.querySelectorAll("[data-signed]")).toHaveLength(12);
    expect(container.textContent).not.toContain("+");
  });

  it("signs a name the same way each time, in any alphabet", () => {
    expect(signatureOf("Ann")).toBe(signatureOf(" ann "));
    expect(signatureOf("Ann")).not.toBe(signatureOf("Sam"));
    for (const name of ["Ann", "Élodie", "Żaneta", "Мария", "李", ""]) {
      expect(signatureOf(name)).not.toMatch(/NaN|undefined/);
    }
  });
});

describe("a version's seal", () => {
  const version = (consented: number, extra: Partial<CharterVersion> = {}) =>
    ({
      version: 1,
      publishedAt: "2026-10-01",
      rosterSize: 2,
      rules: [
        {
          id: "a",
          category: "work",
          text: "One",
          consent: { consented, concerns: 0, objections: 0, of: 2 },
        },
      ],
      ...extra,
    }) as CharterVersion;

  it("is there, still to come, or not known", () => {
    expect(sealOf(version(2))).toBe("agreed");
    expect(sealOf(version(1))).toBe("proposed");
    expect(sealOf(version(2, { rosterSize: undefined }))).toBe("unknown");
  });
});

describe("a round's boxes", () => {
  const boxes = (n: number) =>
    render(
      <RoundStrip results={Array.from({ length: n }, () => "working" as const)} />
    ).container.querySelectorAll("svg").length;

  it("has one for each rule while they can be counted, and none past that", () => {
    expect([boxes(0), boxes(1), boxes(24), boxes(25)]).toEqual([0, 1, 24, 0]);
  });
});

describe("the core day", () => {
  const person = (id: string, timeZone: string, start = "09:00", end = "17:00") => ({
    id,
    timeZone,
    start,
    end,
    workingDays: [1, 2, 3, 4, 5],
  });
  const MONDAY = "2026-12-28";

  it("puts everybody's hours on the core hours' own clock", () => {
    const day = coreDay({ start: "14:00", end: "17:00", timeZone: "Europe/London" }, MONDAY, [
      person("lou", "Europe/London"),
      person("noor", "America/New_York"),
      person("sky", "Australia/Sydney"),
    ]);
    expect(day).toMatchObject({ start: 0, end: 24, core: { from: 14, to: 17 } });
    expect(day?.people.get("lou")).toEqual({
      work: [{ from: 9, to: 17 }],
      night: [
        { from: 0, to: 7 },
        { from: 22, to: 24 },
      ],
    });
    expect(day?.people.get("noor")?.work).toEqual([{ from: 14, to: 22 }]);
    // Sydney's Monday is over by 06:00 in London, and its Tuesday starts at 22:00.
    expect(day?.people.get("sky")?.work).toEqual([
      { from: 0, to: 6 },
      { from: 22, to: 24 },
    ]);
  });

  it("runs from noon to noon when the hours pass midnight", () => {
    const day = coreDay({ start: "22:00", end: "02:00", timeZone: "Europe/London" }, MONDAY, [
      person("late", "Europe/London", "20:00", "04:00"),
    ]);
    expect(day).toMatchObject({ start: 12, end: 36, core: { from: 22, to: 26 } });
    expect(day?.people.get("late")?.work).toEqual([{ from: 20, to: 28 }]);
  });

  it("holds hours that start in the morning and pass midnight", () => {
    const core = { start: "10:00", end: "02:00", timeZone: "Europe/London" };
    expect(coreDay(core, MONDAY, [])).toMatchObject({
      start: 6,
      end: 30,
      core: { from: 10, to: 26 },
    });
  });

  it("keeps to the wall clock on the day it changes", () => {
    // London skips from 01:00 to 02:00 on 28 March 2027, and has 01:00 twice on 31 October.
    const core = { start: "09:00", end: "12:00", timeZone: "Europe/London" };
    const sundays = { ...person("lou", "Europe/London"), workingDays: [0] };
    for (const day of ["2027-03-28", "2027-10-31"]) {
      expect(coreDay(core, day, [sundays])?.people.get("lou")).toEqual({
        work: [{ from: 9, to: 17 }],
        night: [
          { from: 0, to: 7 },
          { from: 22, to: 24 },
        ],
      });
    }
  });

  it("leaves out somebody in a zone it doesn't know, and doesn't fall over", () => {
    const core = { start: "14:00", end: "17:00", timeZone: "Europe/London" };
    const day = coreDay(core, MONDAY, [person("lost", "Mars/Olympus"), person("lou", "UTC")]);
    expect(Array.from(day?.people.keys() ?? [])).toEqual(["lou"]);
  });

  it("shows no work on a day off, and nothing without a day or a time", () => {
    const core = { start: "14:00", end: "17:00", timeZone: "Europe/London" };
    const sunday = coreDay(core, "2026-12-27", [person("lou", "Europe/London")]);
    expect(sunday?.people.get("lou")?.work).toEqual([]);
    expect(coreDay(core, null, [])).toBeNull();
    expect(coreDay({ ...core, start: "" }, MONDAY, [])).toBeNull();
  });
});
