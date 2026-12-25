/**
 * lib/interviews/model: themes counted per participant, the quotes behind a
 * tag, stable pseudonyms with redacted context and quotes, and what raising
 * a quote as an opportunity hands over (the participant's name read as
 * "the participant").
 */

import { describe, expect, it } from "vitest";
import type { Interview, InterviewQuote, TreeNode } from "@/lib/stores/workspace-types";
import {
  UI_ID,
  anonymiseInterviews,
  anonymiseLog,
  normTag,
  normTags,
  participantCount,
  participantKey,
  quoteOpportunitySource,
  quotesTagged,
  renameChangedParticipants,
  renameInLog,
  renameMentions,
  sentOpportunity,
  themeCounts,
  withoutName,
} from "@/lib/interviews/model";
import { anonymisedById, forExport } from "@/app/(tools)/user-interviews/view";

const q = (id: string, tags: string[], text = `quote ${id}`): InterviewQuote => ({
  id,
  text,
  tags,
});
const iv = (
  id: string,
  participant: string,
  quotes: InterviewQuote[],
  over: Partial<Interview> = {}
): Interview => ({
  id,
  date: "2026-10-14",
  participant,
  quotes,
  ...over,
});

describe("tags", () => {
  it("normalise to trimmed lower case, each once", () => {
    expect(normTag("  UX ")).toBe("ux");
    expect(normTags(["UX", "ux ", " ", "Pricing", "pricing"])).toEqual(["ux", "pricing"]);
  });
});

describe("participants", () => {
  it("match by name ignoring case and spacing; an unnamed interview is its own", () => {
    expect(participantKey(iv("i1", "  Ana   Silva ", []))).toBe("ana silva");
    expect(participantKey(iv("i2", "", []))).toBe("#i2");
    expect(
      participantCount([iv("a", "Ana", []), iv("b", "ana", []), iv("c", "", []), iv("d", " ", [])])
    ).toBe(3);
  });
});

describe("themeCounts", () => {
  const log = [
    iv("i1", "Ana", [q("q1", ["pricing"]), q("q2", ["Pricing"]), q("q3", ["pricing", "pricing"])]),
    iv("i2", "Ben", [q("q4", ["onboarding"])]),
    iv("i3", "Cy", [q("q5", ["onboarding", "pricing"])]),
    iv("i4", "Dee", [q("q6", ["onboarding"])]),
    iv("i5", "ana", [q("q7", ["onboarding"])]),
  ];

  it("counts a theme per participant, then per quote", () => {
    expect(themeCounts(log)).toEqual([
      { tag: "onboarding", participants: 4, quotes: 4 },
      { tag: "pricing", participants: 2, quotes: 4 },
    ]);
  });

  it("breaks a tie by quotes, then by name", () => {
    expect(
      themeCounts([iv("i1", "A", [q("q1", ["b", "a"]), q("q2", ["c"]), q("q3", ["c"])])]).map(
        (t) => t.tag
      )
    ).toEqual(["c", "a", "b"]);
  });

  it("is empty with no tags", () => {
    expect(themeCounts([iv("i1", "A", [q("q1", [])])])).toEqual([]);
    expect(themeCounts([])).toEqual([]);
  });

  it("lists the quotes behind a tag with their interview", () => {
    const found = quotesTagged(log, " PRICING ");
    expect(found.map((f) => [f.interview.id, f.quote.id])).toEqual([
      ["i1", "q1"],
      ["i1", "q2"],
      ["i1", "q3"],
      ["i3", "q5"],
    ]);
    expect(quotesTagged(log, " ")).toEqual([]);
  });
});

