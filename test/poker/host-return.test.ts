import { describe, expect, it } from "vitest";
import { addFromRoom, missingFrom, takeBackRoom } from "@/app/(tools)/planning-poker/host-return";
import { REDACTED_VOTE } from "@/app/(tools)/planning-poker/merge";
import type { Session, Story } from "@/app/(tools)/planning-poker/types";

/** Two copies of one session made into one, when the host comes back to its room. */

const story = (id: string, over: Partial<Story> = {}): Story => ({
  id,
  title: id,
  finalEstimate: null,
  ...over,
});

function session(over: Partial<Session> = {}): Session {
  return {
    roomCode: "ABCDEFGHJKMN",
    sessionName: "Sprint 9",
    scale: ["1", "2", "3", "5", "8"],
    scaleType: "fibonacci",
    host: "Pat",
    hostId: "pat",
    participants: [{ id: "pat", name: "Pat", vote: null }],
    stories: [story("s1"), story("s2")],
    currentStoryIdx: 0,
    revealed: false,
    ...over,
  };
}

const PAT = { id: "pat", name: "Pat" };
const seat = (id: string, vote: string | null) => ({ id, name: id, vote });

describe("takeBackRoom", () => {
  it("goes on with the room's round, and keeps the stories and estimates of both copies", () => {
    const mine = session({
      stories: [story("s1"), story("s2", { finalEstimate: "3" }), story("offline")],
      participants: [seat("pat", "5"), seat("ana", "8")],
    });
    const room = session({
      host: "Ana",
      hostId: "ana",
      stories: [
        story("s1", { finalEstimate: "5", rounds: [["5", "5"]] }),
        story("s2"),
        story("new"),
      ],
      currentStoryIdx: 2,
      participants: [seat("ana", "3"), seat("ben", REDACTED_VOTE)],
    });
    const back = takeBackRoom(mine, room, PAT);
    expect(back).toMatchObject({ hostId: "pat", host: "Pat", currentStoryIdx: 2 });
    expect(back.stories.map((s) => [s.id, s.finalEstimate])).toEqual([
      ["s1", "5"],
      ["s2", "3"],
      ["new", null],
      ["offline", null],
    ]);
    expect(back.stories[0].rounds).toEqual([["5", "5"]]);
    // Pat's card was for a story the room has left; Ben sends his again.
    expect(back.participants).toEqual([seat("pat", null), seat("ana", "3"), seat("ben", null)]);
  });

  it("keeps the host's own card when the room is still on its story", () => {
    const room = session({ hostId: "ana", host: "Ana", participants: [seat("ana", "3")] });
    const mine = session({ participants: [seat("pat", "5")] });
    expect(takeBackRoom(mine, room, PAT).participants).toEqual([
      seat("pat", "5"),
      seat("ana", "3"),
    ]);
  });

  it("starts a new round when the host had just finished the one the room is on", () => {
    const mine = session({
      stories: [story("s1", { finalEstimate: "5", rounds: [["5", "5"]] }), story("s2")],
      currentStoryIdx: 1,
    });
    const room = session({ hostId: "ana", revealed: true, participants: [seat("ana", "5")] });
    const back = takeBackRoom(mine, room, PAT);
    expect(back.stories[0].finalEstimate).toBe("5");
    expect(back.revealed).toBe(false);
    expect(back.participants.map((p) => p.vote)).toEqual([null, null]);
  });

  it("takes the room as it is when this tab has no copy", () => {
    const room = session({ hostId: "ana", host: "Ana", participants: [seat("ana", "3")] });
    expect(takeBackRoom(null, room, PAT)).toEqual({
      ...room,
      hostId: "pat",
      host: "Pat",
      participants: [{ id: "pat", name: "Pat", vote: null }, seat("ana", "3")],
    });
  });
});

describe("addFromRoom", () => {
  it("adds only what this host lacks, and doesn't estimate the story being voted on", () => {
    const mine = session({ participants: [seat("pat", "5")] });
    const room = session({
      hostId: "ana",
      currentStoryIdx: 1,
      stories: [
        story("s1", { finalEstimate: "8" }),
        story("s2", { title: "Renamed", finalEstimate: "3" }),
        story("new"),
      ],
    });
    const out = addFromRoom(mine, room);
    expect(out).toMatchObject({ currentStoryIdx: 0, participants: mine.participants });
    expect(out.stories.map((s) => [s.id, s.title, s.finalEstimate])).toEqual([
      ["s1", "s1", null],
      ["s2", "s2", "3"],
      ["new", "new", null],
    ]);
    expect(addFromRoom(out, session())).toBe(out);
  });
});

describe("missingFrom", () => {
  it("lists the stories a copy lacks, or has without their estimate", () => {
    const held = session({
      stories: [story("s1", { finalEstimate: "5" }), story("s2"), story("s3")],
    });
    expect(missingFrom(session(), held).map((s) => s.id)).toEqual(["s1", "s3"]);
    expect(missingFrom(held, held)).toEqual([]);
  });
});
