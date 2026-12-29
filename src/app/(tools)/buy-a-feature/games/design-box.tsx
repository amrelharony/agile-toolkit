"use client";

/**
 * Design the box: each team designs the box their product would sell in
 * (its name, a tagline, what's on the front, the big reasons on the
 * front and the details on the back), at their own table, then pitches it
 * on a 2-minute timer (started here; its clock is the page's, beside the
 * Game switcher, so it stays in reach whichever game is on screen). The room says which box it would buy in a Quick
 * Vote poll, the points on more than one box show what people value, and
 * a point goes to the Hypothesis Tracker or the backlog. No room and no AI
 * here: the boxes are made at the tables.
 */

import { useRef, useState } from "react";
import Link from "@/components/motion/transition-link";
import { Pencil, Plus, Trash2, Vote } from "lucide-react";
import { SectionItemsCard } from "@/components/sectioned/section-items-card";
import { SendToMenu } from "@/components/handoff/send-to-menu";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { IconButton } from "@/components/ui/icon-button";
import { canvasPoll } from "@/lib/product-canvas/poll";
import {
  BOX_POLL_QUESTION,
  BOX_SECTION_MAX,
  BOX_SIDES,
  BOX_TEAM_MAX,
  PRODUCT_BOX_FORMAT,
  addBox,
  boxName,
  commonPoints,
  newPointId,
  plural,
  removeBox,
  renameTeam,
  restoreBox,
  sendProblem,
  sentRoute,
  setBoxSection,
  teamProblem,
} from "@/lib/buy-a-feature/product-games";
import { BUY_FEATURE_ACTIONS } from "@/lib/history/event-actions";
import {
  TOOL_LIST_MAX,
  type HandoffLink,
  type HandoffRouteId,
  type ProductBox,
  type SectionItem,
} from "@/lib/stores/workspace-types";
import { dockOwnedBy, useDockTimer } from "@/lib/timer/dock-timer";
import { DockTimebox } from "../../example-mapping/timebox";
import { PITCH_HREF, PITCH_MINUTES, focusPitchClockOnShow } from "./pitch-clock";
import { BoxMark, BoxPicture, boxPaints } from "./box-art";
import { TextForm } from "./text-form";
import { short, writeWithUndo, type GameHandle } from "./handle";

/** The source tool, written as a constant so the hand-off scan finds every send. */
const BAF_TOOL = "buy-a-feature";

/** Where a point on a box can go: a hypothesis to test, or the backlog. */
const POINT_ROUTES: readonly HandoffRouteId[] = ["hypothesis", "backlog-story"];

const isSide = (id: string) => (BOX_SIDES as readonly string[]).includes(id);

