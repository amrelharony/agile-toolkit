"use client";

import { useEffect, useRef } from "react";
import { create } from "zustand";

/**
 * Who is in the open board's room, by id: this person and the teammates
 * presence sees (WhiteboardCanvas publishes them). For what names people
 * from an id saved on the board: a vote's voters (VotingObject), the
 * undo's "1 kept: Sam changed it". Only names and colours, so a cursor
 * move re-renders nobody: the map is new only when someone comes, goes
 * or renames. One board is open at a time; the newest to mount wins.
 *
 * A patch carries its sender's room id, which on /canvas can part from
 * the presence id (pinned as it joined) once a sign-in resolves: each
 * person is found by either (presence's `roomId`).
 */

export interface BoardPerson {
  id: string;
  name: string;
  color: string;
  /** The id their board patches carry, when it isn't `id`. */
  roomId?: string;
}

interface BoardPeopleState {
  people: ReadonlyMap<string, BoardPerson>;
  /** The same people by the room id their patches carry, where that isn't their presence id. */
  byRoomId: ReadonlyMap<string, BoardPerson>;
  /** The map's content, for skipping a publish that changes nothing. */
  key: string;
}

export const useBoardPeopleStore = create<BoardPeopleState>(() => ({
  people: new Map(),
  byRoomId: new Map(),
  key: "",
}));

/** A person's name by id (presence's or their patches'), or null when the room doesn't know them (or they have none). */
export function personName(id: string): string | null {
  const { people, byRoomId } = useBoardPeopleStore.getState();
  const name = (people.get(id) ?? byRoomId.get(id))?.name?.trim();
  return name ? name : null;
}

/** Publish the room's people (this person first) while the board is open. */
export function usePublishBoardPeople(members: readonly BoardPerson[], self: BoardPerson): void {
  const list = [self, ...members.filter((m) => m.id !== self.id)];
  const key = list
    .map((p) => `${p.id}\u0000${p.name}\u0000${p.color}\u0000${p.roomId ?? ""}`)
    .join("\u0001");
  const latest = useRef(list);
  latest.current = list;
  useEffect(() => {
    if (useBoardPeopleStore.getState().key === key) return;
    const people = new Map<string, BoardPerson>();
    for (const p of latest.current) {
      people.set(p.id, { id: p.id, name: p.name, color: p.color, roomId: p.roomId });
    }
    // The first to claim a room id keeps it (this person first), and a
    // presence id is never shadowed.
    const byRoomId = new Map<string, BoardPerson>();
    people.forEach((p) => {
      if (p.roomId && p.roomId !== p.id && !people.has(p.roomId) && !byRoomId.has(p.roomId)) {
        byRoomId.set(p.roomId, p);
      }
    });
    useBoardPeopleStore.setState({ key, people, byRoomId });
  }, [key]);
  useEffect(
    () => () => {
      useBoardPeopleStore.setState({ people: new Map(), byRoomId: new Map(), key: "" });
    },
    []
  );
}
