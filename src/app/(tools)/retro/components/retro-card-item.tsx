"use client";

/**
 * A single retro card. Adapts its affordances to the current phase: delete +
 * group-with in Write, vote heart in Vote/Discuss/Actions, click-to-focus in
 * Discuss, and the action-item checkbox + assignee input in Actions. Grouped
 * child cards render indented under their parent and inherit its visual state;
 * once voting starts, the parent says how many votes they make together.
 *
 * Click-to-focus: in Discuss the card text is a button whose ::after stretches
 * over the whole card, so the card stays clickable while the vote button sits
 * above it (a role="button" card can't contain the vote button).
 *
 * `canModerate={false}` (a visitor-room participant) keeps only the vote
 * button in the Vote phase. Votes, action items and assignees still show,
 * read-only; group, discuss focus and Send to are gone, and Delete is there
 * only on a card the participant added (`ownCard`, "Delete my card").
 *
 * Taking a vote back: with `onUnvote` and `myVotes` above zero, the Vote
 * phase adds a button beside the heart that takes one of the voter's votes
 * off this card ("Take my vote back", or `unvoteLabel` for a named voter).
 *
 * Editing: with `onEdit`, the card text is click-to-edit in every phase
 * (Enter saves, Escape cancels, an emptied card reverts). In Discuss, where
 * a click on the card focuses it, an Edit button opens the editor instead.
 * Without `onEdit` (a participant) the text is read-only.
 *
 * Touch: the Edit, vote and Delete buttons get a 44×44 hit area on coarse
 * pointers without growing the row (CARD_ICON_TOUCH); desktop is unchanged.
 *
 * An action's owner is picked from the team roster and saved when the field
 * is left (OwnerField). A card another tool sent here (a kudos, a red health
 * check) links back to it ("From kudos"). Example cards can't be sent to
 * another tool: the example must never reach the team's real backlog.
 *
 * On an overall retro (`teams`), the host's card has a team select: the
 * team that raised it ("No team" clears it), or on an action item "Which
 * team takes it?", where "All teams" is one more choice. A participant
 * never gets `teams`: team tags stay on the host's board.
 */

import { useId, useRef } from "react";
import { motion } from "framer-motion";
import { Heart, Trash2, CheckSquare, Square, Pencil, Undo2 } from "lucide-react";
import { SourceLink } from "@/components/handoff/source-link";
import { isExampleId } from "@/components/tool-frame/example-data";
import { InlineItemEditor, useInlineEdit } from "@/components/shared/inline-item-editor";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { RetroColumn } from "@/lib/constants/retro-formats";
import type { HandoffLink } from "@/lib/handoffs/types";
import { SendToMenu } from "@/components/handoff/send-to-menu";
import { RETRO_ACTION_ROUTES } from "@/lib/retro/actions";
import { RETRO_CURRENT_ID } from "@/lib/retro/board";
import { votesWithGroup } from "@/lib/retro/cards";
import { ALL_TEAMS, ALL_TEAMS_LABEL, teamIn } from "@/lib/retro/overall-format";
import type { BoardPhase, RetroCard } from "../types";
import { focusSoon } from "../../sprint-goal/focus";
import { deleteCardFrom, focusGroupedCard } from "../focus";
import { shortText } from "../helpers";
import { OwnerField } from "./owner-field";

// Where a retro action can be sent (lib/retro/actions): an impediment, a
// Kanban card, or a story in the backlog for Sprint Planning.
export { RETRO_ACTION_ROUTES };

/**
 * Touch sizing for the card's small icon buttons (Edit, vote, Delete). On a
 * coarse pointer the button grows to 44×44 (min-touch-coarse) around a glyph
 * that stays where it was, and the negative vertical margin hands the extra
 * height to the card's padding, so the row doesn't get taller. Fine pointers
 * keep the small desktop size. These are plain buttons on purpose: a utility
 * min-height (IconButton's min-h-6, Button's md:min-h-0) would outrank the
 * coarse minimum. A hover tint on one of them is pointer-fine only: phones
 * keep :hover after a tap, and on the 44×44 box it would linger as a big
 * tinted square around a small glyph.
 */
const CARD_ICON_TOUCH =
  "min-touch-coarse pointer-coarse:-my-3 inline-flex items-center justify-center";

/**
 * An overall retro card's team select: 44 px and 16 px text on a phone (no
 * iOS zoom on focus), compact for a mouse.
 */
const TEAM_SELECT_CLASS =
  "h-11 min-w-0 max-w-full rounded-md border border-border bg-cardH px-2 text-base text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-fine:h-7 pointer-fine:text-xs";

/** The select's value for no team. */
const NO_TEAM = "";