describe("anonymiseInterviews", () => {
  it("gives each participant a stable pseudonym by their first interview, oldest first", () => {
    // The log as stored, newest logged at the front; the output keeps its order.
    const out = anonymiseInterviews([
      iv("i4", "", [], { date: "2026-10-16" }),
      iv("i3", " ben ", [], { date: "2026-10-15" }),
      iv("i2", "Ana", [], { date: "2026-10-14" }),
      iv("i1", "Ben", [], { date: "2026-10-12" }),
    ]);
    expect(out.map((i) => [i.id, i.participant])).toEqual([
      ["i4", "Participant 3"],
      ["i3", "Participant 1"],
      ["i2", "Participant 2"],
      ["i1", "Participant 1"],
    ]);
  });

  it("numbers one day's interviews in the order they were logged, so a new one renumbers no one", () => {
    const names = (list: Interview[]) =>
      Object.fromEntries(anonymiseInterviews(list).map((i) => [i.id, i.participant]));
    // Ana, then Ben, logged on one day: each new interview goes to the front of the log.
    const ana = iv("ana", "Ana", []);
    const ben = iv("ben", "Ben", []);
    const cara = iv("cara", "Cara", []);
    expect(names([ana])).toEqual({ ana: "Participant 1" });
    expect(names([ben, ana])).toEqual({ ben: "Participant 2", ana: "Participant 1" });
    expect(names([cara, ben, ana])).toEqual({
      cara: "Participant 3",
      ben: "Participant 2",
      ana: "Participant 1",
    });
    // A backdated interview takes its day's place among the older ones.
    const early = iv("early", "Dee", [], { date: "2026-10-01" });
    expect(names([early, cara, ben, ana])).toMatchObject({
      early: "Participant 1",
      ana: "Participant 2",
    });
  });

  it("numbers the same through the page's oldest-first copy (a stable sort by day)", () => {
    const log = [
      iv("c", "Cara", []),
      iv("old", "Old", [], { date: "2026-10-02" }),
      iv("b", "Ben", []),
      iv("a", "Ana", []),
    ];
    const byDay = [...log].sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
    const of = (list: Interview[]) =>
      Object.fromEntries(anonymiseInterviews(list).map((i) => [i.id, i.participant]));
    expect(of(byDay)).toEqual(of(log));
    expect(of(log)).toEqual({
      old: "Participant 1",
      a: "Participant 2",
      b: "Participant 3",
      c: "Participant 4",
    });
  });

  it("keeps the page's export pseudonyms when another interview is logged on the same day", () => {
    const ana = iv("ana", "Ana", []);
    const ben = iv("ben", "Ben", []);
    const cara = iv("cara", "Cara", []);
    const exported = (log: Interview[]) =>
      Object.fromEntries(forExport(log, true).map((i, n) => [log[n].id, i.participant]));
    expect(exported([ben, ana])).toEqual({ ben: "Participant 2", ana: "Participant 1" });
    expect(exported([cara, ben, ana])).toEqual({
      cara: "Participant 3",
      ben: "Participant 2",
      ana: "Participant 1",
    });
    expect(anonymisedById([cara, ben, ana]).get("ana")?.participant).toBe("Participant 1");
  });

  it("redacts the context and every quote, and keeps tags so themes still count", () => {
    const [out] = anonymiseInterviews([
      iv("i1", "Ana", [q("q1", ["pricing"], "Mail me at ana@example.com")], {
        context: "Call +44 20 7946 0958 to follow up",
      }),
    ]);
    expect(out.context).not.toContain("7946");
    expect(out.context).toContain("[redacted:phone]");
    expect(out.quotes[0].text).toBe("Mail me at [redacted:email]");
    expect(out.quotes[0].tags).toEqual(["pricing"]);
    expect(JSON.stringify(out)).not.toContain("Ana");
  });

  it("adds no context an interview didn't have", () => {
    expect(anonymiseInterviews([iv("i1", "Ana", [])])[0]).not.toHaveProperty("context");
  });

  it("replaces the participant's own name in the context and the quotes with the pseudonym", () => {
    const out = anonymiseInterviews([
      iv("i1", "Ben", [], { date: "2026-10-13" }),
      iv("i2", "Dana Lee", [q("q1", [], "As dana LEE put it: Dana's team waits a week.")], {
        context: "Dana Lee, ops lead. dana@example.com. DANA joined late.",
      }),
    ]);
    expect(out[1].context).toBe(
      "Participant 2, ops lead. [redacted:email]. Participant 2 joined late."
    );
    expect(out[1].quotes[0].text).toBe(
      "As Participant 2 put it: Participant 2's team waits a week."
    );
    expect(JSON.stringify(out[1])).not.toMatch(/dana|lee/i);
  });

  it("takes out the whole name of a label typed with the Arabic comma or semicolon", () => {
    for (const mark of ["\u060C", "\u061B"]) {
      const label = `سارة أحمد${mark} مديرة المبيعات`;
      const [out] = anonymiseInterviews([
        iv("i1", label, [q("q1", [], "سارة أحمد قالت إنه بطيء"), q("q2", [], `قالت ${label}`)]),
      ]);
      expect(out.quotes[0].text).toBe("Participant 1 قالت إنه بطيء");
      expect(JSON.stringify(out)).not.toMatch(/سارة|أحمد/);
    }
    // One left at the end of the label is no part of the name.
    const [ben] = anonymiseInterviews([iv("i1", "Ben\u060C", [q("q1", [], "Ask Ben")])]);
    expect(ben.quotes[0].text).toBe("Ask Participant 1");
  });
});

