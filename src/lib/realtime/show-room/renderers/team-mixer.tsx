/**
 * Team Mixer's show-room renderers: frame kind → component, one per kind
 * in `../frames/team-mixer.ts`. Kept small and free of tool page code: the
 * `/join` page loads it for every show room.
 *
 * On a phone each frame has a "Find your name" box, so in a room of forty
 * everyone finds their own group in a second; the match is said politely
 * (and shown in bold, with its group outlined). What was typed stays for
 * the next frame (each frame mounts its view afresh), so nobody types
 * their name again every round. Nothing typed is sent. The host's Big
 * screen draws the phone's layout without the box (`interactive` false):
 * nobody in the room can type on a projector.
 */

import { useId, useLayoutEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { groupLabel, roundGroupsText } from "@/lib/team-mixer/model";
import { cn } from "@/lib/utils";
import {
  TEAM_MIXER_FRAME_KINDS,
  TEAM_MIXER_FRAME_LIMITS,
  type CafeFrame,
  type GroupsFrame,
} from "../frames/team-mixer";
import { GroupTable, SitOutBench } from "./team-mixer-table";
import { defineShowRenderer, type ShowRendererProps, type ShowRenderers } from "./types";

/**
 * This phone's "Find your name" box across frames: what was typed, and
 * whether the box had focus when the frame changed. Only in this page's
 * memory, never sent or stored.
 */
const remembered = { text: "", focused: false };

/**
 * At least two letters, so one keystroke doesn't light up half the room.
 * The typed text is cut to the short name length too: a mix too big for
 * full names shows them cut, and a full name typed in should still find it.
 * Only phones find; the host's preview and Big screen light up nobody.
 */
function useFind(finds: boolean) {
  const [text, setTextState] = useState(() => (finds ? remembered.text : ""));
  const setText = (next: string) => {
    remembered.text = next;
    setTextState(next);
  };
  const key = finds
    ? text.trim().toLowerCase().slice(0, TEAM_MIXER_FRAME_LIMITS.shortNameChars).trim()
    : "";
  const hit = (name: string) => key.length >= 2 && name.toLowerCase().includes(key);
  return { text, setText, key, hit };
}

/** "Ana is in Group 2." / "2 names match: …" / "Nobody by that name …". */
function findStatus(key: string, matches: readonly string[], none: string): string {
  if (key.length < 2) return "";
  if (matches.length === 0) return none;
  if (matches.length === 1) return matches[0];
  const shown = matches.slice(0, 4);
  return `${matches.length} names match: ${shown.join("; ")}${matches.length > shown.length ? "; …" : ""}`;
}

function FindBox({ find, status }: { find: ReturnType<typeof useFind>; status: string }) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  // Typing when the next frame came: carry on in the new box. Whether this
  // box had focus is read as it goes, before its node leaves the page (a
  // layout cleanup runs first): some browsers fire blur on that removal,
  // so an onBlur flag would say it never had focus.
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (remembered.focused) input?.focus();
    return () => {
      remembered.focused = input !== null && input.ownerDocument.activeElement === input;
    };
  }, []);
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium text-text">
        Find your name
      </label>
      <Input
        id={id}
        type="search"
        autoComplete="off"
        ref={inputRef}
        value={find.text}
        onChange={(e) => find.setText(e.target.value)}
      />
      <p role="status" aria-live="polite" className="min-h-5 text-sm text-text">
        {status}
      </p>
    </div>
  );
}

/**
 * A group's card: its names and its table. The one found here has a pen's width more of an
 * edge. (`cn` drops a bare `outline` before `outline-2`, so the style is written out.)
 */
const tableCard = (mine: boolean) =>
  cn(
    "flex min-w-0 flex-wrap items-start gap-x-3 gap-y-2 rounded-lg border p-3",
    mine
      ? "border-accent bg-accent/10 outline-2 -outline-offset-1 outline-accent [outline-style:solid]"
      : "border-border bg-card"
  );

