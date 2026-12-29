"use client";

/**
 * A strategy map drawn as nested lists, root first: each part's card, and
 * under it a list named "Under <part>" holding its children. With room for
 * four columns the lists stand beside their cards, so it reads from left to
 * right as such a map is drawn (level-tree.module.css); on a phone they hang
 * under them. `order` lets a page draw some children first (Impact Map's
 * focus path), and the way to the focus and on is inked in the accent. On the
 * wide map a part with nothing under it yet leads to an empty, dashed place.
 */

import type { ReactNode } from "react";
import { InkArt } from "@/components/ink/ink-art";
import type { StrategyMap, StrategyMapFormat, StrategyMapNode } from "@/lib/stores/workspace-types";
import { drawTree } from "@/lib/trees/parent-tree";
import { levelOf } from "@/lib/strategy-map/formats";
import { canAddUnder, focusOf, nodeTitle } from "@/lib/strategy-map/model";
import { cn } from "@/lib/utils";
import { EXPORT_SKIP } from "@/lib/utils/export-skip";
import { levelArt } from "./level-art";
import styles from "./level-tree.module.css";

/** A map is four levels deep: anything deeper is a hand-edited chain the page doesn't draw. */
const MAX_DEPTH = 4;

/**
 * Where the next level's first part will stand. Only a picture of what the card's
 * own "Add …" button says, so it is hidden from readers and left out of the PNG.
 */
function EmptyPlace({
  format,
  level,
  depth,
}: {
  format: StrategyMapFormat;
  level: number;
  depth: number;
}) {
  return (
    <span {...EXPORT_SKIP} className={styles.next} aria-hidden="true" data-empty={level}>
      <span className={styles.part} data-depth={depth}>
        <span className="flex min-h-[4.5rem] items-center gap-2 rounded-lg border-2 border-dashed border-border px-2.5 py-2 text-xs text-sub">
          <InkArt drawing={levelArt(format, level)} still className="h-9 w-9 shrink-0 opacity-50" />
          <span className="min-w-0 break-words">{levelOf(format, level).label}</span>
        </span>
      </span>
    </span>
  );
}

export function LevelTree({
  map,
  label,
  renderNode,
  order,
}: {
  map: StrategyMap;
  /** The outer list's name: "Impact map", "Strategy tree". */
  label: string;
  renderNode: (node: StrategyMapNode) => ReactNode;
  order?: (children: StrategyMapNode[]) => StrategyMapNode[];
}) {
  const drawn = drawTree(map.nodes);
  const seen = new Set<string>();
  const sorted = (list: StrategyMapNode[]) => (order ? order(list) : list);
  const focus = focusOf(map);
  /** On the way from the root to the focus, or one of the parts it needs. */
  const onPath = (n: StrategyMapNode | undefined) =>
    Boolean(
      focus && n && (n.id === focus.id || n.id === focus.parentId || n.parentId === focus.id)
    );
  const draw = (node: StrategyMapNode, depth: number, next?: StrategyMapNode): ReactNode => {
    if (depth >= MAX_DEPTH || seen.has(node.id)) return null;
    seen.add(node.id);
    const children = sorted(drawn.childrenOf(node.id));
    return (
      <li
        key={node.id}
        className={cn("min-w-0", styles.part)}
        data-depth={depth}
        // "on": the branch goes on past this card to the next one on the path.
        data-path={onPath(node) ? (onPath(next) ? "on" : "end") : undefined}
      >
        {renderNode(node)}
        {children.length > 0 && (
          <ul
            className={cn("ink-tree ml-1 pl-3 md:ml-2 md:pl-6", styles.branch)}
            aria-label={`Under ${nodeTitle(node, map.format)}`}
          >
            {children.map((c, i) => draw(c, depth + 1, children[i + 1]))}
          </ul>
        )}
        {children.length === 0 &&
          depth < MAX_DEPTH - 1 &&
          node.status !== "dropped" &&
          canAddUnder(map, node) && (
            <EmptyPlace format={map.format} level={node.level + 1} depth={depth + 1} />
          )}
      </li>
    );
  };
  return (
    <div className={cn("@container", styles.map)}>
      <ul className="space-y-3" aria-label={label}>
        {sorted(drawn.roots).map((n) => draw(n, 0))}
      </ul>
    </div>
  );
}