describe("a role written first", () => {
  const label = "Engineering Manager, Dana Lee";
  const arabic = "مديرة المنتج، سارة علي";
  const log = [
    iv("i1", label, [q("q1", ["dana", "engineering"], "Dana Lee waits. Dana asked twice.")], {
      date: "2026-10-01",
      context: "Dana runs engineering.",
    }),
    iv("i2", arabic, [q("q2", ["سارة", "مقابلة_وسارة"], "منى وسارة طلبتا التقرير")], {
      date: "2026-10-02",
    }),
  ];

  it("leaves no name in the anonymised copy, notes, quotes and tags", () => {
    const out = anonymiseInterviews(log);
    expect(JSON.stringify(out)).not.toMatch(/dana|\blee\b|سارة|علي/i);
    expect(out[0].context).toBe("Participant 1 runs engineering.");
    expect(out[0].quotes[0]).toMatchObject({
      text: "Participant 1 waits. Participant 1 asked twice.",
      tags: ["participant 1", "engineering"],
    });
    expect(out[1].quotes[0]).toMatchObject({
      text: "منى وParticipant 2 طلبتا التقرير",
      tags: ["participant 2", "مقابلة_وparticipant 2"],
    });
  });

  it("leaves none behind a rename, nor in what goes to the Opportunity Tree", () => {
    for (const i of log) {
      const raised = quoteOpportunitySource(i.quotes[0], i).title;
      expect(raised).toMatch(/the participant/i);
      const { interview, changed } = renameMentions({ ...i, participant: "P7" }, i.participant);
      expect(changed).toBeGreaterThan(0);
      expect(`${raised}${JSON.stringify(interview)}`).not.toMatch(/dana|\blee\b|سارة/i);
    }
    // The name goes, the role it was typed with stays a word of the notes.
    const { interview } = renameMentions({ ...log[0], participant: "Customer 3" }, label);
    expect(interview.context).toBe("Customer 3 runs engineering.");
    // From a label to a label, the name reads as the new one's name.
    const again = renameMentions({ ...log[0], participant: "Product Owner, Nora Ali" }, label);
    expect(again.interview.quotes[0].text).toBe("Nora Ali waits. Nora asked twice.");
  });

  it("writes no one's name over another part of the label that is still said", () => {
    const text = "Acme Corp lost data. Dana Lee waits.";
    const read = (old: string, participant: string) =>
      renameMentions({ ...log[0], participant, context: text }, old).interview.context;
    expect(read("Dana Lee, Acme Corp", "Dana Lee")).toBe(text);
    expect(read("Dana Lee, Acme Corp", "Nora Ali, Acme Corp")).toBe(
      "Acme Corp lost data. Nora Ali waits."
    );
    expect(read("Dana Lee, Acme Corp", "Dana Lee, Globex")).toBe(
      "Globex lost data. Dana Lee waits."
    );
    // A name given up for a pseudonym takes everything it was typed with.
    expect(read("Acme Corp, Dana Lee", "Customer 3")).toBe(
      "Customer 3 lost data. Customer 3 waits."
    );
  });
});

describe('two people joined by an Arabic "and", written on the second name', () => {
  const said = (label: string, text: string) => withoutName(text, label, "P1");

  it("leaves neither name in the anonymised copy, as in English", () => {
    expect(said("Sara and Mona", "Sara said so, and Mona agreed.")).toBe(
      "P1 said so, and P1 agreed."
    );
    expect(said("سارة ومنى", "قالت سارة ووافقت منى")).toBe("قالت P1 ووافقت P1");
    expect(said("سارة أحمد ومنى علي، مديرة المنتج", "منى علي هنا، وسارة أحمد أيضًا")).toBe(
      "P1 هنا، وP1 أيضًا"
    );
    expect(said("سارة ومها ونور", "نور ومها وسارة")).toBe("P1 وP1 وP1");
    expect(said("م. سارة ود. منى", "منى وسارة")).toBe("P1 وP1");
    const log = [iv("i1", "سارة ومنى", [q("q1", ["منى", "الدفع"])])];
    expect(anonymiseInterviews(log)[0].quotes[0].tags).toEqual(["participant 1", "الدفع"]);
  });

  it("reads a role after the and as a role, so the name behind it goes", () => {
    expect(said("مدير ومصمم أحمد", "أحمد قال إنه بطيء")).toBe("P1 قال إنه بطيء");
  });

  it("takes no everyday word for part of a name that begins with a waw", () => {
    // Waly and Wagdy: without the first letter, "to" and "serious".
    expect(said("محمد والي", "ذهب محمد إلى المكتب")).toBe("ذهب P1 إلى المكتب");
    expect(said("محمد وجدي", "قال محمد إن الأمر جدي")).toBe("قال P1 إن الأمر جدي");
  });

  it("renames each to the one in their place", () => {
    const renamed = (from: string, participant: string, text: string) =>
      renameMentions(iv("i", participant, [q("q", [], text)]), from).interview.quotes[0].text;
    expect(renamed("سارة ومنى", "Customer 3", "منى سألت سارة")).toBe("Customer 3 سألت Customer 3");
    expect(renamed("سارة ومنى", "سارة وهدى", "منى سألت سارة")).toBe("هدى سألت سارة");
    // One dropped from the label stays as typed, as "Dana Lee, Acme" cut to "Dana Lee" does.
    expect(renamed("سارة ومنى", "سارة", "منى سألت سارة")).toBe("منى سألت سارة");
    expect(renamed("محمد وليد", "كريم سالم", "محمد وليد هنا. محمد قال")).toBe(
      "كريم سالم هنا. كريم قال"
    );
  });
});

