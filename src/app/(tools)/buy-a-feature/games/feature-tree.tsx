"use client";

/**
 * A feature tree: the product's ideas placed on rings from Roots (what
 * holds it up) to Someday, on branches the room names, or taken off the
 * tree. The board (`CellBoard`) is the accessible view; the drawing above
 * it is decoration. New ideas, typed or collected from the room, wait in
 * Not placed yet. Near ideas go to the backlog and Later ones onto the
 * roadmap in one go each, with one Undo.
 */

import { useRef, useState } from "react";
import { GitBranch, Pencil, Plus, Send, Trash2 } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { CellBoard, type BoardArt } from "@/components/boards/cell-board";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { Button } from "@/components/ui/button";
import { InkArt } from "@/components/ink/ink-art";
import { IconButton } from "@/components/ui/icon-button";
import { RING_ART } from "@/lib/ink/drawings/options/buy-a-feature";
import { EPIC_ROADMAP_ID } from "@/lib/roadmap/epic-source";
import {
  BRANCH_LABEL_MAX,
  LEAF_TEXT_MAX,
  TREE_RING_LABELS,
  addBranch,
  addLeaves,
  branchOf,
  branchProblem,
  editLeaf,
  leafRing,
  linkedTo,
  plural,
  removeBranch,
  removeLeaves,
  renameBranch,
  restoreLeaf,
  sendProblem,
  stampMove,
  treeLayout,
  unsentLeaves,
  withBranches,
} from "@/lib/buy-a-feature/product-games";
import { BUY_FEATURE_ACTIONS } from "@/lib/history/event-actions";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  TOOL_LIST_MAX,
  type HandoffRouteId,
  type ProductTreeLeaf,
} from "@/lib/stores/workspace-types";
import { LeafMark } from "./leaf-mark";
import { TreeDrawing } from "./tree-drawing";
import { TextForm } from "./text-form";
import { short, writeWithUndo, type GameHandle } from "./handle";
import { cantLoad } from "@/lib/utils/cant-load";

/** Which part of the tree each ring of the board is. */
const BOARD_ART: BoardArt<ProductTreeLeaf> = {
  lane: (lane) => {
    const ring = leafRing({ col: lane.id });
    return ring && <InkArt drawing={RING_ART[ring]} still className="h-7 w-7" />;
  },
};

/** The source tool, written as a constant so the hand-off scan finds every send. */
const BAF_TOOL = "buy-a-feature";

const NONE: readonly { id: string }[] = [];