/** In place of "Send to…" on an example card. */
export function ExampleNotSent({ className }: { className?: string }) {
  return (
    <span className={`text-xs text-sub ${className ?? ""}`}>
      Example card: not sent to other tools
    </span>
  );
}

export function RetroCardItem({
  card,
  allCards,
  phase,
  canVote,
  highlighted = false,
  highlightWord,
  onVote,
  onDelete,
  onGroup,
  onToggleAction,
  onAssigneeChange,
  onToggleDiscussing,
  onLinksChange,
  onEdit,
  maxCardLength,
  canModerate = true,
  ownCard = false,
  myVotes = 0,
  onUnvote,
  unvoteLabel = "Take my vote back",
  teams,
  onTeamChange,
}: {
  card: RetroCard;
  allCards: RetroCard[];
  column: RetroColumn;
  phase: BoardPhase;
  canVote: boolean;
  /** Ringed: the card's group uses the common word picked under "Common words". */
  highlighted?: boolean;
  /** That word, so a ringed card says it to screen readers (the ring is visual only). */
  highlightWord?: string;
  onVote: (id: string) => void;
  onDelete: (id: string) => void;
  onGroup: (id: string, parentId: string | null) => void;
  onToggleAction: (id: string) => void;
  onAssigneeChange: (id: string, val: string) => void;
  onToggleDiscussing: (id: string) => void;
  /** Record where an action was sent; without it the card offers no Send to. */
  onLinksChange?: (
    id: string,
    update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]
  ) => void;
  /** Change the card's text. Without it the text is read-only (a room participant). */
  onEdit?: (id: string, text: string) => void;
  /** Longest card text the editor accepts, as the add box does. */
  maxCardLength?: number;
  /** False for a visitor-room participant: vote in Vote, everything else read-only. */
  canModerate?: boolean;
  /** A participant's own card: it may delete it in Write ("Delete my card"). */
  ownCard?: boolean;
  /** Votes the current voter has on this card. */
  myVotes?: number;
  /** Take one of the current voter's votes off this card. Without it there's no take-back. */
  onUnvote?: (id: string) => void;
  /** The take-back button's name: "Take my vote back", or one naming the voter. */
  unvoteLabel?: string;
  /** An overall retro's teams: the card gets a team select. */
  teams?: readonly string[] | null;
  /** Set the card's team (null for none). */
  onTeamChange?: (id: string, team: string | null) => void;
}) {
  const edit = useInlineEdit();
  const voteRef = useRef<HTMLButtonElement>(null);
  const unvoteRef = useRef<HTMLButtonElement>(null);
  const teamId = useId();
  const showTeam = canModerate && Boolean(teams && teams.length > 0 && onTeamChange);
  const team = teams ? (teamIn(card, teams) ?? NO_TEAM) : NO_TEAM;
  const otherCards = allCards.filter(
    (c) => c.id !== card.id && c.columnKey === card.columnKey && c.groupedWith === null
  );

  const isDiscussing = card.discussing;
  // Only top-level cards in the Discuss phase get the click-to-focus affordance.
  // Grouped child cards inherit visual state from the parent and aren't toggled.
  const isDiscussClickable = canModerate && phase === "discuss" && card.groupedWith === null;
  const votesLabel = `${card.votes} ${card.votes === 1 ? "vote" : "votes"}`;
  // The cards under this one are discussed with it, so their votes count for it.
  const grouped =
    card.groupedWith === null ? allCards.filter((c) => c.groupedWith === card.id) : [];
  const groupVotes = votesWithGroup(allCards)(card);
  const isExample = isExampleId(card.id);
  const canUnvote = phase === "vote" && onUnvote !== undefined && myVotes > 0;
  const canDelete = phase === "write" && (canModerate || ownCard);

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.2 }}
      className={`group relative rounded-lg border p-3 transition-all duration-200 ${
        isDiscussClickable ? "cursor-pointer" : ""
      } ${
        isDiscussing
          ? "border-accent-cyan bg-accent-cyan/10 shadow-neon-cyan"
          : card.groupedWith !== null
            ? "border-border bg-cardH ml-6 opacity-80"
            : "border-border bg-card hover:border-border"
      }${
        // The common-word ring; the discussing highlight takes priority.
        highlighted && !isDiscussing ? " ring-2 ring-accent/70" : ""
      }`}
      data-highlighted={highlighted || undefined}
      data-card-id={card.id}
    >
      {highlighted && highlightWord && (
        <span className="sr-only">Ringed for “{highlightWord}”.</span>
      )}
      <div className="flex items-start gap-2">
        {/* Action item checkbox in actions phase (a read-only mark for participants) */}
        {phase === "actions" && card.groupedWith === null && !canModerate && card.isActionItem && (
          <span className="-m-1 p-1 mt-0.5 shrink-0">
            <CheckSquare className="w-4 h-4 text-accent" aria-hidden="true" />
            <span className="sr-only">Action item</span>
          </span>
        )}
        {phase === "actions" && card.groupedWith === null && canModerate && (
          <button
            type="button"
            onClick={() => onToggleAction(card.id)}
            aria-label="Action item"
            aria-pressed={card.isActionItem}
            className="min-touch-coarse -m-1 p-1 mt-0.5 shrink-0 text-sub hover:text-accent transition-colors"
          >
            {card.isActionItem ? (
              <CheckSquare className="w-4 h-4 text-accent" aria-hidden="true" />
            ) : (
              <Square className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        )}

        {edit.editing && onEdit ? (
          <InlineItemEditor
            className="flex-1"
            label="Edit card"
            title={card.text}
            titleLabel="Card text"
            titleMaxLength={maxCardLength}
            onDone={(next, { refocus }) => {
              edit.stop({ refocus });
              if (next) onEdit(card.id, next.title);
            }}
          />
        ) : isDiscussClickable ? (
          <button
            type="button"
            onClick={() => onToggleDiscussing(card.id)}
            aria-pressed={isDiscussing}
            className="min-w-0 flex-1 text-left text-sm leading-relaxed text-text focus-visible:outline-none after:absolute after:inset-0 after:rounded-[inherit] after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-accent"
          >
            {card.text}
          </button>
        ) : onEdit ? (
          <button
            ref={edit.triggerRef}
            type="button"
            onClick={edit.start}
            title="Click to edit"
            className={`flex-1 min-w-0 break-words rounded-sm text-left text-sm leading-relaxed cursor-text transition-colors hover:text-accent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent ${
              card.isActionItem && phase === "actions" ? "text-accent" : "text-text"
            }`}
          >
            {card.text}
          </button>
        ) : (
          <p
            className={`min-w-0 flex-1 text-sm leading-relaxed ${
              card.isActionItem && phase === "actions" ? "text-accent" : "text-text"
            }`}
          >
            {card.text}
          </p>
        )}

        <div className="flex items-center gap-1 shrink-0">
          {/* Edit, in Discuss: a click on the card text focuses the card there */}
          {isDiscussClickable && onEdit && !edit.editing && (
            <button
              ref={edit.triggerRef}
              type="button"
              onClick={edit.start}
              aria-label="Edit card"
              // The ghost Button's sound and haptic tick, which it had as an IconButton.
              data-variant="ghost"
              data-haptic="tick"
              className={`relative z-10 ${CARD_ICON_TOUCH} h-6 w-6 p-1 rounded-md text-sub transition-colors active-press pointer-fine:hover:bg-accent/10 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(pointer:coarse)]:opacity-100`}
            >
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}

          {/* Vote count, read-only for participants outside the Vote phase */}
          {!canModerate && (phase === "discuss" || phase === "actions") && (
            <span className="flex items-center gap-1 px-1.5 py-0.5 text-xs text-sub">
              <Heart
                className={`w-3.5 h-3.5 ${
                  card.votes > 0 ? "fill-accent-magenta text-accent-magenta" : ""
                }`}
                aria-hidden="true"
              />
              <span aria-hidden="true">{card.votes}</span>
              <span className="sr-only">{votesLabel}</span>
            </span>
          )}

          {/* Vote button */}
          {(phase === "vote" || (canModerate && (phase === "discuss" || phase === "actions"))) && (
            <button
              ref={voteRef}
              type="button"
              onClick={() => {
                onVote(card.id);
                // The last vote turns every heart off: focus goes to taking it back.
                focusSoon(() => (voteRef.current?.disabled ? unvoteRef.current : null));
              }}
              disabled={!canVote && phase === "vote"}
              aria-label={`${votesLabel}, vote for this card`}
              className={`relative z-10 ${CARD_ICON_TOUCH} gap-1 px-1.5 py-0.5 rounded text-xs transition-all ${
                phase === "vote" && canVote
                  ? "text-sub hover:text-accent-magenta pointer-fine:hover:bg-accent-magenta/10 cursor-pointer"
                  : phase === "vote" && !canVote
                    ? "text-sub cursor-not-allowed opacity-50"
                    : "text-sub cursor-default"
              }`}
            >
              <Heart
                className={`w-3.5 h-3.5 ${
                  card.votes > 0 ? "fill-accent-magenta text-accent-magenta" : ""
                }`}
                aria-hidden="true"
              />
              <span>{card.votes}</span>
            </button>
          )}

          {/* Take a vote back: one of the current voter's, off this card */}
          {canUnvote && onUnvote && (
            <button
              ref={unvoteRef}
              type="button"
              onClick={() => {
                onUnvote(card.id);
                // With none left to take back this button goes: focus goes to the heart.
                focusSoon(() => (unvoteRef.current ? null : voteRef.current));
              }}
              aria-label={unvoteLabel}
              title={unvoteLabel}
              className={`relative z-10 ${CARD_ICON_TOUCH} p-1 rounded text-sub hover:text-accent-magenta pointer-fine:hover:bg-accent-magenta/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
            >
              <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}

          {/* Delete: any card when moderating, a participant's own card otherwise */}
          {canDelete && (
            <button
              type="button"
              data-card-delete=""
              onClick={(e) =>
                deleteCardFrom(e.currentTarget, card.groupedWith === null, () => onDelete(card.id))
              }
              aria-label={canModerate ? "Delete card" : "Delete my card"}
              className={`${CARD_ICON_TOUCH} opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(pointer:coarse)]:opacity-100 p-1 text-sub hover:text-status-red transition-all`}
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Its group's votes with its own: what the board ranks it by */}
      {phase !== "write" && groupVotes > card.votes && (
        <p className="mt-1.5 text-xs text-sub">
          {groupVotes} {groupVotes === 1 ? "vote" : "votes"} with the{" "}
          {grouped.length === 1 ? "card" : `${grouped.length} cards`} grouped here
        </p>
      )}

      {/* An overall retro: the team that raised it, or that takes an action */}
      {showTeam && teams && onTeamChange && (
        <div className="relative z-10 mt-2 flex min-w-0 flex-wrap items-center gap-1.5 border-t border-border pt-2">
          <span aria-hidden="true" className="text-xs text-sub">
            {card.isActionItem ? "Which team takes it?" : "Team"}
          </span>
          <select
            id={teamId}
            value={team}
            onChange={(e) => onTeamChange(card.id, e.target.value || null)}
            aria-label={
              card.isActionItem
                ? `Which team takes “${shortText(card.text)}”?`
                : `Team of “${shortText(card.text)}”`
            }
            className={TEAM_SELECT_CLASS}
          >
            <option value={NO_TEAM}>{card.isActionItem ? "No team yet" : "No team"}</option>
            {teams.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
            {card.isActionItem && <option value={ALL_TEAMS}>{ALL_TEAMS_LABEL}</option>}
          </select>
        </div>
      )}

      {/* Group with selector */}
      {phase === "write" && canModerate && otherCards.length > 0 && (
        <div className="mt-2 pt-2 border-t border-border">
          <Select
            value={card.groupedWith ?? "__none__"}
            onValueChange={(val) => {
              const parentId = val === "__none__" ? null : val;
              onGroup(card.id, parentId);
              focusGroupedCard(card.id, parentId);
            }}
          >
            <SelectTrigger
              aria-label="Group with another card"
              data-group-select=""
              className="min-touch-coarse h-6 text-xs bg-cardH border-border text-sub"
            >
              <SelectValue placeholder="Group with…" />
            </SelectTrigger>
            <SelectContent className="bg-card border-border">
              <SelectItem value="__none__" className="text-xs text-sub">
                No group
              </SelectItem>
              {otherCards.map((c) => (
                <SelectItem key={c.id} value={c.id} className="text-xs text-text">
                  {c.text.length > 40 ? c.text.slice(0, 40) + "…" : c.text}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {/* Assignee, read-only for participants */}
      {phase === "actions" && card.isActionItem && !canModerate && card.assignee && (
        <p className="mt-2 pt-2 border-t border-accent-cyan/20 text-xs text-sub">
          Assigned to {card.assignee}
        </p>
      )}

      {/* Owner, and Send to, in actions phase */}
      {phase === "actions" && card.isActionItem && canModerate && (
        <div className="relative z-10 mt-2 pt-2 border-t border-accent-cyan/20 flex flex-wrap items-start gap-1.5">
          <OwnerField
            value={card.assignee ?? ""}
            label={`Owner of “${shortText(card.text)}”`}
            onCommit={(name) => onAssigneeChange(card.id, name)}
            offerAddToRoster={!isExample}
          />
          {onLinksChange &&
            card.groupedWith === null &&
            (isExample ? (
              <ExampleNotSent className="self-center" />
            ) : (
              <SendToMenu
                routes={RETRO_ACTION_ROUTES}
                item={{
                  title: card.text,
                  owner: card.assignee || undefined,
                  sourceRef: { tool: "retro", id: card.id, doc: RETRO_CURRENT_ID },
                }}
                sentTo={card.sentTo}
                onLinksChange={(update) => onLinksChange(card.id, update)}
                className="relative z-10 h-11 shrink-0 md:h-9"
              />
            ))}
        </div>
      )}

      {/* Where a card another tool sent came from */}
      {card.sourceRef && canModerate && (
        <SourceLink sourceRef={card.sourceRef} className="relative z-10 mt-1.5" />
      )}
    </motion.div>
  );
}