describe("anonymised tags", () => {
  const log = [
    iv("n", "Nora Orbit", [q("q1", ["exports", "Nora Orbit", "channel@example.com", "sam"])], {
      date: "2026-10-15",
    }),
    iv("s", "Sam, engineering manager", [q("q2", ["nora", "call +1 202-555-0142", "PM"])], {
      date: "2026-10-12",
    }),
  ];

  it("take out emails, phone numbers and any participant's name, as their pseudonym", () => {
    const [nora, sam] = anonymiseInterviews(log);
    expect(nora.quotes[0].tags).toEqual([
      "exports",
      "participant 2",
      "[redacted:email]",
      "participant 1",
    ]);
    // A first name reads as its owner; a role word is no one's name.
    expect(sam.quotes[0].tags).toEqual(["participant 2", "call [redacted:phone]", "pm"]);
    expect(JSON.stringify([nora, sam])).not.toMatch(/nora|orbit|\bsam\b|example\.com|0142/i);
  });

  it("read a theme the way the quotes' tags read, and never merge counts", () => {
    const { tag } = anonymiseLog(log);
    expect(tag(" NORA orbit ")).toBe("participant 2");
    expect(tag("pricing")).toBe("pricing");
    // Counted from the stored tags first: two emails stay two themes.
    const two = [
      iv("a", "Ana", [q("q1", ["a@example.com"])]),
      iv("b", "Ben", [q("q2", ["b@example.com"])]),
    ];
    expect(themeCounts(two)).toHaveLength(2);
    expect(themeCounts(two).map((t) => anonymiseLog(two).tag(t.tag))).toEqual([
      "[redacted:email]",
      "[redacted:email]",
    ]);
  });

  it('find a name joined by "_", "-" or "." too, never inside a word', () => {
    const { tag } = anonymiseLog([iv("n", "Nora Orbit", [])]);
    expect(["nora_orbit", "Nora-Orbit", "nora.orbit", "nora_feedback"].map(tag)).toEqual([
      "participant 1",
      "participant 1",
      "participant 1",
      "participant 1_feedback",
    ]);
    // Control: a surname alone, or a name inside a word, names no one.
    expect(["orbit", "norao", "follow_up"].map(tag)).toEqual(["orbit", "norao", "follow_up"]);
    // A rename finds them the same way, so it leaves none behind.
    const renamed = iv("n", "Customer 3", [q("q", ["nora_orbit", "nora-feedback", "follow_up"])]);
    expect(renameInLog([renamed], "n", "Nora Orbit").interviews[0].quotes[0].tags).toEqual([
      "customer 3",
      "customer 3-feedback",
      "follow_up",
    ]);
  });

  it("prefer a participant's whole name to another's first name", () => {
    const { tag } = anonymiseLog([
      iv("a", "Sam", [], { date: "2026-10-01" }),
      iv("b", "Sam Lee", [], { date: "2026-10-02" }),
    ]);
    expect(tag("sam")).toBe("participant 1");
    expect(tag("sam lee")).toBe("participant 2");
  });
});

