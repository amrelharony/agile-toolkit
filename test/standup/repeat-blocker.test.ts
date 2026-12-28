import { describe, expect, it } from "vitest";
import type { StandupEntry } from "@/lib/stores/workspace-types";
import {
  copiesToReopen,
  copiesToResolve,
  driOn,
  openBlockers,
  resolvedBlockers,
} from "@/lib/standup/blockers";
import {
  allStandupEntries,
  postedEntry as agentPosted,
  standupDigest,
} from "@/lib/standup/entries";
import { digestFallback, digestInput } from "@/lib/standup/digest-ai";
import { generateStandupPrompts } from "@/lib/ai-prompts/standup";
import { countBlockers } from "@/lib/health-dashboard/kpis";
import { editedEntry, entryValues, postedEntry as pagePosted } from "@/app/(tools)/standup/model";
import { standupVerdict } from "@/app/(tools)/standup/verdict";
import { toMarkdown, weeklyMarkdown } from "@/app/(tools)/standup/markdown";

/**
 * The same words from the same person on three days are one blocker, as old
 * as the first day, on every page that counts standup blockers. Closing any
 * day's copy closes it: before, three copies read "3 open blockers" on
 * Standup while the Team Dashboard said one, and Resolve closed one of them.
 */

const MON = "2026-12-14";
const TUE = "2026-12-15";
const WED = "2026-12-16";
const THU = "2026-12-17";

let clock = 0;
const entry = (
  id: string,
  member: string,
  date: string,
  blockers: string,
  extra: Partial<StandupEntry> = {}
): StandupEntry => ({
  id,
  member,
  date,
  yesterday: "y",
  today: "t",
  blockers,
  timestamp: Date.parse(`${date}T09:00:00Z`) + clock++,
  ...extra,
});

describe("who can clear it", () => {
  const dri = (mode: "live" | "async", blockerDri?: string) => ({
    mode,
    ...(blockerDri === undefined ? {} : { blockerDri }),
  });
  const said = (...days: Partial<StandupEntry>[]) =>
    openBlockers(days.map((d, i) => entry(`e${i}`, "Ana", [MON, TUE, WED][i], "Keys", d)))[0];

  it("is whoever the last update that says so names", () => {
    expect(said(dri("async", "Bo"), dri("async", "Cy")).dri).toBe("Cy");
    // The form for a new update starts blank: left blank, it says nothing.
    expect(said(dri("async", "Bo"), dri("async")).dri).toBe("Bo");
    expect(said(dri("async", "Bo"), dri("live")).dri).toBe("Bo");
  });

  it("is nobody once an update took the name away", () => {
    expect(said(dri("async", "Bo"), dri("async", "")).dri).toBeUndefined();
    expect(said(dri("async", "Bo"), dri("async", ""), dri("async")).dri).toBeUndefined();
    expect(said(dri("async", "Bo"), dri("async", ""), dri("async", "Cy")).dri).toBe("Cy");
  });

  it("on an earlier day's card is who was named by then", () => {
    const b = said(dri("async", "Bo"), dri("async", "Cy"), dri("live"));
    expect(b.copies.map((e) => driOn(b, e))).toEqual(["Bo", "Cy", "Cy"]);
  });
});

/** Posting again the same day replaces that day's update; both ways to post follow one rule. */
describe.each([
  [
    "the page",
    (was: StandupEntry, blockers: string, dri?: string, mode: "live" | "async" = "async") =>
      pagePosted(
        { member: "Ana", date: TUE, yesterday: "", today: "t", notes: "", blockers, dri },
        mode,
        was,
        2
      ),
  ],
  [
    "an agent",
    (was: StandupEntry, blockers: string, dri?: string, mode: "live" | "async" = "async") =>
      agentPosted(
        was,
        { member: "Ana", date: TUE, yesterday: "", today: "t", blockers, dri },
        mode,
        "new",
        2
      ),
  ],
])("posted again the same day by %s", (_who, again) => {
  const monday = entry("m", "Ana", MON, "Test keys", { mode: "async", blockerDri: "Bo" });
  const tuesday = (extra: Partial<StandupEntry>) =>
    entry("t", "Ana", TUE, "Test keys", { mode: "async", ...extra });
  const dri = (e: StandupEntry) => openBlockers([monday, e])[0].dri;

  it("with the name left blank, keeps the one given earlier that day", () => {
    expect(dri(again(tuesday({ blockerDri: "Cy" }), "Test keys"))).toBe("Cy");
    expect(dri(again(tuesday({ blockerDri: "Cy" }), "test  keys."))).toBe("Cy");
    // The live form never asks who.
    expect(dri(again(tuesday({ blockerDri: "Cy" }), "Test keys", undefined, "live"))).toBe("Cy");
    expect(dri(again(tuesday({ blockerDri: "Cy" }), "Test keys", "Di"))).toBe("Di");
    // One that said nothing still says nothing: Monday's name stands.
    expect(again(tuesday({}), "Test keys")).not.toHaveProperty("blockerDri");
    expect(dri(again(tuesday({}), "Test keys"))).toBe("Bo");
  });

  it("leaves a name taken away, however the same words are typed", () => {
    for (const words of ["Test keys", "test keys", "Test  keys", "Test keys."]) {
      expect(dri(again(tuesday({ blockerDri: "" }), words)), words).toBeUndefined();
    }
  });

  it("keeps where it was sent and that it was resolved, however the same words are typed", () => {
    const state = {
      blockerResolved: true,
      blockerResolvedAt: `${TUE}T10:00:00.000Z`,
      sentTo: [{ route: "impediment" as const, targetId: "i1", at: `${TUE}T09:30:00.000Z` }],
    };
    expect(again(tuesday(state), "test keys.")).toMatchObject(state);
  });

  it("starts afresh with another blocker, or with none", () => {
    const was = tuesday({ blockerDri: "Cy", blockerResolved: true });
    for (const words of ["Staging is down", "None", ""]) {
      const next = again(was, words);
      expect(next, words).not.toHaveProperty("blockerDri");
      expect(next, words).not.toHaveProperty("blockerResolved");
    }
    const none = tuesday({ blockers: "None", blockerDri: "Cy" });
    expect(again(none, "none")).not.toHaveProperty("blockerDri");
  });
});