export function DesignBox({ handle }: { handle: GameHandle }) {
  const { game, readOnly } = handle;
  const announce = useAnnounce();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const addRef = useRef<HTMLDivElement>(null);
  // A pitch being timed (this game's or another's): its clock is beside the Game switcher.
  const dock = useDockTimer((s) => s.timer);
  const timing = Boolean(dockOwnedBy(PITCH_HREF, dock));
  const renameButtons = useRef(new Map<string, HTMLButtonElement | null>());
  const boxes = game.boxes ?? [];
  const exampleReason = sendProblem(game);
  // On repeated rows only the first Send to says why it is off.
  const firstPoint = boxes
    .flatMap((b) => BOX_SIDES.flatMap((side) => b.sections[side] ?? []))
    .at(0)?.id;
  const poll =
    boxes.length >= 2
      ? canvasPoll(
          BOX_POLL_QUESTION,
          boxes.map((b) => ({ id: b.id, title: boxName(b) }))
        )
      : null;
  const common = commonPoints(boxes);
  const placeOf = new Map(boxes.map((b, i) => [b.id, i]));
  const paints = boxPaints(boxes.map((b) => b.team));

  const add = (team: string) => {
    let id: string | undefined;
    const refused = handle.write((g) => {
      const r = addBox(g, team);
      id = r.boxId;
      return r.refused ?? r.game;
    });
    if (refused) return refused;
    if (id) announce(`Added a box for ${short(team)}.`);
    return null;
  };

  const rename = (box: ProductBox, team: string) => {
    const refused = handle.write((g) => {
      const r = renameTeam(g, box.id, team);
      return r.refused ?? r.game;
    });
    if (refused) return refused;
    closeRename(box.id);
    return null;
  };

  /** Saved or cancelled: the form goes, and focus goes back to the box's Rename. */
  const closeRename = (boxId: string) => {
    setRenaming(null);
    window.setTimeout(() => renameButtons.current.get(boxId)?.focus(), 0);
  };

  const remove = (box: ProductBox) => {
    const index = boxes.findIndex((b) => b.id === box.id);
    const refused = writeWithUndo(handle, {
      label: `Deleted the box of ${short(box.team)}`,
      what: "box-removed",
      apply: (g) => removeBox(g, box.id),
      revert: (g) => restoreBox(g, box, index),
    });
    if (refused) {
      setProblem(refused);
      return;
    }
    setProblem(null);
    setRenaming(null);
    // The box's controls go with it: focus moves to adding a box.
    window.setTimeout(() => addRef.current?.querySelector<HTMLElement>("input")?.focus(), 0);
  };

  /** One section of a box, written through the format's reader. */
  const writeSection = (boxId: string, sectionId: string, items: readonly SectionItem[]) =>
    handle.write((g) => {
      const r = setBoxSection(g, boxId, sectionId, items);
      return r.refused ?? r.game;
    });

  /** A point's links changed (a send, or its Undo); a send is logged, by route and count only. */
  const linksChange =
    (boxId: string, side: string, itemId: string) =>
    (update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]) => {
      let added: HandoffRouteId | null = null;
      handle.write((g) => {
        const box = (g.boxes ?? []).find((b) => b.id === boxId);
        if (!box) return g;
        const items = (box.sections[side] ?? []).map((x) => {
          if (x.id !== itemId) return x;
          const next = update(x.sentTo);
          // By target: a send again after the hypothesis or story was deleted counts too.
          added = sentRoute(x.sentTo, next);
          return { ...x, sentTo: next };
        });
        const r = setBoxSection(g, boxId, side, items);
        return r.refused ?? r.game;
      });
      if (added)
        handle.log(BUY_FEATURE_ACTIONS.PRODUCT_ITEM_SENT, { kind: "box", route: added, count: 1 });
    };

  const pointOf = (boxId: string, side: string, itemId: string) =>
    (handle.read()?.boxes ?? [])
      .find((b) => b.id === boxId)
      ?.sections[side]?.find((x) => x.id === itemId);

  return (
    <div className="space-y-4">
      {timing ? (
        <p className="text-sm text-sub">
          A pitch is being timed: its clock is under the Game switcher.
        </p>
      ) : (
        !readOnly && (
          <DockTimebox
            label={`Design the box · ${game.title}`}
            href={PITCH_HREF}
            minutes={PITCH_MINUTES}
            what="a pitch"
            onStart={focusPitchClockOnShow}
          />
        )
      )}

      {!readOnly &&
        (boxes.length < TOOL_LIST_MAX.productBoxes ? (
          <div ref={addRef}>
            <TextForm
              label="Team"
              placeholder="e.g. Blue table"
              hint="One box a team."
              max={BOX_TEAM_MAX}
              blank="Name the team."
              problem={(t) => teamProblem(t, handle.read()?.boxes ?? [])}
              submitLabel="Add a box"
              submitIcon={<Plus aria-hidden="true" />}
              onSave={add}
            />
          </div>
        ) : (
          <p className="text-sm text-sub">
            A game holds {TOOL_LIST_MAX.productBoxes} boxes. Delete one to add another.
          </p>
        ))}

      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}

      {boxes.length === 0 ? (
        <p className="text-sm text-sub">
          No boxes yet. Add one for each team, then fill it in as they design it.
        </p>
      ) : (
        <div className="space-y-5">
          {boxes.map((box, i) => (
            <section
              key={box.id}
              aria-labelledby={`${box.id}-heading`}
              className="@container min-w-0 space-y-3 rounded-lg border border-border p-3"
            >
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <h3
                  id={`${box.id}-heading`}
                  className="flex min-w-0 flex-1 basis-48 items-center gap-1.5 text-base font-semibold text-text"
                >
                  <BoxMark tone={paints[i]} />
                  <span className="min-w-0 break-words">
                    Box {i + 1}: {box.team}
                  </span>
                </h3>
                {!readOnly && renaming !== box.id && (
                  <span className="flex items-center gap-1">
                    <IconButton
                      ref={(el) => {
                        renameButtons.current.set(box.id, el);
                      }}
                      label={`Rename the team ${box.team}`}
                      icon={<Pencil aria-hidden="true" />}
                      onClick={() => setRenaming(box.id)}
                    />
                    <IconButton
                      label={`Delete the box of ${box.team}`}
                      icon={<Trash2 aria-hidden="true" />}
                      onClick={() => remove(box)}
                    />
                  </span>
                )}
              </div>
              {renaming === box.id && (
                <TextForm
                  label={`Rename the team ${box.team}`}
                  hideLabel
                  initial={box.team}
                  max={BOX_TEAM_MAX}
                  blank="Name the team."
                  problem={(t) => teamProblem(t, handle.read()?.boxes ?? [], box.id)}
                  submitLabel="Save"
                  onSave={(t) => rename(box, t)}
                  onCancel={() => closeRename(box.id)}
                />
              )}
              <div className="flex flex-col gap-4 @2xl:flex-row @2xl:items-start">
                {/* Beside the cards it stays in sight, so each word shows on it as it's written. */}
                <div className="shrink-0 self-center @2xl:sticky @2xl:top-20 @2xl:self-start">
                  <BoxPicture box={box} tone={paints[i]} />
                </div>
                <div className="min-w-0 flex-1 space-y-3">
                  {PRODUCT_BOX_FORMAT.sections.map((def) => (
                    <SectionItemsCard
                      key={`${game.id}:${box.id}:${def.id}`}
                      def={def}
                      items={box.sections[def.id]}
                      itemMax={BOX_SECTION_MAX[def.id]}
                      disabled={readOnly}
                      makeItem={(text): SectionItem => ({ id: newPointId(), text })}
                      onChange={(next) => writeSection(box.id, def.id, next) ?? undefined}
                      update={(fn) => {
                        const cur = (handle.read()?.boxes ?? []).find((b) => b.id === box.id);
                        if (!cur) return "That box isn't in the game any more.";
                        return (
                          writeSection(box.id, def.id, fn(cur.sections[def.id] ?? [])) ?? undefined
                        );
                      }}
                      renderActions={
                        isSide(def.id)
                          ? (item) => (
                              <SendToMenu
                                routes={POINT_ROUTES}
                                item={{
                                  title: item.text,
                                  description: `People value this: it was on the box ${box.team} designed for ${game.title}.`,
                                  sourceRef: { tool: BAF_TOOL, id: item.id, doc: game.id },
                                }}
                                sentTo={item.sentTo}
                                getLinks={() => pointOf(box.id, def.id, item.id)?.sentTo}
                                onLinksChange={linksChange(box.id, def.id, item.id)}
                                disabled={exampleReason !== null}
                                disabledReason={item.id === firstPoint ? exampleReason : null}
                              />
                            )
                          : undefined
                      }
                    />
                  ))}
                </div>
              </div>
            </section>
          ))}
        </div>
      )}

      <section aria-labelledby={`${game.id}-poll`} className="min-w-0 space-y-2">
        <h3
          id={`${game.id}-poll`}
          className="flex items-center gap-1.5 text-sm font-semibold text-text"
        >
          <Vote className="h-4 w-4 text-accent" aria-hidden="true" />
          {BOX_POLL_QUESTION}
        </h3>
        {poll ? (
          <>
            <p className="text-sm text-sub">
              Quick Vote opens with one option a box, each starting with its number:{" "}
              {boxes.map((b, i) => `${i + 1} ${boxName(b)}`).join(", ")}.
            </p>
            <Link
              href={poll.href}
              className="inline-flex min-h-11 items-center text-sm font-medium text-accent underline-offset-4 hover:underline pointer-fine:md:min-h-0"
            >
              Ask the room in Quick Vote
            </Link>
          </>
        ) : (
          <p className="text-sm text-sub">
            Add two boxes or more to ask which one the room would buy.
          </p>
        )}
      </section>

      <section aria-labelledby={`${game.id}-common`} className="min-w-0 space-y-2">
        <h3 id={`${game.id}-common`} className="text-sm font-semibold text-text">
          Points on more than one box
        </h3>
        {common.length === 0 ? (
          <p className="text-sm text-sub">
            None yet. A point two teams both put on their box, in the same words, shows here.
          </p>
        ) : (
          <ul className="space-y-2 text-sm">
            {common.map((p) => (
              <li key={p.text} className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
                <span className="flex shrink-0 gap-0.5" aria-hidden="true">
                  {p.boxes.map((b) => (
                    <BoxMark key={b.boxId} tone={paints[placeOf.get(b.boxId) ?? 0]} />
                  ))}
                </span>
                <span className="min-w-0 flex-1 basis-48 break-words text-text">
                  {p.text}{" "}
                  <span className="text-xs text-sub">
                    (on {plural(p.boxes.length, "box", "boxes")}:{" "}
                    {p.boxes.map((b) => b.team).join(", ")})
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
        <Link
          href="/product-canvas"
          className="inline-flex min-h-11 items-center text-sm font-medium text-accent underline-offset-4 hover:underline pointer-fine:md:min-h-0"
        >
          Turn the winning box into a Vision Board in Product Canvas
        </Link>
      </section>
    </div>
  );
}
