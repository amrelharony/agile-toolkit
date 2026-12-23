import { describe, expect, it } from "vitest";
import {
  DOT_VOTE_ANNOUNCEMENT,
  NOTES_REVEALED,
  PRIVATE_REVEAL_NAME,
  PRIVATE_WRITING_ANNOUNCEMENT,
  pickStatus,
  SELECT_MORE_ANNOUNCEMENT,
  SESSION_TIMER_ADD_NAME,
  type BoardStatusInput,
  type DotVoteStatusInput,
  type PrivateWritingStatusInput,
} from "@/app/(tools)/canvas/lib/pick-status";

/**
 * The status slot's one line (mobile-first PR 7). A compact board shows
 * one status at a time, the most pressing first; wider screens keep their
 * banner, pill and chips, so only Select more shows there, as its pill
 * did.
 */

const NONE: BoardStatusInput = {
  readOnly: false,
  connector: null,
  voice: null,
  following: null,
  spotlight: false,
  selectMore: false,
  selectionCount: 0,
  armedTool: null,
  tagFilter: [],
};

/** Everything at once: each status in turn is the most pressing left. */
const ALL: BoardStatusInput = {
  readOnly: false,
  connector: { from: true },
  voice: "listening",
  following: "Sam",
  spotlight: true,
  selectMore: true,
  selectionCount: 2,
  armedTool: "Pen",
  tagFilter: ["risk"],
};

const compact = { compact: true };

describe("pickStatus on a compact board", () => {
  it("shows nothing when the board is doing nothing", () => {
    expect(pickStatus(NONE, compact)).toBeNull();
  });

  it("shows one at a time, most pressing first", () => {
    const order: string[] = [];
    let input = { ...ALL };
    const clear: Record<string, Partial<BoardStatusInput>> = {
      connector: { connector: null },
      voice: { voice: null },
      following: { following: null },
      spotlight: { spotlight: false },
      selectMore: { selectMore: false },
      selection: { selectionCount: 0 },
      tool: { armedTool: null },
      tagFilter: { tagFilter: [] },
    };
    for (;;) {
      const status = pickStatus(input, compact);
      if (!status) break;
      order.push(status.id);
      input = { ...input, ...clear[status.id] };
    }
    expect(order).toEqual([
      "connector",
      "voice",
      "following",
      "spotlight",
      "selectMore",
      "selection",
      "tool",
      "tagFilter",
    ]);
  });

  it("gives each a 1-word action with a name that says what it does", () => {
    expect(pickStatus({ ...NONE, connector: { from: false } }, compact)).toMatchObject({
      text: "Tap the first object",
      action: { label: "Cancel", name: "Cancel the connector" },
    });
    // The source is ringed on the board (PR 12): what's left is the second.
    expect(pickStatus({ ...NONE, connector: { from: true } }, compact)).toMatchObject({
      text: "Tap a second object",
      action: { label: "Cancel", name: "Cancel the connector" },
    });
    expect(pickStatus({ ...NONE, voice: "connecting" }, compact)).toMatchObject({
      text: "Opening mic",
      action: { label: "Stop", name: "Stop voice input" },
    });
    expect(pickStatus({ ...NONE, following: "Sam" }, compact)).toMatchObject({
      text: "Following Sam",
      action: { label: "Stop", name: "Stop following Sam" },
    });
    expect(pickStatus({ ...NONE, spotlight: true }, compact)?.action.label).toBe("Dismiss");
    expect(pickStatus({ ...NONE, selectionCount: 3 }, compact)).toMatchObject({
      text: "3 selected",
      action: { label: "Done", name: "Done, clear the selection" },
    });
    // One sticky selected, where the board shows authors (PR 13): who wrote it.
    expect(
      pickStatus({ ...NONE, selectionCount: 1, selectionAuthor: "Sam" }, compact)
    ).toMatchObject({
      text: "1 selected · by Sam",
      action: { label: "Done", name: "Done, clear the selection" },
    });
    expect(pickStatus({ ...NONE, selectionCount: 2, selectionAuthor: "Sam" }, compact)?.text).toBe(
      "2 selected"
    );
    // One with nobody to name: its selection bar says it's selected.
    expect(pickStatus({ ...NONE, selectionCount: 1, selectionAuthor: null }, compact)).toBeNull();
    expect(pickStatus({ ...NONE, armedTool: "Pen" }, compact)).toMatchObject({
      text: "Pen on",
      action: { label: "Done", name: "Done, put Pen away" },
    });
    expect(pickStatus({ ...NONE, tagFilter: ["risk"] }, compact)?.text).toBe("Filtered by risk");
    expect(pickStatus({ ...NONE, tagFilter: ["a", "b"] }, compact)).toMatchObject({
      text: "Filtered by 2 tags",
      action: { label: "Clear" },
    });
  });

  it("names each button starting with what it says (WCAG 2.5.3, label in name)", () => {
    // A voice-control user says the word they see: "tap Done".
    let input = { ...ALL };
    const seen: string[] = [];
    for (;;) {
      const status = pickStatus(input, compact);
      if (!status) break;
      seen.push(status.id);
      expect(status.action.name.startsWith(status.action.label)).toBe(true);
      input = {
        ...input,
        ...(
          {
            connector: { connector: null },
            voice: { voice: null },
            following: { following: null },
            spotlight: { spotlight: false },
            selectMore: { selectMore: false },
            selection: { selectionCount: 0 },
            tool: { armedTool: null },
            tagFilter: { tagFilter: [] },
          } as Record<string, Partial<BoardStatusInput>>
        )[status.id],
      };
    }
    expect(seen).toHaveLength(8);
  });

  it("counts the selection inside Select more", () => {
    expect(pickStatus({ ...NONE, selectMore: true }, compact)?.text).toBe("Selecting more");
    expect(pickStatus({ ...NONE, selectMore: true, selectionCount: 4 }, compact)?.text).toBe(
      "Selecting more · 4"
    );
  });

  it("announces each once, except where a live region of its own speaks", () => {
    expect(pickStatus({ ...NONE, selectMore: true }, compact)?.announce).toBe(
      SELECT_MORE_ANNOUNCEMENT
    );
    expect(pickStatus({ ...NONE, following: "Sam" }, compact)?.announce).toBe("Following Sam");
    // The board announcer speaks the selection, the mic its own region.
    expect(pickStatus({ ...NONE, selectionCount: 2 }, compact)?.announce).toBeNull();
    expect(pickStatus({ ...NONE, voice: "listening" }, compact)?.announce).toBeNull();
  });

  it("keeps off the slides while presenting, but for an open mic", () => {
    // Nothing else shows an open mic on a compact board.
    expect(pickStatus({ ...ALL, presenting: true }, compact)).toMatchObject({
      id: "voice",
      text: "Listening",
    });
    expect(pickStatus({ ...ALL, voice: null, presenting: true }, compact)).toBeNull();
    expect(pickStatus({ ...ALL, presenting: true }, { compact: false })).toBeNull();
  });

  it("gives a viewer only what they can stop", () => {
    const viewer = { ...ALL, readOnly: true, selectMore: false, selectionCount: 0 };
    const order: string[] = [];
    let input = viewer;
    for (;;) {
      const status = pickStatus(input, compact);
      if (!status) break;
      order.push(status.id);
      input = {
        ...input,
        ...(status.id === "following" ? { following: null } : {}),
        ...(status.id === "spotlight" ? { spotlight: false } : {}),
        ...(status.id === "tagFilter" ? { tagFilter: [] } : {}),
      };
    }
    expect(order).toEqual(["following", "spotlight", "tagFilter"]);
  });
});