describe("the editor", () => {
  const was = entry("t", "Ana", TUE, "Test keys", {
    mode: "async",
    blockerDri: "Cy",
    blockerResolved: true,
  });

  it("takes a name away when it is cleared, and keeps the rest while the words are the same", () => {
    const { dri, ...values } = entryValues(was);
    expect(dri).toBe("Cy");
    const next = editedEntry(was, { ...values, blockers: "test keys." });
    expect(next.blockerDri).toBe("");
    expect(next.blockerResolved).toBe(true);
    const other = editedEntry(was, { ...values, blockers: "Staging is down" });
    expect(other).not.toHaveProperty("blockerDri");
    expect(other).not.toHaveProperty("blockerResolved");
  });
});

const threeDays = () => [
  entry("w", "Ana", WED, "Waiting for the test keys"),
  entry("m", "Ana", MON, "Waiting for the test keys"),
  entry("t", "ana", TUE, "waiting for the  test keys."),
];

describe("the same blocker on several days", () => {
  it("is one blocker, as old as its first day", () => {
    const open = openBlockers(threeDays());
    expect(open).toHaveLength(1);
    expect(open[0].since).toBe(MON);
    expect(open[0].days).toBe(3);
    // Its latest words, and every copy, oldest first.
    expect(open[0].entry.id).toBe("w");
    expect(open[0].copies.map((e) => e.id)).toEqual(["m", "t", "w"]);
  });

  it("stays two blockers for two people, or for different words", () => {
    expect(
      openBlockers([
        entry("a", "Ana", MON, "Waiting for the test keys"),
        entry("b", "Bo", MON, "Waiting for the test keys"),
      ])
    ).toHaveLength(2);
    expect(
      openBlockers([
        entry("a", "Ana", MON, "Waiting for the test keys"),
        entry("b", "Ana", TUE, "Waiting for a review"),
      ])
    ).toHaveLength(2);
    // "None" is no blocker, however often it is said.
    expect(openBlockers([entry("a", "Ana", MON, "None"), entry("b", "Ana", TUE, "n/a")])).toEqual(
      []
    );
  });

  it("is over when a later day's copy was resolved, also in entries saved before", () => {
    // What Resolve left behind until now: only the pressed copy was marked.
    const saved = [
      entry("m", "Ana", MON, "Waiting for the test keys"),
      entry("t", "Ana", TUE, "Waiting for the test keys"),
      entry("w", "Ana", WED, "Waiting for the test keys", { blockerResolved: true }),
    ];
    const read = allStandupEntries(saved, []);
    expect(openBlockers(read)).toEqual([]);
    expect(resolvedBlockers(read)).toHaveLength(1);
    // The stored rows are read, not changed.
    expect(saved[0].blockerResolved).toBeUndefined();
  });

  it("starts again when it is said after being resolved", () => {
    const read = allStandupEntries(
      [
        entry("m", "Ana", MON, "Waiting for the test keys", { blockerResolved: true }),
        entry("w", "Ana", WED, "Waiting for the test keys"),
      ],
      []
    );
    const open = openBlockers(read);
    expect(open).toHaveLength(1);
    expect(open[0].since).toBe(WED);
    expect(copiesToResolve(read, read[1]).map((e) => e.id)).toEqual(["w"]);
    expect(copiesToResolve(read, read[0])).toEqual([]);
  });

  it("reads an older copy as closed by the first resolve after it, not the last", () => {
    const read = allStandupEntries(
      [
        entry("m", "Ana", MON, "Waiting for the test keys"),
        entry("t", "Ana", TUE, "Waiting for the test keys", {
          blockerResolved: true,
          blockerResolvedAt: "2026-12-15T10:00:00.000Z",
        }),
        entry("h", "Ana", THU, "Waiting for the test keys", {
          blockerResolved: true,
          blockerResolvedAt: "2026-12-17T10:00:00.000Z",
        }),
      ],
      []
    );
    expect(resolvedBlockers(read).map((b) => b.copies.map((e) => e.id))).toEqual([
      ["h"],
      ["m", "t"],
    ]);
    expect(copiesToReopen(read, read[2]).map((e) => e.id)).toEqual(["h"]);
    expect(copiesToReopen(read, read[1]).map((e) => e.id)).toEqual(["m", "t", "h"]);
  });

  it("reopens only the pressed copy and later ones where no resolve was noted", () => {
    // Saved before a resolve said when it was: nothing tells the two apart.
    const read = allStandupEntries(
      [
        entry("m", "Ana", MON, "Waiting for the test keys", { blockerResolved: true }),
        entry("h", "Ana", THU, "Waiting for the test keys", { blockerResolved: true }),
      ],
      []
    );
    expect(resolvedBlockers(read)).toHaveLength(1);
    expect(copiesToReopen(read, read[1]).map((e) => e.id)).toEqual(["h"]);
    expect(copiesToReopen(read, read[0]).map((e) => e.id)).toEqual(["m", "h"]);
  });

  it("hands back the same list when nothing needs settling", () => {
    const one = entry("m", "Ana", MON, "Waiting for the test keys");
    expect(allStandupEntries([one], [])[0]).toBe(one);
  });
});

