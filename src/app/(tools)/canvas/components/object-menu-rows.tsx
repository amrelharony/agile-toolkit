"use client";

import { Fragment } from "react";
import {
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import type {
  ObjectMenuGroup,
  SelectionAction,
  SelectionActionId,
} from "../hooks/use-selection-actions";
import { BOARD_Z } from "../lib/layers";
import { useBoardPortal } from "./board-portal-host";

/** Touch rows reach 44 px (the primitives' own TOUCH_ROW does the padding). */
export const OBJECT_MENU_ITEM = "pointer-coarse:min-h-11";
/** Delete, set apart in the danger colour. */
const DESTRUCTIVE_ITEM = `${OBJECT_MENU_ITEM} text-danger focus:bg-danger/10 focus:text-danger`;

/**
 * One of the selection's actions as a menu row, with its key at the end
 * ("Ctrl+D"): shown to a mouse, named to a screen reader with
 * aria-keyshortcuts, left off on a touch screen.
 */
export function ObjectMenuRow({ action }: { action: SelectionAction }) {
  const Icon = action.icon;
  return (
    <DropdownMenuItem
      className={action.destructive ? DESTRUCTIVE_ITEM : OBJECT_MENU_ITEM}
      onSelect={action.run}
      aria-keyshortcuts={action.ariaKeys}
    >
      <Icon aria-hidden="true" />
      {action.label}
      {action.shortcut && (
        <DropdownMenuShortcut aria-hidden="true" className="pl-4 pointer-coarse:hidden">
          {action.shortcut}
        </DropdownMenuShortcut>
      )}
    </DropdownMenuItem>
  );
}

/**
 * One group of the object menu (objectMenuGroups): its rows, or one row
 * that opens them (Arrange ▸), whose submenu stands over the board's
 * layers as its menu does.
 */
export function ObjectMenuGroupRows({
  group,
  items,
}: {
  group: ObjectMenuGroup;
  items: Record<SelectionActionId, SelectionAction>;
}) {
  const host = useBoardPortal();
  const rows = group.ids.map((id) => <ObjectMenuRow key={id} action={items[id]} />);
  if (!group.submenu) return <>{rows}</>;
  const Icon = group.submenu.icon;
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger className={OBJECT_MENU_ITEM}>
        <Icon aria-hidden="true" />
        {group.submenu.label}
      </DropdownMenuSubTrigger>
      <DropdownMenuPortal container={host ?? undefined}>
        <DropdownMenuSubContent
          className="min-w-[12rem]"
          data-canvas-export-ignore="true"
          style={{ zIndex: BOARD_Z.objectMenu }}
        >
          {rows}
        </DropdownMenuSubContent>
      </DropdownMenuPortal>
    </DropdownMenuSub>
  );
}

/** Every group, a separator between neighbours. */
export function ObjectMenuGroups({
  groups,
  items,
}: {
  groups: readonly ObjectMenuGroup[];
  items: Record<SelectionActionId, SelectionAction>;
}) {
  return (
    <>
      {groups.map((g, i) => (
        <Fragment key={g.id}>
          {i > 0 && <DropdownMenuSeparator />}
          <ObjectMenuGroupRows group={g} items={items} />
        </Fragment>
      ))}
    </>
  );
}