export function FeatureTree({ handle }: { handle: GameHandle }) {
  const { game, readOnly } = handle;
  const announce = useAnnounce();
  const [editing, setEditing] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [sendNote, setSendNote] = useState<string | null>(null);
  const editButtons = useRef(new Map<string, HTMLButtonElement | null>());
  const renameButtons = useRef(new Map<string, HTMLButtonElement | null>());
  const addBranchRef = useRef<HTMLDivElement>(null);

  // The targets' ids now, so a near idea whose story was deleted can go again.
  const { stories, epics } = useWorkspaceStore(
    useShallow((s) => ({
      stories: s.stories ?? NONE,
      epics: (s.epicRoadmaps ?? []).find((d) => d.id === EPIC_ROADMAP_ID)?.epics ?? NONE,
    }))
  );
  const storyIds = new Set(stories.map((s) => s.id));
  const epicIds = new Set(epics.map((e) => e.id));
  const near = unsentLeaves(game, "near", "backlog-story", storyIds);
  const later = unsentLeaves(game, "later", "epic", epicIds);

  const branches = game.branches ?? [];
  const leaves = game.leaves ?? [];
  const layout = treeLayout(branches);
  const exampleReason = sendProblem(game);
  // An idea's number: the same on its leaf in the picture and on its card.
  const numberOf = new Map(leaves.map((l, i) => [l.id, i + 1]));

  /* ── Branches ───────────────────────────────────────────────────── */

  const addOne = (label: string) => {
    let added: string | undefined;
    const refused = handle.write((g) => {
      const r = addBranch(g, label);
      added = r.branchId;
      return r.refused ?? r.game;
    });
    if (refused) return refused;
    if (added) announce(`Added the branch “${short(label)}”.`);
    return null;
  };

  const rename = (id: string, label: string) => {
    const refused = handle.write((g) => {
      const r = renameBranch(g, id, label);
      return r.refused ?? r.game;
    });
    if (refused) return refused;
    closeRename(id);
    announce(`Renamed the branch to “${short(label)}”.`);
    return null;
  };

  /** Saved or cancelled: the form goes, and focus goes back to the branch's Rename. */
  const closeRename = (id: string) => {
    setRenaming(null);
    window.setTimeout(() => renameButtons.current.get(id)?.focus(), 0);
  };

  const removeOne = (id: string) => {
    const before = handle.read();
    const branch = (before?.branches ?? []).find((b) => b.id === id);
    if (!before || !branch) return;
    const index = (before.branches ?? []).indexOf(branch);
    const onIt = (before.leaves ?? []).filter((l) => l.col !== null && l.row === id);
    const refused = writeWithUndo(handle, {
      label: `Removed the branch “${short(branch.label)}”`,
      description:
        onIt.length > 0 ? `Its ${plural(onIt.length, "idea")} went to Not placed yet.` : undefined,
      what: "branch-removed",
      apply: (g) => removeBranch(g, id),
      // The branch comes back at its place, with its leaves where they were if they still wait in the tray.
      revert: (g) => {
        const list = g.branches ?? [];
        if (list.some((b) => b.id === id) || list.length >= TOOL_LIST_MAX.productBranches) return g;
        const at = Math.min(index, list.length);
        const back = withBranches(g, [...list.slice(0, at), branch, ...list.slice(at)]);
        const wait = new Set(onIt.map((l) => l.id));
        return {
          ...back,
          leaves: (back.leaves ?? []).map((l) => {
            const was = onIt.find((x) => x.id === l.id);
            return wait.has(l.id) && l.col === null && was
              ? { ...l, col: was.col, row: was.row, order: was.order }
              : l;
          }),
        };
      },
    });
    if (refused) {
      setProblem(refused);
      return;
    }
    setRenaming(null);
    // The row's buttons go with it: focus moves to adding a branch.
    window.setTimeout(() => addBranchRef.current?.querySelector<HTMLElement>("input")?.focus(), 0);
  };

  /* ── Leaves ─────────────────────────────────────────────────────── */

  const addIdea = (text: string) => {
    let added: string[] = [];
    const refused = handle.write((g) => {
      const r = addLeaves(g, [text]);
      added = r.added;
      return r.added.length > 0 ? r.game : (r.refused ?? "The tree has that idea already.");
    });
    if (refused) return refused;
    if (added.length > 0) announce(`Added “${short(text)}” to Not placed yet.`);
    return null;
  };

  const edit = (leaf: ProductTreeLeaf, text: string) => {
    const refused = handle.write((g) => {
      const r = editLeaf(g, leaf.id, text);
      return r.refused ?? r.game;
    });
    if (refused) return refused;
    closeEdit(leaf.id);
    return null;
  };

  const closeEdit = (id: string) => {
    setEditing(null);
    window.setTimeout(() => editButtons.current.get(id)?.focus(), 0);
  };

  const remove = (leaf: ProductTreeLeaf) => {
    const refused = writeWithUndo(handle, {
      label: `Deleted “${short(leaf.text)}”`,
      what: "leaf-removed",
      apply: (g) => removeLeaves(g, [leaf.id]),
      revert: (g) => restoreLeaf(g, leaf),
    });
    if (refused) setProblem(refused);
    else setProblem(null);
  };

  const onBoardChange = (next: ProductTreeLeaf[], info: { moved: string }) => {
    const before = leaves.find((l) => l.id === info.moved);
    const after = next.find((l) => l.id === info.moved);
    const refused = handle.write((g) => ({
      ...g,
      leaves: stampMove(g.leaves ?? [], next, info.moved),
    }));
    if (refused) {
      setProblem(refused);
      return;
    }
    setProblem(null);
    if (before && after && before.col !== after.col) {
      handle.log(BUY_FEATURE_ACTIONS.LEAF_MOVED, { ring: leafRing(after) });
    }
  };

  /* ── Sends ──────────────────────────────────────────────────────── */

  const sendRing = async (
    route: HandoffRouteId,
    todo: readonly ProductTreeLeaf[],
    label: string
  ) => {
    if (exampleReason || todo.length === 0) return;
    const code = await import("@/lib/handoffs/send").catch(cantLoad("what sends these ideas"));
    if (!code) return;
    const leafOf = (id: string) => (handle.read()?.leaves ?? []).find((l) => l.id === id);
    const sent = code.sendHandoffBatch(
      route,
      todo.map((l) => {
        const branch = branchOf(game, l);
        return {
          src: {
            title: l.text,
            description: `From the feature tree for ${game.title}${branch ? `, on the ${branch} branch` : ""}.`,
            sourceRef: { tool: BAF_TOOL, id: l.id, doc: game.id },
          },
          links: {
            getLinks: () => leafOf(l.id)?.sentTo,
            setLinks: (update) => {
              handle.write((g) => ({
                ...g,
                leaves: (g.leaves ?? []).map((x) =>
                  x.id === l.id ? { ...x, sentTo: update(x.sentTo) } : x
                ),
              }));
            },
          },
        };
      }),
      label
    );
    if (sent.length === 0) {
      setSendNote("Nothing was sent: the target can't take these ideas right now.");
      return;
    }
    setSendNote(null);
    handle.log(BUY_FEATURE_ACTIONS.PRODUCT_ITEM_SENT, { kind: "tree", route, count: sent.length });
    announce(label);
  };

  const nearLabel = `Add ${plural(near.length, "near idea")} to the backlog`;
  const laterLabel = `Put ${plural(later.length, "later idea")} on the roadmap`;
  const sendReasonId = `${game.id}-send-reason`;

  return (
    <div className="space-y-4">
      <TreeDrawing game={game} />

      <section aria-labelledby={`${game.id}-branches`} className="min-w-0 space-y-2">
        <h3
          id={`${game.id}-branches`}
          className="flex items-center gap-1.5 text-sm font-semibold text-text"
        >
          <GitBranch className="h-4 w-4 text-accent" aria-hidden="true" />
          Branches
        </h3>
        {branches.length === 0 ? (
          <p className="text-sm text-sub">
            No branches yet: every idea sits on one trunk. Name the product&apos;s areas to give
            each its own row.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {branches.map((b) => (
              <li key={b.id} className="flex min-w-0 flex-wrap items-center gap-2">
                {renaming === b.id ? (
                  <TextForm
                    className="flex-1 basis-64"
                    label={`Rename ${b.label}`}
                    hideLabel
                    initial={b.label}
                    max={BRANCH_LABEL_MAX}
                    blank="Name the branch."
                    problem={(t) => branchProblem(t, handle.read()?.branches ?? [], b.id)}
                    submitLabel="Save"
                    onSave={(t) => rename(b.id, t)}
                    onCancel={() => closeRename(b.id)}
                  />
                ) : (
                  <>
                    <span className="min-w-0 flex-1 basis-32 break-words text-sm text-text">
                      {b.label}
                    </span>
                    {!readOnly && (
                      <span className="flex items-center gap-1">
                        <IconButton
                          ref={(el) => {
                            renameButtons.current.set(b.id, el);
                          }}
                          label={`Rename ${b.label}`}
                          icon={<Pencil aria-hidden="true" />}
                          onClick={() => setRenaming(b.id)}
                        />
                        <IconButton
                          label={`Remove the branch ${b.label}`}
                          icon={<Trash2 aria-hidden="true" />}
                          onClick={() => removeOne(b.id)}
                        />
                      </span>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        {!readOnly &&
          (branches.length < TOOL_LIST_MAX.productBranches ? (
            <div ref={addBranchRef}>
              <TextForm
                label="New branch"
                placeholder="e.g. Payments"
                max={BRANCH_LABEL_MAX}
                blank="Name the branch."
                problem={(t) => branchProblem(t, handle.read()?.branches ?? [])}
                submitLabel="Add branch"
                submitIcon={<Plus aria-hidden="true" />}
                onSave={addOne}
              />
            </div>
          ) : (
            <p className="text-sm text-sub">
              A tree holds {TOOL_LIST_MAX.productBranches} branches. Remove one to add another.
            </p>
          ))}
      </section>

      {!readOnly && (
        <TextForm
          label="New idea"
          placeholder="e.g. Pay with a saved card"
          hint="It waits in Not placed yet until you move it onto a ring."
          max={LEAF_TEXT_MAX}
          blank="Write the idea."
          submitLabel="Add idea"
          submitIcon={<Plus aria-hidden="true" />}
          onSave={addIdea}
        />
      )}

      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}

      <CellBoard<ProductTreeLeaf>
        layout={layout}
        cards={leaves}
        art={BOARD_ART}
        label={`Feature tree for ${game.title}`}
        disabled={readOnly}
        drag={editing === null}
        onChange={onBoardChange}
        cardLabel={(l) => l.text}
        renderCard={(l) => (
          <div className="space-y-1">
            {editing === l.id && !readOnly && (
              <TextForm
                label={`Edit ${short(l.text, 30)}`}
                hideLabel
                initial={l.text}
                max={LEAF_TEXT_MAX}
                blank="Write the idea."
                submitLabel="Save"
                onSave={(t) => edit(l, t)}
                onCancel={() => closeEdit(l.id)}
              />
            )}
            <LeafFacts leaf={l} n={numberOf.get(l.id)} storyIds={storyIds} epicIds={epicIds} />
          </div>
        )}
        renderActions={
          readOnly
            ? undefined
            : (l) => (
                <span className="flex items-center gap-1">
                  <IconButton
                    ref={(el) => {
                      editButtons.current.set(l.id, el);
                    }}
                    label={`Edit ${l.text}`}
                    icon={<Pencil aria-hidden="true" />}
                    onClick={() => setEditing(l.id)}
                  />
                  <IconButton
                    label={`Delete ${l.text}`}
                    icon={<Trash2 aria-hidden="true" />}
                    onClick={() => remove(l)}
                  />
                </span>
              )
        }
      />

      <section aria-labelledby={`${game.id}-send`} className="min-w-0 space-y-2">
        <h3
          id={`${game.id}-send`}
          className="flex items-center gap-1.5 text-sm font-semibold text-text"
        >
          <Send className="h-4 w-4 text-accent" aria-hidden="true" />
          Send on
        </h3>
        {near.length === 0 && later.length === 0 ? (
          <p className="text-sm text-sub">
            Ideas on Near go to the backlog as stories, and ideas on Later onto the Epic Roadmap.
            Nothing on either is waiting to go.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {near.length > 0 && (
              <Button
                type="button"
                variant="toolkit"
                size="sm"
                disabled={exampleReason !== null}
                aria-describedby={exampleReason ? sendReasonId : undefined}
                onClick={() =>
                  void sendRing(
                    "backlog-story",
                    near,
                    `Added ${plural(near.length, "near idea")} to the backlog`
                  )
                }
              >
                {nearLabel}
              </Button>
            )}
            {later.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={exampleReason !== null}
                aria-describedby={exampleReason ? sendReasonId : undefined}
                onClick={() =>
                  void sendRing(
                    "epic",
                    later,
                    `Put ${plural(later.length, "later idea")} on the roadmap`
                  )
                }
              >
                {laterLabel}
              </Button>
            )}
          </div>
        )}
        {exampleReason && (near.length > 0 || later.length > 0) && (
          <p id={sendReasonId} className="text-xs text-sub">
            {exampleReason}
          </p>
        )}
        {sendNote && (
          <p role="status" className="text-sm text-sub">
            {sendNote}
          </p>
        )}
      </section>
    </div>
  );
}

/** Under an idea: which leaf of the picture it is, its upvotes from the room, and where it was before its last move. */
function LeafFacts({
  leaf,
  n,
  storyIds,
  epicIds,
}: {
  leaf: ProductTreeLeaf;
  n: number | undefined;
  storyIds: ReadonlySet<string>;
  epicIds: ReadonlySet<string>;
}) {
  const facts: string[] = [];
  if (leaf.votes) facts.push(plural(leaf.votes, "vote"));
  if (leaf.wasRing && leaf.col !== null && leaf.col !== leaf.wasRing) {
    facts.push(
      leaf.col === "off"
        ? `Taken off, was ${TREE_RING_LABELS[leaf.wasRing]}`
        : `Moved from ${TREE_RING_LABELS[leaf.wasRing]}`
    );
  }
  // Only while the story or the epic is still there: one deleted there can go again.
  if (linkedTo(leaf.sentTo, "backlog-story", storyIds)) facts.push("In the backlog");
  if (linkedTo(leaf.sentTo, "epic", epicIds)) facts.push("On the roadmap");
  const ring = leafRing(leaf);
  const mark = ring !== null && n !== undefined;
  if (facts.length === 0 && !mark) return null;
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      {mark && <LeafMark ring={ring} n={n} />}
      {facts.length > 0 && <p className="min-w-0 text-xs text-sub">{facts.join(" · ")}</p>}
    </div>
  );
}