describe("pickStatus on wider screens", () => {
  it("shows only Select more: the banner, the pill and the chips stay", () => {
    expect(pickStatus({ ...ALL, selectMore: false }, { compact: false })).toBeNull();
    expect(pickStatus(ALL, { compact: false })).toMatchObject({
      id: "selectMore",
      text: "Selecting more",
      action: { label: "Done" },
    });
  });
});

describe("pickStatus on a touch screen that isn't compact (a tablet)", () => {
  it("shows the connector's, which the banner can't: tap, and a Cancel", () => {
    const tablet = { compact: false, coarse: true };
    expect(pickStatus({ ...NONE, connector: { from: false } }, tablet)).toMatchObject({
      id: "connector",
      text: "Tap the first object",
      action: { label: "Cancel", name: "Cancel the connector" },
    });
    expect(pickStatus({ ...NONE, connector: { from: true } }, tablet)?.text).toBe(
      "Tap a second object"
    );
    // Nothing else of the compact board's: the pill and the chips stay.
    expect(pickStatus({ ...NONE, selectionCount: 2, armedTool: "Pen" }, tablet)).toBeNull();
  });

  it("and with a mouse the banner says it, as before", () => {
    expect(pickStatus({ ...NONE, connector: { from: true } }, { compact: false })).toBeNull();
  });

  it("says who wrote the one sticky selected (PR 13): a finger has no hover tag", () => {
    const tablet = { compact: false, coarse: true };
    expect(
      pickStatus({ ...NONE, selectionCount: 1, selectionAuthor: "Sam" }, tablet)
    ).toMatchObject({
      id: "selection",
      text: "1 selected · by Sam",
      action: { label: "Done", name: "Done, clear the selection" },
    });
    // A count alone, or no author shown: the pill and the bar say enough.
    expect(pickStatus({ ...NONE, selectionCount: 2, selectionAuthor: "Sam" }, tablet)).toBeNull();
    expect(pickStatus({ ...NONE, selectionCount: 1 }, tablet)).toBeNull();
    // A mouse rests on the sticky for its tag instead.
    expect(
      pickStatus({ ...NONE, selectionCount: 1, selectionAuthor: "Sam" }, { compact: false })
    ).toBeNull();
  });
});

