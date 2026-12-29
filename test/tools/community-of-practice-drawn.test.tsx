/** The Community of Practice Kit's drawings: every place, count and mark in them is the data's own. */
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FireRings, ringPlaces, ringRoom } from "@/app/(tools)/community-of-practice/fire-rings";
import { HealthLines, fireFor, signFor } from "@/app/(tools)/community-of-practice/health-lines";
import { MeetingLeaves } from "@/app/(tools)/community-of-practice/meeting-leaves";
import { PulseTrack, trackMarks } from "@/app/(tools)/community-of-practice/pulse-track";
import { DOTS_MAX, VoteDots } from "@/app/(tools)/community-of-practice/vote-dots";
import { CHARTER_FORMAT } from "@/lib/community/charter";
import { communityHealth } from "@/lib/community/health";
import {
  CHARTER_ART,
  FIRE_ART,
  FIRE_LOW,
  FORMAT_ART,
  PENNANTS,
} from "@/lib/ink/drawings/options/community-of-practice";
import {
  COMMUNITY_KINDS,
  COMMUNITY_SESSION_FORMATS,
  COMMUNITY_STATUSES,
  type CommunityMember,
  type CommunityMemberRole,
  type CommunitySession,
  type PracticeCommunity,
} from "@/lib/stores/workspace-types";

const AT = "2026-06-01T09:00:00.000Z";

const people = (role: CommunityMemberRole, count: number): CommunityMember[] =>
  Array.from({ length: count }, (_, i) => ({ id: `${role}${i}`, name: `Person ${i}`, role }));

const community = (over: Partial<PracticeCommunity>): PracticeCommunity =>
  ({
    id: "c1",
    name: "Testing guild",
    kind: "guild",
    status: "active",
    createdAt: AT,
    updatedAt: AT,
    ...over,
  }) as PracticeCommunity;

describe("a picture for everything there is", () => {
  it("has one for each section, format, kind and status", () => {
    for (const s of CHARTER_FORMAT.sections) expect(CHARTER_ART[s.id], s.id).toBeTruthy();
    for (const f of COMMUNITY_SESSION_FORMATS) expect(FORMAT_ART[f], f).toBeTruthy();
    for (const k of COMMUNITY_KINDS)
      for (const s of COMMUNITY_STATUSES) expect(PENNANTS[`${k}-${s}`], `${k} ${s}`).toBeTruthy();
  });
});

describe("the members round the fire", () => {
  const seen = (members: CommunityMember[]) => {
    const { container, unmount } = render(<FireRings members={members} status="active" />);
    const rings = Array.from(container.querySelectorAll("[data-ring]")).map((r) => {
      const [name, ...badges] = Array.from(r.children).map((e) => e.textContent);
      return { name, badges };
    });
    expect(container.querySelector("[data-fire-rings]")?.getAttribute("aria-hidden")).toBe("true");
    unmount();
    return rings;
  };

  it("puts each on their own ring, and leaves a ring nobody is on empty", () => {
    const rings = seen([...people("core", 2), ...people("regular", 1)]);
    expect(rings).toEqual([
      { name: "Core 2", badges: ["P0", "P1"] },
      { name: "Regular 1", badges: ["P0"] },
      { name: "Drops in 0", badges: [] },
    ]);
  });

  it("has its three rings before anybody has joined", () => {
    expect(seen([])).toEqual([
      { name: "Core 0", badges: [] },
      { name: "Regular 0", badges: [] },
      { name: "Drops in 0", badges: [] },
    ]);
  });

  it("ends a full ring in how many more there are, and loses nobody", () => {
    const [core] = seen(people("core", 60));
    const more = Number(core.badges[core.badges.length - 1]?.slice(1));
    expect(core.badges[core.badges.length - 1]).toMatch(/^\+\d+$/);
    expect(core.badges.length - 1 + more).toBe(60);
  });

  it("spaces them evenly along the ring, clear of its name at the front", () => {
    const [rx, ry] = [200, 100];
    const at = ringPlaces(rx, ry, ringRoom(rx, ry));
    const gaps = at.slice(1).map(([x, y], i) => Math.hypot(x - at[i][0], y - at[i][1]));
    // A badge is 32 px across.
    expect(Math.min(...gaps)).toBeGreaterThan(32);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(9);
    for (const [x, y] of at) if (y > 0) expect(Math.abs(x)).toBeGreaterThan(44);
    // One alone sits at the back, straight across from the name.
    const [[x, y]] = ringPlaces(rx, ry, 1);
    expect(x).toBeCloseTo(0, 0);
    expect(y).toBeCloseTo(-ry, 0);
  });
});