describe("renameMentions", () => {
  const nora = iv("n", "Customer 3", [q("q1", ["x"], "Nora said the export is slow.")], {
    context: "Nora Orbit runs the pilot; mail nora@example.com. NORA agreed.",
  });

  it("replaces the old name in the context and quotes with the new one, and counts them", () => {
    const { interview, changed } = renameMentions(nora, "Nora Orbit");
    expect(changed).toBe(3);
    expect(interview.context).toBe(
      "Customer 3 runs the pilot; mail nora@example.com. Customer 3 agreed."
    );
    expect(interview.quotes[0]).toEqual({
      ...nora.quotes[0],
      text: "Customer 3 said the export is slow.",
    });
    // Then the anonymiser, which knows only the new name, leaves no old one.
    expect(JSON.stringify(anonymiseInterviews([interview]))).not.toMatch(/nora|orbit/i);
  });

  it("maps a name to a name and a label to a label", () => {
    const i = iv("i", "Priya Shah, PM", [
      q("q", [], "Dana Lee, PM said so. Then Dana Lee and Dana left."),
    ]);
    expect(renameMentions(i, "Dana Lee, PM").interview.quotes[0].text).toBe(
      "Priya Shah, PM said so. Then Priya Shah and Priya left."
    );
  });

  it("changes nothing that already reads as the new name", () => {
    const text = "Sam said so. Nora Orbit agreed.";
    const run = (to: string, from: string) => renameMentions(iv("i", to, [q("q", [], text)]), from);
    // A change of case.
    expect(run("sam", "Sam")).toEqual({
      interview: iv("i", "sam", [q("q", [], text)]),
      changed: 0,
    });
    // A longer name: "Nora Orbit" isn't "Nora Orbit Orbit".
    expect(run("Nora Orbit", "Nora").changed).toBe(0);
    // A new role on the same name.
    expect(run("Sam, product lead", "Sam, engineering manager").changed).toBe(0);
    // No usable old name.
    expect(run("Customer 3", "").changed).toBe(0);
  });

  it("leaves an interview with no mention as it was", () => {
    const i = iv("i", "Customer 4", [q("q", [], "Exports are slow.")]);
    expect(renameMentions(i, "Priya")).toEqual({ interview: i, changed: 0 });
    expect(renameMentions(i, "Priya").interview).toBe(i);
  });

  it("replaces the old name in the tags too, stored as tags are", () => {
    const tagged = iv("n", "Customer 3", [
      q("q1", ["exports", "nora orbit", "nora"], "Exports are slow."),
    ]);
    const { interview, changed } = renameMentions(tagged, "Nora Orbit");
    expect(changed).toBe(2);
    expect(interview.quotes[0]).toEqual({ ...tagged.quotes[0], tags: ["exports", "customer 3"] });
    // The anonymised copy, which looks for the new name only, names no one.
    expect(JSON.stringify(anonymiseInterviews([interview]))).not.toMatch(/nora|orbit/i);
  });

  it("replaces the old name in any case, as the anonymiser masked it before", () => {
    const cases: [string, Interview][] = [
      // A first name typed in lower case.
      [
        "Nora Orbit",
        iv("n", "Customer 3", [q("q", [], "nora said the export is slow.")], {
          context: "met nora at the pilot.",
        }),
      ],
      // A label typed in capitals, its name capitalised in the quote.
      ["NORA ORBIT", iv("n", "Customer 3", [q("q", [], "Nora said the export is slow.")])],
      // A one-word label, in lower case in the quote.
      ["Nora", iv("n", "P7", [q("q", [], "we asked nora about exports.")])],
      // A handle and a link.
      ["Nora Orbit", iv("n", "Customer 3", [q("q", [], "@nora on chat, example.com/nora/.")])],
    ];
    for (const [from, renamed] of cases) {
      // Before the rename, the anonymised copy masked every one of them.
      const before = { ...renamed, participant: from };
      expect(JSON.stringify(anonymiseInterviews([before])), from).not.toMatch(/nora/i);
      const { interview, changed } = renameMentions(renamed, from);
      expect(changed, from).toBeGreaterThan(0);
      expect(JSON.stringify(anonymiseInterviews([interview])), from).not.toMatch(/nora/i);
      expect(quoteOpportunitySource(interview.quotes[0], interview).title, from).not.toMatch(
        /nora/i
      );
    }
    // An ordinary word that is also the name changes too; the page counts
    // it first and offers Undo after.
    const may = renameMentions(
      iv("m", "Customer 3", [q("q", [], "We may ship in May.")]),
      "May Chen"
    );
    expect(may.interview.quotes[0].text).toBe("We Customer 3 ship in Customer 3.");
    expect(may.changed).toBe(2);
  });
});