describe("pickStatus for a Reconnect (mobile-first PR 12)", () => {
  it("asks for the new end's object, first of all, with a Cancel", () => {
    expect(pickStatus({ ...ALL, reconnect: "start" }, compact)).toMatchObject({
      id: "reconnect",
      text: "Tap the new start object",
      action: { label: "Cancel", name: "Cancel the reconnect" },
      announce: "Tap the new start object",
    });
    expect(pickStatus({ ...NONE, reconnect: "end" }, compact)?.text).toBe("Tap the new end object");
  });

  it("shows on wider screens too: there's no banner for it (a mouse clicks)", () => {
    expect(pickStatus({ ...NONE, reconnect: "end" }, { compact: false })).toMatchObject({
      id: "reconnect",
      text: "Click the new end object",
    });
    expect(pickStatus({ ...NONE, reconnect: "end" }, { compact: false, coarse: true })?.text).toBe(
      "Tap the new end object"
    );
  });

  it("not for a viewer, nor over the slides", () => {
    expect(pickStatus({ ...NONE, reconnect: "end", readOnly: true }, compact)).toBeNull();
    expect(pickStatus({ ...NONE, reconnect: "end", presenting: true }, compact)).toBeNull();
  });
});

describe("pickStatus for a board note (canvas round 2)", () => {
  const note = { text: "Already tidy" };
  const tidy = {
    text: "No room to space these out: they overlap",
    action: { label: "Tidy up instead", name: "Tidy up instead" },
  };

  it("comes after a connector, a Reconnect, the mic and a time up, before the rest", () => {
    const order: string[] = [];
    let input: BoardStatusInput = { ...ALL, reconnect: "end", timesUp: { label: "Retro" }, note };
    const clear: Record<string, Partial<BoardStatusInput>> = {
      reconnect: { reconnect: null },
      connector: { connector: null },
      voice: { voice: null },
      timesUp: { timesUp: null },
      note: { note: null },
      following: { following: null },
      spotlight: { spotlight: false },
      selectMore: { selectMore: false },
      selection: { selectionCount: 0 },
      tool: { armedTool: null },
      tagFilter: { tagFilter: [] },
    };
    for (;;) {
      const status = pickStatus(input, compact);
      if (!status) break;
      order.push(status.id);
      input = { ...input, ...clear[status.id] };
    }
    expect(order).toEqual([
      "reconnect",
      "connector",
      "voice",
      "timesUp",
      "note",
      "following",
      "spotlight",
      "selectMore",
      "selection",
      "tool",
      "tagFilter",
    ]);
  });

  it("shows on wider screens too, before Select more, with a mouse or a finger", () => {
    for (const opts of [{ compact: false }, { compact: false, coarse: true }]) {
      expect(pickStatus({ ...NONE, note }, opts)).toMatchObject({ id: "note" });
      expect(pickStatus({ ...NONE, selectMore: true, note }, opts)?.id).toBe("note");
      // Following, a spotlight, Select more, the selection, a tool, a tag filter.
      expect(pickStatus({ ...ALL, connector: null, voice: null, note }, opts)?.id).toBe("note");
    }
    // A tablet's connector prompt comes first, as on a compact board.
    expect(pickStatus({ ...ALL, note }, { compact: false, coarse: true })?.id).toBe("connector");
    // A compact board's mic still comes first.
    expect(pickStatus({ ...NONE, voice: "listening", note }, compact)?.id).toBe("voice");
  });

  it("shows on a viewer's board", () => {
    expect(pickStatus({ ...NONE, readOnly: true, note }, compact)?.id).toBe("note");
    expect(pickStatus({ ...NONE, readOnly: true, note }, { compact: false })?.id).toBe("note");
  });

  it("keeps off the slides while presenting, and is back after", () => {
    expect(pickStatus({ ...NONE, note, presenting: true }, compact)).toBeNull();
    expect(pickStatus({ ...NONE, note, presenting: false }, compact)?.id).toBe("note");
    expect(pickStatus({ ...NONE, note, presenting: true }, { compact: false })).toBeNull();
    // An open mic still shows over them, as before.
    expect(pickStatus({ ...NONE, note, voice: "listening", presenting: true }, compact)?.id).toBe(
      "voice"
    );
  });

  it("says its words, with OK to put it away, or its own action", () => {
    expect(pickStatus({ ...NONE, note }, compact)).toEqual({
      id: "note",
      text: "Already tidy",
      action: { label: "OK", name: "OK, dismiss the note" },
      announce: "Already tidy",
    });
    const status = pickStatus({ ...NONE, note: tidy }, { compact: false })!;
    expect(status.action).toEqual({ label: "Tidy up instead", name: "Tidy up instead" });
    expect(status.announce).toBe(tidy.text);
    // Label in name (WCAG 2.5.3).
    for (const s of [status, pickStatus({ ...NONE, note }, compact)!]) {
      expect(s.action.name.startsWith(s.action.label)).toBe(true);
    }
  });
});