export function GroupsFrameView({
  payload,
  surface,
  interactive = true,
}: ShowRendererProps<GroupsFrame>) {
  const phone = surface === "phone";
  const finds = phone && interactive;
  const find = useFind(finds);
  // By each group's size, as the host's page says it: in pairs, a group of
  // 3 is "Group 1" and the round "1 pair and a group of 3", never a pair.
  // A frame carries every name, so its sizes are the round's.
  const mode = payload.unit === "pair" ? "pairs" : "groups";
  const label = (i: number) =>
    payload.groups[i].name || groupLabel(mode, i, payload.groups[i].people.length);
  const heading = `Round ${payload.round}: ${roundGroupsText(
    mode,
    payload.groups.map((g) => g.people.length)
  )}`;
  const matches: string[] = [];
  payload.groups.forEach((g, i) =>
    g.people.filter(find.hit).forEach((p) => matches.push(`${p} is in ${label(i)}.`))
  );
  payload.sitOut.filter(find.hit).forEach((p) => matches.push(`${p} sits out this round.`));

  return (
    <div className="space-y-4">
      <div className="space-y-1 text-center">
        {payload.title && <p className="break-words text-sm text-sub">{payload.title}</p>}
        <p
          className={
            phone ? "text-2xl font-bold text-text sm:text-3xl" : "text-lg font-semibold text-text"
          }
        >
          {heading}
        </p>
      </div>
      {finds && (
        <FindBox
          find={find}
          status={findStatus(find.key, matches, "Nobody by that name in this round.")}
        />
      )}
      <ul className={cn("grid gap-3", phone ? "sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3")}>
        {payload.groups.map((g, i) => {
          const mine = g.people.some(find.hit);
          return (
            <li key={i} className={tableCard(mine)}>
              <div className="min-w-0 flex-1 basis-24">
                <p className="break-words font-semibold text-text">{label(i)}</p>
                <ul className="mt-1 space-y-0.5" aria-label={label(i)}>
                  {g.people.map((p, k) => (
                    <li
                      key={`${k}-${p}`}
                      className={cn(
                        "break-words text-text",
                        phone ? "text-base" : "text-sm",
                        find.hit(p) && "font-bold"
                      )}
                    >
                      {p}
                    </li>
                  ))}
                </ul>
              </div>
              <GroupTable people={g.people} number={i + 1} marked={find.hit} />
            </li>
          );
        })}
      </ul>
      {payload.sitOut.length > 0 && (
        <div className="flex items-center gap-3">
          <SitOutBench people={payload.sitOut} />
          <p className="min-w-0 break-words text-sm text-sub">
            Sitting out this round: {payload.sitOut.join(", ")}.
          </p>
        </div>
      )}
    </div>
  );
}

export function CafeFrameView({
  payload,
  surface,
  interactive = true,
}: ShowRendererProps<CafeFrame>) {
  const phone = surface === "phone";
  const finds = phone && interactive;
  const find = useFind(finds);
  const label = (i: number) => payload.tables[i].name || `Table ${i + 1}`;
  const matches: string[] = [];
  payload.tables.forEach((t, i) => {
    if (find.hit(t.host)) matches.push(`${t.host} hosts ${label(i)} and stays there.`);
    t.guests.filter(find.hit).forEach((p) => matches.push(`${p} goes to ${label(i)}.`));
  });

  return (
    <div className="space-y-4">
      <div className="space-y-1 text-center">
        {payload.title && <p className="break-words text-sm text-sub">{payload.title}</p>}
        <p
          className={
            phone ? "text-2xl font-bold text-text sm:text-3xl" : "text-lg font-semibold text-text"
          }
        >
          World Café, round {payload.round} of {payload.rounds}
        </p>
        <p className="text-sm text-sub">Hosts stay at their table; everyone else moves.</p>
      </div>
      {finds && (
        <FindBox
          find={find}
          status={findStatus(find.key, matches, "Nobody by that name at a table this round.")}
        />
      )}
      <ul className={cn("grid gap-3", phone ? "sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3")}>
        {payload.tables.map((t, i) => {
          const mine = find.hit(t.host) || t.guests.some(find.hit);
          return (
            <li key={i} className={tableCard(mine)}>
              <div className="min-w-0 flex-1 basis-24">
                <p className="break-words font-semibold text-text">{label(i)}</p>
                <p
                  className={cn(
                    "break-words text-sm text-sub",
                    find.hit(t.host) && "font-bold text-text"
                  )}
                >
                  Host: {t.host}
                </p>
                <ul className="mt-1 space-y-0.5" aria-label={`${label(i)} guests`}>
                  {t.guests.map((p, k) => (
                    <li
                      key={`${k}-${p}`}
                      className={cn(
                        "break-words text-text",
                        phone ? "text-base" : "text-sm",
                        find.hit(p) && "font-bold"
                      )}
                    >
                      {p}
                    </li>
                  ))}
                </ul>
              </div>
              <GroupTable cafe people={[t.host, ...t.guests]} number={i + 1} marked={find.hit} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export const TEAM_MIXER_RENDERERS: ShowRenderers = {
  [TEAM_MIXER_FRAME_KINDS.groups]: defineShowRenderer<GroupsFrame>(GroupsFrameView),
  [TEAM_MIXER_FRAME_KINDS.cafe]: defineShowRenderer<CafeFrame>(CafeFrameView),
};