describe("a topic's votes", () => {
  const seen = (votes: number) => {
    const { container, unmount } = render(<VoteDots votes={votes} />);
    const out = {
      dots: container.querySelectorAll("[data-dot]").length,
      text: container.textContent,
    };
    unmount();
    return out;
  };
  it("are a dot each up to fifteen, and a number past that", () => {
    expect(seen(0)).toEqual({ dots: 0, text: "" });
    expect(seen(1)).toEqual({ dots: 1, text: "" });
    expect(seen(DOTS_MAX)).toEqual({ dots: 15, text: "" });
    expect(seen(DOTS_MAX + 1)).toEqual({ dots: 15, text: "+1" });
    expect(seen(999)).toEqual({ dots: 15, text: "+984" });
  });
});

describe("the next meetings", () => {
  it("are leaves with how far apart they are between", () => {
    const { container } = render(
      <MeetingLeaves days={["2027-01-05", "2027-01-19", "2027-02-02"]} every="fortnightly" />
    );
    expect(container.querySelectorAll("[data-leaf]")).toHaveLength(3);
    expect(container.textContent).toBe("Jan52 weeksJan192 weeksFeb2");
  });
});

describe("a statement's track", () => {
  it("marks the mean, where it was and the way it went", () => {
    expect(trackMarks(2.4, 3.7)).toEqual([
      { kind: "before", at: 3.7 },
      { kind: "move", from: 3.7, to: 2.4 },
      { kind: "now", at: 2.4 },
    ]);
    expect(trackMarks(4, 4)).toEqual([{ kind: "now", at: 4 }]);
    expect(trackMarks(4)).toEqual([{ kind: "now", at: 4 }]);
  });

  it("stands the mean at its place from 1 to 5", () => {
    const { container } = render(<PulseTrack mean={4} />);
    const mark = container.querySelector<HTMLElement>("[data-ruler] span");
    expect(mark?.style.left).toBe("75%");
  });

  it("has nothing on it while the mean is held back", () => {
    const { container } = render(<PulseTrack mean={null} before={3} />);
    expect(container.querySelector('[data-track="held"]')).not.toBeNull();
    expect(container.querySelector("[data-ruler]")).toBeNull();
  });
});

describe("how it's going", () => {
  it("knows what each of the page's own lines is about", () => {
    const session = (date: string, attendees?: number) =>
      ({
        id: date,
        communityId: "c1",
        date,
        title: date,
        attendees,
        createdAt: AT,
      }) as CommunitySession;
    const today = "2026-12-01";
    const lines = (c: PracticeCommunity, sessions: CommunitySession[] = []) =>
      communityHealth(c, sessions, today).map((l) => signFor(l));
    const cadence = { every: "weekly" as const, from: "2026-06-01" };
    const core = people("core", 2);

    expect(lines(community({ cadence, members: core }))).toEqual(["late"]);
    expect(lines(community({ cadence, members: core }), [session("2026-06-08")])).toEqual(["late"]);
    expect(lines(community({}))).toEqual(["core"]);
    expect(lines(community({ members: people("core", 1) }))).toEqual(["core"]);
    expect(
      lines(
        community({ members: core }),
        [9, 9, 9, 3, 3, 3].map((n, i) => session(`2026-11-0${i + 1}`, n))
      )
    ).toEqual(["attendance"]);
    expect(
      lines(
        community({
          members: core,
          topics: [{ id: "t", title: "Flaky tests", votes: 0, status: "open", createdAt: AT }],
        })
      )
    ).toEqual(["topic"]);
    expect(
      signFor("“I'd ask a colleague to join us.” fell from 4 to 3 since the pulse before.")
    ).toBe("pulse");
  });

  it("burns bright while nothing stands out, and lower the more does", () => {
    expect(fireFor(0)).toBe(FIRE_ART.active);
    expect([1, 2].map(fireFor)).toEqual([FIRE_LOW, FIRE_LOW]);
    expect(fireFor(3)).toBe(FIRE_ART.resting);
  });

  it("keeps the words as they were", () => {
    const { container, rerender } = render(<HealthLines lines={[]} />);
    expect(container.textContent).toBe(
      "Nothing stands out. This looks at how regularly it meets, attendance, its core members, topics waiting a long time and the pulse."
    );
    rerender(<HealthLines lines={["One.", "Two."]} />);
    expect(Array.from(container.querySelectorAll("li")).map((li) => li.textContent)).toEqual([
      "One.",
      "Two.",
    ]);
  });
});
