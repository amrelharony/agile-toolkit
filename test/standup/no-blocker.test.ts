// @vitest-environment node
/**
 * "None" is an answer, not a blocker (lib/standup/no-blocker): what counts
 * as nothing in the way, what still counts as a blocker, and that every
 * reader of a standup agrees (the verdict, the Team Dashboard, the
 * cockpit, the digest, the exports and the AI prompts).
 */

import { describe, expect, it } from "vitest";
import { standupVerdict } from "@/app/(tools)/standup/verdict";
import { toMarkdown, weeklyMarkdown } from "@/app/(tools)/standup/markdown";
import { openBlockers } from "@/app/(tools)/standup/model";
import { generateAsyncStandupPrompts } from "@/lib/ai-prompts/async-standup";
import { generateStandupPrompts } from "@/lib/ai-prompts/standup";
import { countBlockers } from "@/lib/health-dashboard/kpis";
import { digestInput } from "@/lib/standup/digest-ai";
import { hasBlocker, postedEntry, standupDigest } from "@/lib/standup/entries";
import { saysNoBlocker } from "@/lib/standup/no-blocker";
import type { StandupEntry } from "@/lib/stores/workspace-types";

const DAY = "2026-12-23";
const NOW = new Date(2026, 11, 23, 10, 0);

const entry = (
  member: string,
  blockers: string,
  over: Partial<StandupEntry> = {}
): StandupEntry => ({
  id: `e-${member}`,
  member,
  date: DAY,
  yesterday: "y",
  today: "t",
  blockers,
  timestamp: NOW.getTime(),
  ...over,
});
const healthy = [
  entry("Ana", "None"),
  entry("Ben", "No blockers"),
  entry("Chloe", "n/a"),
  entry("Dev", ""),
];

describe("saysNoBlocker", () => {
  it.each([
    "None",
    "none.",
    "None today",
    "NONE!",
    "No",
    "Nope",
    "nil",
    "N/A",
    "n.a.",
    "NA",
    "-",
    "—",
    "- none",
    "No blockers",
    "no blockers today.",
    "No new blockers",
    "No problems so far",
    "no issues",
    "No impediments right now",
    "Nothing",
    "Nothing blocking me",
    "Nothing in the way",
    "Not blocked",
    "I’m not blocked",
    "All good",
    "All clear 👍",
    "None, all good",
    "No. Nothing today!",
    "None\nAll good",
    "No blockers, thanks",
    "No blockers for today",
    "None for today",
    "None at this time",
    "No blockers from my end",
    "No blockers for me",
    "No blockers atm",
    "All good today",
    "Zero blockers",
    "0 blockers",
    "No known blockers",
    "None thanks",
    "No blockers or issues",
    "N / A",
    "I don't have any blockers",
    "There are no blockers",
    "Blockers: none",
    "- Blockers: none\nProblems: none",
    "Any blockers? No",
  ])("%j says nothing is in the way", (text) => {
    expect(saysNoBlocker(text)).toBe(true);
    expect(hasBlocker({ blockers: text })).toBe(false);
  });

  it.each([
    "No access to staging",
    "None of the test accounts work",
    "Nothing builds since the upgrade",
    "None. Waiting on the review",
    "No blockers, but the sandbox keys expire tomorrow",
    "No\nStaging is down",
    "NA region is down",
    "No one can review",
    "No blockers for me, Ana is stuck on the API",
    "All good except the build",
    "No blockers except the staging server, which is down again",
    "No new blockers, the staging server is still down",
    "Blockers: waiting on Ana",
    "Blockers",
    "Blocked, thanks",
    "Known issues, waiting on legal",
    "I don't have any access",
    "0 of 5 tests pass",
    "None of us can deploy today",
    "Waiting",
    "?",
    "🔥",
    "Нет доступа",
    "الخادم متوقف",
  ])("%j still counts as a blocker", (text) => {
    expect(saysNoBlocker(text)).toBe(false);
    expect(hasBlocker({ blockers: text })).toBe(true);
  });

  it("leaves a blank box as it was: no text, no blocker", () => {
    for (const blank of ["", "  ", null, undefined]) expect(saysNoBlocker(blank)).toBe(false);
    expect(hasBlocker({ blockers: "  " })).toBe(false);
  });
});

describe("everywhere a standup is read", () => {
  it("counts no blocker in the lists, the exports and the digest", () => {
    expect(openBlockers(healthy)).toEqual([]);
    expect(toMarkdown(healthy, NOW)).toContain("4 updates, 0 open blockers.");
    expect(toMarkdown(healthy, NOW)).toContain("## Blockers\n\nNo blockers.");
    expect(weeklyMarkdown(healthy, NOW)).toContain("0 blockers raised, 0 still open.");
    expect(standupDigest(healthy, DAY)).not.toContain("## Blockers");
  });

  it("counts none in the verdict, and still counts a real one", () => {
    const verdict = (entries: StandupEntry[]) =>
      standupVerdict({
        entries,
        expected: entries.map((e) => e.member),
        today: DAY,
      });
    expect(verdict(healthy)).toBe("Everyone has posted; no open blockers.");
    expect(verdict([...healthy, entry("Eva", "No access to staging")])).toMatch(/1 open blocker/);
  });

  it("counts none on the Team Dashboard and in the AI digest", () => {
    expect(countBlockers(healthy, [], DAY, 7)).toMatchObject({ recent: 0, olderOpen: 0 });
    const input = digestInput({ entries: healthy, date: DAY, notPosted: [] });
    expect(input.entries.map((e) => e.problem)).toEqual(["", "", "", ""]);
    // Yesterday's "None" isn't an older open blocker either.
    const next = digestInput({ entries: healthy, date: "2026-12-24", notPosted: [] });
    expect(next.olderBlockers).toEqual([]);
  });

  it("counts none in the AI prompts, and shows what was typed", () => {
    const [review] = generateAsyncStandupPrompts({ updates: healthy });
    expect(review.prompt).toContain("0 include blockers.");
    expect(review.prompt).toContain("No blockers");
    const [blockers] = generateStandupPrompts({
      entries: healthy,
      members: healthy.map((e) => e.member),
      resolvedBlockers: [],
    });
    expect(blockers.prompt).toContain("Total blockers reported: 0\nUnresolved: 0");
  });

  it("keeps no DRI for a blocker that isn't one", () => {
    const posted = postedEntry(
      undefined,
      { member: "Ana", date: DAY, yesterday: "y", today: "t", blockers: "None", dri: "Bo" },
      "async",
      "id1",
      1
    );
    expect(posted.blockers).toBe("None");
    expect(posted).not.toHaveProperty("blockerDri");
  });
});