describe("renameInLog", () => {
  const log = [
    iv("n", "Customer 3", [q("q1", ["exports", "nora"], "Nora said so.")]),
    iv("s", "Sam", [q("q2", ["nora orbit", "pricing"], "Sam agreed with Nora.")]),
    iv("x", "Nora Smith", [q("q3", ["nora", "nora smith"], "Slow.")]),
  ];

  it("replaces the old name in every interview's tags, and lists each tag", () => {
    const { interviews, text, tags, tagged } = renameInLog(log, "n", "Nora Orbit");
    expect(interviews[0].quotes[0]).toEqual({
      id: "q1",
      text: "Customer 3 said so.",
      tags: ["exports", "customer 3"],
    });
    // Only the tags of the others: their notes never named this participant for the anonymiser.
    expect(interviews[1].quotes[0]).toEqual({
      id: "q2",
      text: "Sam agreed with Nora.",
      tags: ["customer 3", "pricing"],
    });
    // A first name someone else in the log goes by stays theirs.
    expect(interviews[2]).toBe(log[2]);
    expect(text).toBe(1);
    expect(tags).toEqual([
      { from: "nora", to: "customer 3", quotes: 1 },
      { from: "nora orbit", to: "customer 3", quotes: 1 },
    ]);
    expect(tagged).toEqual(["n", "s"]);
    const shown = anonymiseLog(interviews).interviews.map((i) => i.quotes[0].tags);
    expect(JSON.stringify(shown)).not.toMatch(/nora|orbit|customer/i);
  });

  it("changes nothing for an unknown interview or no old name", () => {
    const none = { interviews: log, text: 0, tags: [], tagged: [] };
    expect(renameInLog(log, "gone", "Nora Orbit")).toEqual(none);
    expect(renameInLog(log, "n", "")).toEqual(none);
  });

  // Renaming Summer Lee: "summer" is her first name and an ordinary word.
  const summer = [
    iv("s", "Customer 3", [q("q1", ["summer lee", "exports"], "Slow in summer.")]),
    iv("b", "Ben", [q("q2", ["summer sale", "pricing"])]),
    iv("c", "Cara", [q("q3", ["summer sale"])]),
  ];

  it("names a tag in another interview that only holds the old first name as a word", () => {
    const { interviews, tags, tagged } = renameInLog(summer, "s", "Summer Lee");
    // Each tag it changes, and what it reads, for the page to show first.
    expect(tags).toEqual([
      { from: "summer lee", to: "customer 3", quotes: 1 },
      { from: "summer sale", to: "customer 3 sale", quotes: 2 },
    ]);
    expect(tagged).toEqual(["s", "b", "c"]);
    expect(interviews[1].quotes[0].tags).toEqual(["customer 3 sale", "pricing"]);
  });

  it("keeps the tags, or the notes and quotes, as typed on request", () => {
    const keepTags = renameInLog(summer, "s", "Summer Lee", { tags: false });
    expect(keepTags.interviews[0].quotes[0]).toEqual({
      ...summer[0].quotes[0],
      text: "Slow in Customer 3.",
    });
    expect(keepTags.interviews.slice(1)).toEqual(summer.slice(1));
    expect(keepTags).toMatchObject({ text: 1, tags: [], tagged: [] });
    const keepText = renameInLog(summer, "s", "Summer Lee", { text: false });
    expect(keepText.interviews[0].quotes[0]).toEqual({
      ...summer[0].quotes[0],
      tags: ["customer 3", "exports"],
    });
    expect(keepText.text).toBe(0);
    expect(keepText.tags).toHaveLength(2);
    expect(renameInLog(summer, "s", "Summer Lee", { text: false, tags: false }).interviews).toEqual(
      summer
    );
  });

  it("renames each interview whose participant a write changed (renameChangedParticipants)", () => {
    const before = [iv("n", "Nora Orbit", log[0].quotes), log[1], log[2]];
    expect(renameChangedParticipants(log, before)).toEqual(
      renameInLog(log, "n", "Nora Orbit").interviews
    );
    expect(renameChangedParticipants(log, log)).toEqual(log);
  });
});