describe("pickStatus for a timer's time up (Canvas round 2, PR 5)", () => {
  const up = { timesUp: { label: "Retro" } };

  it("says it with +1m, after the mic and before following", () => {
    expect(pickStatus({ ...NONE, ...up }, compact)).toEqual({
      id: "timesUp",
      text: "Time's up · Retro",
      action: { label: "+1m", name: "+1m, add a minute" },
      announce: "Time's up: Retro",
    });
    expect(pickStatus({ ...NONE, timesUp: { label: "" } }, compact)).toMatchObject({
      text: "Time's up",
      announce: "Time's up",
    });
    // A connector or Reconnect in hand, and the mic, come first; the rest after.
    expect(pickStatus({ ...ALL, ...up }, compact)?.id).toBe("connector");
    expect(pickStatus({ ...ALL, ...up, connector: null }, compact)?.id).toBe("voice");
    expect(pickStatus({ ...ALL, ...up, connector: null, voice: null }, compact)?.id).toBe(
      "timesUp"
    );
  });

  it("names its button starting with what it says (WCAG 2.5.3)", () => {
    for (const readOnly of [false, true]) {
      const { label, name } = pickStatus({ ...NONE, ...up, readOnly }, compact)!.action;
      expect(name.startsWith(label)).toBe(true);
    }
  });

  it("gives a viewer only an OK: they can't add the minute", () => {
    expect(pickStatus({ ...NONE, ...up, readOnly: true }, compact)?.action).toEqual({
      label: "OK",
      name: "OK, dismiss",
    });
  });

  it("shows on wider screens too, but never over the slides", () => {
    expect(pickStatus({ ...NONE, ...up }, { compact: false })?.id).toBe("timesUp");
    expect(pickStatus({ ...NONE, ...up, presenting: true }, compact)).toBeNull();
    expect(pickStatus({ ...NONE, ...up, presenting: true }, { compact: false })).toBeNull();
  });
});

describe("pickStatus for Move frame alone (Canvas round 2, PR 10)", () => {
  it("says the frame's next move leaves its contents, with a Cancel, after the spotlight", () => {
    expect(pickStatus({ ...NONE, frameAlone: true }, compact)).toEqual({
      id: "frameAlone",
      text: "Frame moves alone",
      action: { label: "Cancel", name: "Cancel, the frame moves with its contents" },
      announce: "The frame's next move leaves its contents where they are.",
    });
    // Who's driving comes first; then this, before Select more and the rest.
    const before = { ...ALL, connector: null, voice: null, frameAlone: true };
    expect(pickStatus(before, compact)?.id).toBe("following");
    expect(pickStatus({ ...before, following: null }, compact)?.id).toBe("spotlight");
    expect(pickStatus({ ...before, following: null, spotlight: false }, compact)?.id).toBe(
      "frameAlone"
    );
  });

  it("shows on wider screens too, but not for a viewer", () => {
    expect(pickStatus({ ...NONE, frameAlone: true }, { compact: false })?.id).toBe("frameAlone");
    expect(pickStatus({ ...NONE, frameAlone: true, readOnly: true }, compact)).toBeNull();
  });
});

