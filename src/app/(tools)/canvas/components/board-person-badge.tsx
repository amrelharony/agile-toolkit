"use client";

import { PersonBadge } from "@/components/ink/person-badge";
import { cn } from "@/lib/utils";
import { useBoardPeopleStore } from "../lib/board-people";
import { PresenceBadge } from "./presence-badge";

/**
 * Who said or did something on the board, by the id it was kept with: in their
 * colour while they are in the room, else in their name's own paint.
 */
export function BoardPersonBadge({
  name,
  id,
  className,
}: {
  name: string;
  id?: string;
  /** Its size. Default `h-7 w-7`. */
  className?: string;
}) {
  const color = useBoardPeopleStore((s) =>
    id ? (s.people.get(id) ?? s.byRoomId.get(id))?.color : undefined
  );
  const size = cn("h-7 w-7", className);
  return color ? (
    <PresenceBadge name={name} color={color} letters="initials" className={size} />
  ) : (
    <PersonBadge name={name} className={size} />
  );
}