describe("withoutName", () => {
  it("matches the name on its own, in any case and spacing, never inside a word", () => {
    expect(withoutName("Ana and Banana; ANA, ana.", "Ana", "P1")).toBe("P1 and Banana; P1, P1.");
    expect(withoutName("Dana\n Lee said", " dana  lee ", "P1")).toBe("P1 said");
    expect(withoutName("Leeds, not Lee", "Dana Lee", "P1")).toBe("Leeds, not Lee");
  });

  it("takes a longer name's first word too, unless the name is a numbered label", () => {
    expect(withoutName("Dana said so", "Dana Lee", "the participant")).toBe(
      "The participant said so"
    );
    expect(withoutName("Then Dana said so", "Dana Lee", "the participant")).toBe(
      "Then the participant said so"
    );
    // "Customer 3" names no one: only the whole label goes.
    expect(withoutName("Customer 3 says every customer waits", "Customer 3", "P1")).toBe(
      "P1 says every customer waits"
    );
  });

  it("reads a 'name, role' participant by its name, its punctuation aside", () => {
    const who = "Sam, engineering manager";
    expect(withoutName("Sam said the export is slow.", who, "Participant 1")).toBe(
      "Participant 1 said the export is slow."
    );
    expect(withoutName("Sam, engineering manager, joined; then Sam said so", who, "P1")).toBe(
      "P1, joined; then P1 said so"
    );
    expect(withoutName("Ask Sam (EM) or Sam", "Sam (EM)", "P1")).toBe("Ask P1 or P1");
    // A name typed with a trailing comma is still the name, and the text keeps its own commas.
    expect(withoutName("Thanks, Sam.", "Sam,", "P1")).toBe("Thanks, P1.");
    expect(withoutName("Thanks, Sam, see you", "Sam,", "P1")).toBe("Thanks, P1, see you");
    // Samantha is someone else.
    expect(withoutName("Samantha said", who, "P1")).toBe("Samantha said");
  });

  it("reads a two-word name before a role as the whole name, then its first word", () => {
    for (const who of ["Dana Lee, PM", "Dana Lee (PM)", "Dana Lee; product"]) {
      expect(withoutName("Dana Lee said the export is slow.", who, "Participant 1"), who).toBe(
        "Participant 1 said the export is slow."
      );
      expect(withoutName("Then Dana said so", who, "P1"), who).toBe("Then P1 said so");
    }
    // A digit in the label's other part doesn't keep the name's first word.
    expect(withoutName("Dana said", "Dana Lee, customer 3", "P1")).toBe("P1 said");
    expect(withoutName("Dana said", "Dana (Customer 3)", "P1")).toBe("P1 said");
  });

  it("reads a role-first label by its name, leaving the role word alone", () => {
    expect(withoutName("The PM said Sam was right", "PM, Sam", "P1")).toBe(
      "The PM said P1 was right"
    );
    expect(withoutName("Ask the CTO; Dana Lee knows", "CTO (Dana Lee)", "P1")).toBe(
      "Ask the CTO; P1 knows"
    );
    expect(
      withoutName("The engineering manager said Sam agreed", "engineering manager, Sam", "P1")
    ).toBe("The engineering manager said P1 agreed");
    // Typed all in lower case, what isn't a role is the name.
    expect(withoutName("Dana Lee said, then Dana", "dana lee, pm", "P1")).toBe("P1 said, then P1");
  });

  it("finds the name behind a role written first, in capitals, in lower case or without a comma", () => {
    const said = "Dana Lee said the engineering manager agreed; Dana left.";
    const without = "P1 said the engineering manager agreed; P1 left.";
    for (const who of [
      "Engineering Manager, Dana Lee",
      "Engineering Manager (Dana Lee)",
      "Engineering Manager - Dana Lee",
      "Engineering Manager: Dana Lee",
      "Engineering Manager Dana Lee",
      "Dana Lee, Engineering Manager",
      "Dana Lee / Engineering Manager",
      "Senior Product Designer, Dana Lee",
      "Head of Product, Dana Lee",
      "engineering manager, dana lee",
      "Engineering Manager, dana lee",
      "Dr. Dana Lee",
      "PM at Acme, Dana Lee",
    ]) {
      expect(withoutName(said, who, "P1"), who).toBe(without);
    }
    expect(withoutName("Ask DANA, the PM", "PM, DANA", "P1")).toBe("Ask P1, the PM");
    expect(withoutName("Dana came with Sam", "PM: Sam and Dana", "P1")).toBe("P1 came with P1");
    expect(withoutName("Sam came, then Dana", "Sam and Dana", "P1")).toBe("P1 came, then P1");
    // Two parts that could each be the person: a word too many rather than a name left.
    for (const who of ["Acme Corp, Dana Lee", "Dana Lee, Acme Corp"]) {
      expect(withoutName("Acme lost Dana", who, "P1"), who).toBe("P1 lost P1");
    }
    // A role alone names no one but as it is written.
    expect(withoutName("Engineering is slow", "Engineering Manager", "P1")).toBe(
      "Engineering is slow"
    );
  });

  it("finds an Arabic name behind its role, with a letter word attached, in either spelling", () => {
    const pairs: [string, string, string][] = [
      [
        "مديرة الهندسة، سارة علي",
        "سارة علي قالت إن مديرة الهندسة وافقت",
        "P1 قالت إن مديرة الهندسة وافقت",
      ],
      ["مهندس برمجيات، أحمد حسن", "سألنا أحمد حسن مرتين", "سألنا P1 مرتين"],
      ["المهندس أحمد حسن", "سألنا أحمد عن المهندس", "سألنا P1 عن المهندس"],
      ["د/ سارة علي", "قالت سارة", "قالت P1"],
      // The word stays, the name goes: and Sara, to Sara, and to Sara.
      ["سارة", "منى وسارة", "منى وP1"],
      ["سارة علي", "قلنا لسارة ولسارة علي", "قلنا لP1 ولP1"],
      ["سارة", "اتفقنا مع فريق كسارة", "اتفقنا مع فريق كP1"],
      ["السيد حسن", "قلنا للسيد حسن وللسيد", "قلنا لP1 ولP1"],
      // Typed the quick way, or with vowel signs.
      ["أحمد", "كلمنا احمد واحمد وأحمد", "كلمنا P1 وP1 وP1"],
      ["سارة علي", "ساره قالت، وسَارَة وافقت", "P1 قالت، وP1 وافقت"],
      // A first name of two words goes whole.
      ["عبد الرحمن علي", "عبد الرحمن وافق", "P1 وافق"],
    ];
    for (const [who, said, without] of pairs) {
      expect(withoutName(said, who, "P1"), who).toBe(without);
    }
    expect(withoutName("Abdel Rahman agreed", "Abdel Rahman Ali", "P1")).toBe("P1 agreed");
    // Words of their own stay: Karim and "complete" aren't "like Reem" and "like Amal".
    expect(withoutName("المشروع كامل", "أمل", "P1")).toBe("المشروع كامل");
    expect(withoutName("كريم وافق", "ريم", "P1")).toBe("كريم وافق");
    expect(withoutName("السارية طويلة", "سارة", "P1")).toBe("السارية طويلة");
  });

  it("leaves the everyday words an Arabic name is close to, there and in a rename", () => {
    const pairs: [string, string, string][] = [
      // "On", and "actual": not Ali, who goes in each way he is written.
      ["علي", "اتفق علي على الموعد وعلى الشكل فعلي", "اتفق P1 على الموعد وعلى الشكل فعلي"],
      ["علي حسن", "وصل على حسن، وعلي ضغط عَلى الزر", "وصل P1، وP1 ضغط عَلى الزر"],
      // "We have", "from me", "from him", "what" and "far".
      ["دينا", "لدينا مشكلة، وقالت دينا ودينا", "لدينا مشكلة، وقالت P1 وP1"],
      ["منى", "طلبت مني منى الرقم", "طلبت مني P1 الرقم"],
      ["منة", "خرجت منه منة وكلمنا منة", "خرجت منه P1 وكلمنا P1"],
      ["آية", "سألت آية: ايه ده وإيه السبب؟ ردت اية", "سألت P1: ايه ده وإيه السبب؟ ردت P1"],
      ["عيد", "البيت بعيد، قال عيد", "البيت بعيد، قال P1"],
      // Typed like the word, the label is that word.
      ["على", "قال على", "قال P1"],
    ];
    for (const [who, said, without] of pairs) {
      expect(withoutName(said, who, "P1"), who).toBe(without);
      const log = iv("i1", "P1", [q("q1", [], said)]);
      expect(renameMentions(log, who).interview.quotes[0].text, who).toBe(without);
    }
  });

  it("leaves the text alone without a usable name", () => {
    for (const name of [undefined, "", "  ", "A"]) {
      expect(withoutName("A day with Ana", name, "P1"), String(name)).toBe("A day with Ana");
    }
  });

  it("treats a name's regex characters as text", () => {
    expect(withoutName("J.R. (Jr) said, JXR didn't", "J.R. (Jr)", "P1")).toBe(
      "P1 said, JXR didn't"
    );
    expect(withoutName("Zoë Kim and Zoë", "Zoë Kim", "P1")).toBe("P1 and P1");
  });
});