describe("pickStatus for the session timer's last minute (Canvas round 2, PR 14)", () => {
  const sessionTimer = { leftMs: 42_000, endsAt: 1_000_042_000 };

  it("says the time left with +1m, counted down by the slot, and says it once", () => {
    expect(pickStatus({ ...NONE, sessionTimer }, compact)).toEqual({
      id: "sessionTimer",
      text: "0:42",
      action: { label: "+1m", name: SESSION_TIMER_ADD_NAME },
      announce: "Under a minute left on the session timer",
      countdown: 1_000_042_000,
    });
    // Paused: the time it stands at, nothing to count.
    expect(
      pickStatus({ ...NONE, sessionTimer: { leftMs: 42_000, endsAt: null } }, compact)
    ).toEqual(expect.not.objectContaining({ countdown: expect.anything() }));
    // Its time up: its alarm says so, not the slot.
    expect(pickStatus({ ...NONE, sessionTimer: { leftMs: 0, endsAt: 1 } }, compact)).toMatchObject({
      text: "Time's up",
      action: { label: "+1m" },
      announce: null,
    });
    expect(
      pickStatus({ ...NONE, sessionTimer: { leftMs: 0, endsAt: 1 } }, compact)
    ).not.toHaveProperty("countdown");
  });

  it("names its button starting with what it says (WCAG 2.5.3)", () => {
    const { label, name } = pickStatus({ ...NONE, sessionTimer }, compact)!.action;
    expect(name.startsWith(label)).toBe(true);
  });

  it("comes under a time up, a note and the modes the slot ends, over the selection, a tool and a tag filter", () => {
    // The choice (and why) is in lib/pick-status's comment: the minute
    // runs out once, so it outranks what lasts and has other ways out
    // (the armed tool first of all), and gives way to what lasts seconds
    // or would be stranded without the slot's button.
    const order: string[] = [];
    let input: BoardStatusInput = {
      ...ALL,
      reconnect: "end",
      timesUp: { label: "Retro" },
      note: { text: "Already tidy" },
      frameAlone: true,
      sessionTimer,
    };
    const clear: Record<string, Partial<BoardStatusInput>> = {
      reconnect: { reconnect: null },
      connector: { connector: null },
      voice: { voice: null },
      timesUp: { timesUp: null },
      note: { note: null },
      following: { following: null },
      spotlight: { spotlight: false },
      frameAlone: { frameAlone: false },
      selectMore: { selectMore: false },
      sessionTimer: { sessionTimer: null },
      selection: { selectionCount: 0 },
      tool: { armedTool: null },
      tagFilter: { tagFilter: [] },
    };
    for (;;) {
      const status = pickStatus(input, compact);
      if (!status) break;
      order.push(status.id);
      input = { ...input, ...clear[status.id] };
    }
    expect(order).toEqual([
      "reconnect",
      "connector",
      "voice",
      "timesUp",
      "note",
      "following",
      "spotlight",
      "frameAlone",
      "selectMore",
      "sessionTimer",
      "selection",
      "tool",
      "tagFilter",
    ]);
    // Over the armed tool, which it outranks above all.
    expect(pickStatus({ ...NONE, armedTool: "Pen", sessionTimer }, compact)?.id).toBe(
      "sessionTimer"
    );
  });

  it("is a compact board's only: wider screens have the pill's own +1m; never over the slides", () => {
    expect(pickStatus({ ...NONE, sessionTimer }, { compact: false })).toBeNull();
    expect(pickStatus({ ...NONE, sessionTimer }, { compact: false, coarse: true })).toBeNull();
    expect(pickStatus({ ...NONE, sessionTimer, presenting: true }, compact)).toBeNull();
  });

  it("shows for a co-facilitator who is a viewer: the board decides who gets it", () => {
    expect(pickStatus({ ...NONE, readOnly: true, sessionTimer }, compact)?.id).toBe("sessionTimer");
  });
});

