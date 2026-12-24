/**
 * Planning Poker: the person who started the room comes back to it.
 *
 * While their connection was down someone else hosted (the host migration in
 * `use-poker-session.ts`), so there are two copies of the session, and both may
 * have moved on. These pure functions make one of them: the room's round goes
 * on where it is, and no story or estimate of either copy is dropped.
 */

import { sameRound, withoutUnknownVotes } from "./merge";
import { MAX_STORIES } from "./stories";
import type { Participant, Session, Story } from "./types";

/** `story` with the estimate and the finished rounds that only `other` has. */
function joinStory(story: Story, other: Story | undefined): Story {
  if (!other) return story;
  const finalEstimate = story.finalEstimate ?? other.finalEstimate;
  const longer = (other.rounds?.length ?? 0) > (story.rounds?.length ?? 0);
  if (finalEstimate === story.finalEstimate && !longer) return story;
  return { ...story, finalEstimate, ...(longer ? { rounds: other.rounds } : {}) };
}

/** `first`'s stories, then the ones only `second` has, each with what either copy knows of it. */
function joinStories(first: readonly Story[], second: readonly Story[]): Story[] {
  const other = new Map(second.map((st) => [st.id, st]));
  const held = new Set(first.map((st) => st.id));
  return [
    ...first.map((st) => joinStory(st, other.get(st.id))),
    ...second.filter((st) => !held.has(st.id)),
  ].slice(0, MAX_STORIES);
}

/**
 * The room taken back from whoever hosted it meanwhile: `room` is what they
 * handed over, `mine` this host's copy from before (null: this tab has none).
 * The room's round goes on, with its votes. The others' cards come as dots
 * before the reveal, so those seats are empty until each phone sends its card
 * again. Stories only this host has (added while offline) go to the end.
 */
export function takeBackRoom(
  mine: Session | null,
  room: Session,
  self: { id: string; name: string }
): Session {
  const before = mine?.participants.find((p) => p.id === self.id);
  const base =
    room.stories.length === 0 && mine ? { ...mine, participants: room.participants } : room;
  let joined: Session = {
    ...withoutUnknownVotes(base),
    hostId: self.id,
    host: mine?.host ?? self.name,
    stories: joinStories(room.stories, mine?.stories ?? []),
  };
  // This host had finished the round the room is still on (it accepted the
  // estimate as the connection went): the room's cards were for that one.
  if (!sameRound(base, joined)) {
    joined = {
      ...joined,
      revealed: false,
      participants: joined.participants.map((p) => ({ ...p, vote: null })),
    };
  }
  const seat: Participant = {
    id: self.id,
    name: before?.name ?? self.name,
    vote: before && mine && sameRound(mine, joined) ? before.vote : null,
  };
  return {
    ...joined,
    participants: [seat, ...joined.participants.filter((p) => p.id !== self.id)],
  };
}

/**
 * A copy that arrives once this host has gone on: its own round stays, and
 * only the stories and estimates it doesn't have are added. The story being
 * voted on isn't estimated behind the room's back. `mine` itself when nothing
 * is new.
 */
export function addFromRoom(mine: Session, room: Session): Session {
  const voting = mine.revealed || mine.participants.some((p) => p.vote !== null);
  const current = mine.stories[mine.currentStoryIdx];
  const stories = joinStories(
    mine.stories,
    room.stories.filter((st) => !voting || st.id !== current?.id)
  );
  const changed =
    stories.length !== mine.stories.length || stories.some((st, i) => st !== mine.stories[i]);
  return changed ? { ...mine, stories } : mine;
}

/** The stories of `held` the copy `s` lacks, or has without their estimate. */
export function missingFrom(s: Session, held: Session): Story[] {
  const there = new Map(s.stories.map((st) => [st.id, st]));
  return held.stories.filter((st) => {
    const copy = there.get(st.id);
    return !copy || (st.finalEstimate !== null && copy.finalEstimate === null);
  });
}