describe("raising a quote as an opportunity", () => {
  it("hands over the redacted text, the interview's day and where it came from, never the name", () => {
    const interview = iv("i1", "Ana Silva", []);
    const src = quoteOpportunitySource(
      q("q1", ["x"], "  Ana here: write to ana@example.com  "),
      interview,
      "o1"
    );
    expect(src).toEqual({
      title: "The participant here: write to [redacted:email]",
      description: "From an interview on 2026-10-14",
      parentId: "o1",
      sourceRef: { tool: "user-interviews", id: "q1", doc: "i1" },
    });
    expect(src).not.toHaveProperty("owner");
    expect(src).not.toHaveProperty("raisedBy");
  });

  it("leaves out a parent it wasn't given and a day the interview doesn't have", () => {
    const src = quoteOpportunitySource(q("q1", []), iv("i1", "A", [], { date: "" }));
    expect(src).not.toHaveProperty("parentId");
    expect(src.description).toBe("From an interview");
  });

  it("finds the opportunity a quote was raised as while it is on the tree", () => {
    const nodes: TreeNode[] = [{ id: "n1", kind: "opportunity", text: "x", parentId: null }];
    const sent = {
      sentTo: [{ route: "opportunity" as const, targetId: "n1", at: "2026-10-20T00:00:00Z" }],
    };
    expect(sentOpportunity(sent, nodes)?.id).toBe("n1");
    expect(sentOpportunity(sent, [])).toBeUndefined();
    expect(sentOpportunity({}, nodes)).toBeUndefined();
  });

  it("keeps the log's one id", () => {
    expect(UI_ID).toBe("userInterviewLog:current");
  });
});