describe("pickStatus for a dot vote (Canvas round 2, PR 15)", () => {
  /** A voter placing dots, 2 of 3 left. */
  const voter: DotVoteStatusInput = {
    facilitator: false,
    canVote: true,
    voting: true,
    left: 2,
    voted: 1,
    voters: 3,
    revealed: false,
  };
  /** A facilitator who votes too. */
  const facilitator: DotVoteStatusInput = { ...voter, facilitator: true, voted: 8, voters: 12 };

  it("a voter's dots left, with Done, said once as it reaches them", () => {
    expect(pickStatus({ ...NONE, dotVote: voter }, compact)).toEqual({
      id: "dotVote",
      text: "Voting · 2 left",
      action: { label: "Done", name: "Done voting" },
      announce: DOT_VOTE_ANNOUNCEMENT,
    });
  });

  it("a facilitator's count of who voted (and their own dots left), with Reveal", () => {
    expect(pickStatus({ ...NONE, dotVote: facilitator }, compact)).toEqual({
      id: "dotVote",
      text: "8/12 voted · 2 left",
      action: { label: "Reveal", name: "Reveal everyone's votes" },
      announce: "Dot vote on",
    });
    // Done, or one who can't vote (a viewer co-facilitator): the count alone.
    expect(pickStatus({ ...NONE, dotVote: { ...facilitator, voting: false } }, compact)?.text).toBe(
      "8/12 voted"
    );
    expect(
      pickStatus({ ...NONE, dotVote: { ...facilitator, canVote: false } }, compact)?.text
    ).toBe("8/12 voted");
  });

  it("once revealed: a facilitator's Results, everyone else's OK until put away", () => {
    expect(
      pickStatus({ ...NONE, dotVote: { ...facilitator, revealed: true } }, compact)
    ).toMatchObject({
      text: "Votes revealed",
      action: { label: "Results", name: "Results: sort or pick the top voted" },
    });
    const seen = { ...voter, revealed: true, voting: false };
    expect(pickStatus({ ...NONE, dotVote: seen }, compact)).toMatchObject({
      text: "Votes revealed",
      action: { label: "OK", name: "OK, dismiss" },
    });
    expect(pickStatus({ ...NONE, dotVote: { ...seen, dismissed: true } }, compact)).toBeNull();
    // A viewer, before the reveal: nothing (the results are theirs, not the dots).
    expect(
      pickStatus({ ...NONE, readOnly: true, dotVote: { ...voter, canVote: false } }, compact)
    ).toBeNull();
  });

  it("names each button starting with what it says (WCAG 2.5.3)", () => {
    for (const dotVote of [voter, facilitator, { ...facilitator, revealed: true }]) {
      const { label, name } = pickStatus({ ...NONE, dotVote }, compact)!.action;
      expect(name.startsWith(label)).toBe(true);
    }
  });

  it("comes under the session timer's last minute and the modes over it, over the selection, a tool and a tag filter", () => {
    // The choice (and why) is in lib/pick-status's comment: it lasts
    // minutes, so it waits under what lasts seconds or was just turned
    // on, and the session timer's minute, which runs out once.
    const order: string[] = [];
    let input: BoardStatusInput = {
      ...ALL,
      reconnect: "end",
      timesUp: { label: "Retro" },
      note: { text: "Already tidy" },
      frameAlone: true,
      sessionTimer: { leftMs: 42_000, endsAt: 1_000_042_000 },
      dotVote: voter,
    };
    const clear: Record<string, Partial<BoardStatusInput>> = {
      reconnect: { reconnect: null },
      connector: { connector: null },
      voice: { voice: null },
      timesUp: { timesUp: null },
      note: { note: null },
      following: { following: null },
      spotlight: { spotlight: false },
      frameAlone: { frameAlone: false },
      selectMore: { selectMore: false },
      sessionTimer: { sessionTimer: null },
      dotVote: { dotVote: null },
      selection: { selectionCount: 0 },
      tool: { armedTool: null },
      tagFilter: { tagFilter: [] },
    };
    for (;;) {
      const status = pickStatus(input, compact);
      if (!status) break;
      order.push(status.id);
      input = { ...input, ...clear[status.id] };
    }
    expect(order).toEqual([
      "reconnect",
      "connector",
      "voice",
      "timesUp",
      "note",
      "following",
      "spotlight",
      "frameAlone",
      "selectMore",
      "sessionTimer",
      "dotVote",
      "selection",
      "tool",
      "tagFilter",
    ]);
  });

  it("after Done, waits under everything for the way back in (Vote)", () => {
    const done = { ...voter, voting: false };
    const waiting = { id: "dotVote", text: "Dot vote on", action: { label: "Vote" } };
    expect(pickStatus({ ...NONE, dotVote: done }, compact)).toMatchObject(waiting);
    expect(pickStatus({ ...NONE, dotVote: done, selectionCount: 2 }, compact)?.id).toBe(
      "selection"
    );
    expect(pickStatus({ ...NONE, dotVote: done, armedTool: "Pen" }, compact)?.id).toBe("tool");
    expect(pickStatus({ ...NONE, dotVote: done, tagFilter: ["risk"] }, compact)?.id).toBe(
      "tagFilter"
    );
    // Wider screens have no line for the selection or a tool: it shows.
    expect(
      pickStatus({ ...NONE, dotVote: done, selectionCount: 1 }, { compact: false })
    ).toMatchObject(waiting);
  });

  it("shows on wider screens too, with a mouse or a finger: they have no other line for it", () => {
    for (const opts of [{ compact: false }, { compact: false, coarse: true }]) {
      expect(pickStatus({ ...NONE, dotVote: voter, selectionCount: 2 }, opts)?.text).toBe(
        "Voting · 2 left"
      );
      expect(pickStatus({ ...NONE, dotVote: facilitator }, opts)?.action.label).toBe("Reveal");
    }
  });

  it("keeps the slot over a mouse's connector banner, its button still the vote's way on (PR 17)", () => {
    const wide = { compact: false };
    const done = { ...voter, voting: false };
    for (const dotVote of [voter, facilitator, done, { ...facilitator, revealed: true }]) {
      const alone = pickStatus({ ...NONE, dotVote }, wide);
      expect(alone?.id).toBe("dotVote");
      // Reveal, Results, Done or Vote: as it is with the connector put away.
      expect(pickStatus({ ...NONE, dotVote, connector: { from: false } }, wide)).toEqual(alone);
      expect(pickStatus({ ...NONE, dotVote, connector: { from: true } }, wide)).toEqual(alone);
    }
    expect(
      pickStatus({ ...NONE, dotVote: facilitator, connector: { from: false } }, wide)?.action.label
    ).toBe("Reveal");
    expect(
      pickStatus({ ...NONE, dotVote: voter, connector: { from: true } }, wide)?.action.label
    ).toBe("Done");
    // A finger's connector is in the slot itself, with Cancel, over the vote.
    expect(
      pickStatus({ ...NONE, dotVote: voter, connector: { from: false } }, { ...wide, coarse: true })
        ?.id
    ).toBe("connector");
    // Put away: the vote is back.
    expect(pickStatus({ ...NONE, dotVote: voter }, wide)?.id).toBe("dotVote");
  });
});

