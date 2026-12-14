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
 */

export interface BoardPerson {
  id: string;
  name: string;
  color: string;
}

interface BoardPeopleState {
  people: ReadonlyMap<string, BoardPerson>;
  /** The map's content, for skipping a publish that changes nothing. */
  key: string;
}

export const useBoardPeopleStore = create<BoardPeopleState>(() => ({
  people: new Map(),
  key: "",
}));

/** A person's name by id, or null when the room doesn't know them (or they have none). */
export function personName(id: string): string | null {
  const name = useBoardPeopleStore.getState().people.get(id)?.name?.trim();
  return name ? name : null;
}

/** Publish the room's people (this person first) while the board is open. */
export function usePublishBoardPeople(members: readonly BoardPerson[], self: BoardPerson): void {
  const list = [self, ...members.filter((m) => m.id !== self.id)];
  const key = list.map((p) => `${p.id}\u0000${p.name}\u0000${p.color}`).join("\u0001");
  const latest = useRef(list);
  latest.current = list;
  useEffect(() => {
    if (useBoardPeopleStore.getState().key === key) return;
    useBoardPeopleStore.setState({
      key,
      people: new Map(
        latest.current.map((p) => [p.id, { id: p.id, name: p.name, color: p.color }])
      ),
    });
  }, [key]);
  useEffect(
    () => () => {
      useBoardPeopleStore.setState({ people: new Map(), key: "" });
    },
    []
  );
}