describe("every page says the same", () => {
  it("the Standup sentence", () => {
    expect(standupVerdict({ entries: threeDays(), expected: ["Ana"], today: WED })).toBe(
      "Everyone has posted; 1 open blocker, 2 days old."
    );
  });

  it("the Team Dashboard", () => {
    expect(countBlockers(threeDays(), [], WED, 7).recent).toBe(1);
  });

  it("the day's digest, with its age as of that day", () => {
    expect(standupDigest(threeDays(), WED)).toContain(
      "## Blockers\n- **Ana** (2 days old): Waiting for the test keys\n"
    );
    expect(standupDigest(threeDays(), TUE)).toContain("- **ana** (1 day old): ");
    // Said for the first time that day: as before.
    expect(standupDigest(threeDays(), MON)).toContain("- **Ana**: Waiting for the test keys");
  });

  it("the digest's summary: one open blocker, not one today and two older", () => {
    const input = digestInput({ entries: threeDays(), date: WED, notPosted: [] });
    expect(input.olderBlockers).toEqual([]);
    expect(input.entries[0]).toMatchObject({ member: "Ana", problemDays: 2 });
    const out = digestFallback(input);
    expect(out.headline).toBe("1 update posted; 1 blocker open");
    expect(out.summary).toContain("The oldest open blocker is Ana's, 2 days old: Waiting for");
  });

  it("the digest's summary keeps one said on earlier days only, once", () => {
    const input = digestInput({
      entries: [...threeDays(), entry("b", "Bo", THU, "")],
      date: THU,
      notPosted: [],
    });
    expect(input.olderBlockers).toEqual([
      { member: "Ana", text: "Waiting for the test keys", ageDays: 3 },
    ]);
  });

  it("the day's Markdown and the weekly note", () => {
    const now = new Date(2026, 11, 16, 12);
    expect(toMarkdown(threeDays(), now)).toContain("1 update, 1 open blocker.");
    const week = weeklyMarkdown(threeDays(), now);
    expect(week).toContain("; 1 blocker raised, 1 still open.");
    expect(week).toContain("- **Ana** (2 days old): Waiting for the test keys");
  });

  it("one said again after a resolve counts twice, in the weekly note and the AI prompt", () => {
    const back = (again: Partial<StandupEntry>) => {
      const [first, second] = [
        entry("m", "Ana", MON, "Waiting for the test keys", {
          blockerResolved: true,
          blockerResolvedAt: "2026-12-14T15:00:00.000Z",
        }),
        entry("w", "Ana", WED, "Waiting for the test keys", again),
      ];
      const entries = [first, second];
      const [prompt] = generateStandupPrompts({
        entries,
        members: ["Ana"],
        resolvedBlockers: entries.filter((e) => e.blockerResolved).map((e) => e.id),
      });
      return [weeklyMarkdown(entries, new Date(2026, 11, 16, 12)), prompt.prompt];
    };
    const [week, prompt] = back({});
    expect(week).toContain("; 2 blockers raised, 1 still open.");
    expect(prompt).toContain("Total blockers reported: 2\nUnresolved: 1\nResolved: 1");
    const closed = { blockerResolved: true, blockerResolvedAt: "2026-12-16T15:00:00.000Z" };
    const [weekClosed, promptClosed] = back(closed);
    expect(weekClosed).toContain("; 2 blockers raised, 0 still open.");
    expect(promptClosed).toContain("Total blockers reported: 2\nUnresolved: 0\nResolved: 2");
  });

  it("the weekly note counts the age from before its week too", () => {
    const old = [
      entry("a", "Ana", "2026-12-04", "Waiting for the test keys"),
      entry("w", "Ana", WED, "Waiting for the test keys"),
    ];
    expect(weeklyMarkdown(old, new Date(2026, 11, 16, 12))).toContain("- **Ana** (12 days old):");
  });
});