describe("pickStatus for private writing (Canvas round 2, PR 16)", () => {
  /** A facilitator's, 14 notes hidden. */
  const running: PrivateWritingStatusInput = {
    on: true,
    facilitator: true,
    canWrite: true,
    hidden: 14,
    gone: 0,
  };
  /** An editor's, writing their own. */
  const writer: PrivateWritingStatusInput = { ...running, facilitator: false };
  /** A dot vote a voter is placing dots in. */
  const voter: DotVoteStatusInput = {
    facilitator: false,
    canVote: true,
    voting: true,
    left: 2,
    voted: 1,
    voters: 3,
    revealed: false,
  };

  it("a facilitator's count of hidden notes, with Reveal named in full", () => {
    expect(pickStatus({ ...NONE, privateWriting: running }, compact)).toEqual({
      id: "privateWriting",
      text: "Writing · 14 hidden",
      action: { label: "Reveal", name: PRIVATE_REVEAL_NAME },
      announce: "Private writing on",
    });
    expect(PRIVATE_REVEAL_NAME.startsWith("Reveal")).toBe(true);
  });

  it("everyone else's: only they see theirs (a viewer: notes stay hidden), until OK", () => {
    expect(pickStatus({ ...NONE, privateWriting: writer }, compact)).toEqual({
      id: "privateWriting",
      text: "Only you see your notes",
      action: { label: "OK", name: "OK, dismiss" },
      announce: PRIVATE_WRITING_ANNOUNCEMENT,
    });
    expect(
      pickStatus(
        { ...NONE, readOnly: true, privateWriting: { ...writer, canWrite: false } },
        compact
      )?.text
    ).toBe("Notes hidden until reveal");
    expect(
      pickStatus({ ...NONE, privateWriting: { ...writer, dismissed: true } }, compact)
    ).toBeNull();
    // A facilitator's has Reveal there: it never goes away with OK.
    expect(
      pickStatus({ ...NONE, privateWriting: { ...running, dismissed: true } }, compact)?.action
        .label
    ).toBe("Reveal");
  });

  it("once off, a facilitator's notes left hidden: Reveal while their writers are here, Delete once gone", () => {
    const off = { ...running, on: false, hidden: 0, gone: 0 };
    expect(pickStatus({ ...NONE, privateWriting: { ...off, hidden: 3 } }, compact)).toMatchObject({
      text: "3 notes still hidden",
      action: { label: "Reveal", name: PRIVATE_REVEAL_NAME },
    });
    expect(pickStatus({ ...NONE, privateWriting: { ...off, hidden: 1 } }, compact)?.text).toBe(
      "1 note still hidden"
    );
    expect(pickStatus({ ...NONE, privateWriting: { ...off, gone: 2 } }, compact)).toMatchObject({
      text: "Writers left 2 hidden",
      action: { label: "Delete", name: "Delete the hidden notes" },
    });
    expect(pickStatus({ ...NONE, privateWriting: { ...off, gone: 1 } }, compact)).toMatchObject({
      text: "A writer left 1 hidden",
      action: { label: "Delete", name: "Delete the hidden note" },
    });
    // Those still here first: once they're revealed, Delete for the rest.
    expect(
      pickStatus({ ...NONE, privateWriting: { ...off, hidden: 1, gone: 2 } }, compact)?.action.label
    ).toBe("Reveal");
    expect(pickStatus({ ...NONE, privateWriting: off }, compact)).toBeNull();
    // Nobody else is told: it's a facilitator's to clear.
    expect(
      pickStatus({ ...NONE, privateWriting: { ...off, facilitator: false, gone: 2 } }, compact)
    ).toBeNull();
  });

  it("as it ends, everyone who saw it hears Notes revealed, a facilitator before what it left hidden", () => {
    const told = { ...running, on: false, revealed: true, hidden: 0, gone: 0 };
    for (const pw of [told, { ...told, facilitator: false }, { ...told, canWrite: false }]) {
      expect(pickStatus({ ...NONE, privateWriting: pw }, compact)).toEqual({
        id: "privateWriting",
        text: NOTES_REVEALED,
        action: { label: "OK", name: "OK, dismiss" },
        announce: NOTES_REVEALED,
      });
    }
    expect(pickStatus({ ...NONE, privateWriting: { ...told, gone: 2 } }, compact)?.text).toBe(
      NOTES_REVEALED
    );
  });

  it("on, it comes under the session timer's last minute and the modes over it, and over a dot vote, the selection, a tool and a tag filter", () => {
    // The choice (and why) is in lib/pick-status's comment: it lasts
    // minutes, as a dot vote does, and the two never run together.
    const order: string[] = [];
    let input: BoardStatusInput = {
      ...ALL,
      reconnect: "end",
      timesUp: { label: "Retro" },
      note: { text: "Already tidy" },
      frameAlone: true,
      sessionTimer: { leftMs: 42_000, endsAt: 1_000_042_000 },
      privateWriting: running,
      dotVote: voter,
    };
    const clear: Record<string, Partial<BoardStatusInput>> = {
      reconnect: { reconnect: null },
      connector: { connector: null },
      voice: { voice: null },
      timesUp: { timesUp: null },
      note: { note: null },
      following: { following: null },
      spotlight: { spotlight: false },
      frameAlone: { frameAlone: false },
      selectMore: { selectMore: false },
      sessionTimer: { sessionTimer: null },
      privateWriting: { privateWriting: null },
      dotVote: { dotVote: null },
      selection: { selectionCount: 0 },
      tool: { armedTool: null },
      tagFilter: { tagFilter: [] },
    };
    for (;;) {
      const status = pickStatus(input, compact);
      if (!status) break;
      order.push(status.id);
      input = { ...input, ...clear[status.id] };
    }
    expect(order).toEqual([
      "reconnect",
      "connector",
      "voice",
      "timesUp",
      "note",
      "following",
      "spotlight",
      "frameAlone",
      "selectMore",
      "sessionTimer",
      "privateWriting",
      "dotVote",
      "selection",
      "tool",
      "tagFilter",
    ]);
  });

  it("what it left hidden waits under a dot vote, and over the selection", () => {
    const left = { ...running, on: false, hidden: 0, gone: 2 };
    const facilitator = { ...voter, facilitator: true };
    expect(pickStatus({ ...NONE, privateWriting: left, dotVote: facilitator }, compact)?.id).toBe(
      "dotVote"
    );
    expect(pickStatus({ ...NONE, privateWriting: left, selectionCount: 1 }, compact)?.id).toBe(
      "privateWriting"
    );
    expect(
      pickStatus({ ...NONE, privateWriting: left, note: { text: "Already tidy" } }, compact)?.id
    ).toBe("note");
  });

  it("shows on wider screens too, with a mouse or a finger, and keeps the slot under a mouse's connector banner", () => {
    for (const opts of [{ compact: false }, { compact: false, coarse: true }]) {
      expect(pickStatus({ ...NONE, privateWriting: running, selectionCount: 2 }, opts)?.text).toBe(
        "Writing · 14 hidden"
      );
      expect(pickStatus({ ...NONE, privateWriting: writer }, opts)?.id).toBe("privateWriting");
    }
    const wide = { compact: false };
    // Its Reveal is the run's way on: a mouse's connector banner stands
    // above the slot instead (PR 17), as over a dot vote.
    for (const from of [false, true]) {
      expect(pickStatus({ ...NONE, privateWriting: running, connector: { from } }, wide)).toEqual(
        pickStatus({ ...NONE, privateWriting: running }, wide)
      );
      expect(
        pickStatus(
          {
            ...NONE,
            privateWriting: { ...running, on: false, hidden: 0, gone: 2 },
            connector: { from },
          },
          wide
        )?.id
      ).toBe("privateWriting");
    }
    expect(
      pickStatus(
        { ...NONE, privateWriting: running, connector: { from: false } },
        { ...wide, coarse: true }
      )?.id
    ).toBe("connector");
  });

  it("keeps off the slides while presenting", () => {
    expect(pickStatus({ ...NONE, privateWriting: running, presenting: true }, compact)).toBeNull();
  });
});
