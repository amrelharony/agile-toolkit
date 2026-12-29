"use client";

/**
 * One retro column: header (picture/label/count), the card list (top-level cards
 * with their grouped children rendered immediately after), and the add-card
 * input. The input is always open in the Write phase; in later phases it sits
 * behind an "Add a card" button so a late idea can still land on the board.
 * Cards are vote-sorted in Discuss/Actions.
 *
 * `canModerate={false}` is the visitor-room participant view: cards can be
 * added in Write and voted on in Vote, nothing else (no late cards, group,
 * action items, assignees or Send to), and only the participant's own cards
 * (`ownIds`) can be deleted.
 *
 * While cards are hidden (a live room's Write phase), `hiddenCount` says how
 * many of the column's cards this screen doesn't show; the header's count
 * includes them. With `onUnvote`, a card the current voter voted on
 * (`myVotes`) offers to take a vote back.
 *
 * Pasting several lines into the add box adds one card per non-empty line
 * (up to `pasteCap`, saying so when lines are left out). Cards are
 * click-to-edit when the board passes `onEdit`.
 *
 * Adding a card is draft-then-save (useItemForm): Enter on an empty box says
 * what's missing instead of doing nothing, and a card is only added once it
 * has text.
 */

import { useEffect, useMemo, useState, useRef, type ClipboardEvent } from "react";
import { AnimatePresence } from "framer-motion";
import { EyeOff, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InkArt } from "@/components/ink/ink-art";
import { columnPaper } from "@/components/retro/column-paper";
import { useItemForm } from "@/components/shared/item-form";
import type { RetroColumn } from "@/lib/constants/retro-formats";
import type { HandoffLink } from "@/lib/handoffs/types";
import type { InkDrawing } from "@/lib/ink/types";
import type { Validation } from "@/lib/utils/form";
import { PASTE_LINE_CAP, leftOutMessage, splitPastedLines } from "@/lib/utils/paste-lines";
import { toast } from "@/lib/utils/toast";
import { DEFAULT_RETRO_VOTES } from "@/lib/retro/board";
import { isGrouped, withDrawnFields } from "@/lib/retro/cards";
import type { BoardPhase, RetroCard } from "../types";
import { sortedByVotes } from "../helpers";
import { RetroCardItem } from "./retro-card-item";

interface CardDraft {
  text: string;
}

const EMPTY_CARD: CardDraft = { text: "" };

/** A new card's text: something written, within the board's limit. */
export function validateCardText(draft: CardDraft, maxLength?: number): Validation<string, "text"> {
  const text = draft.text.trim();
  if (!text) return { ok: false, errors: { text: "Write the card first." } };
  if (maxLength && text.length > maxLength) {
    return { ok: false, errors: { text: `Keep it to ${maxLength} characters.` } };
  }
  return { ok: true, values: text };
}

export function RetroColumnPanel({
  column,
  picture,
  cards,
  allCards,
  phase,
  votesUsed,
  highlightIds,
  highlightWord,
  onAdd,
  onAddMany,
  onEdit,
  onVote,
  onDelete,
  onGroup,
  onToggleAction,
  onAssigneeChange,
  onToggleDiscussing,
  onLinksChange,
  canModerate = true,
  canAdd = true,
  maxCardLength,
  pasteCap = PASTE_LINE_CAP,
  maxVotes = DEFAULT_RETRO_VOTES,
  hiddenCount = 0,
  ownIds,
  myVotes,
  onUnvote,
  unvoteLabel,
  teams,
  onTeamChange,
}: {
  column: RetroColumn;
  /** Its picture, on a board whose columns all have one. */
  picture?: InkDrawing | null;
  cards: RetroCard[];
  allCards: RetroCard[];
  phase: BoardPhase;
  /** Votes the current voter ("Me", or the person picked) has cast. */
  votesUsed: number;
  /** Top-level cards to ring (a common word's cards); their grouped cards ring too. */
  highlightIds?: ReadonlySet<string>;
  /** The common word they're ringed for, said to screen readers on each ringed card. */
  highlightWord?: string;
  onAdd: (columnKey: string, text: string) => void;
  /** Add several cards at once (a multi-line paste). Falls back to `onAdd` per card. */
  onAddMany?: (columnKey: string, texts: string[]) => void;
  /** Change a card's text. Without it cards are read-only (a room participant). */
  onEdit?: (id: string, text: string) => void;
  onVote: (id: string) => void;
  onDelete: (id: string) => void;
  onGroup: (id: string, parentId: string | null) => void;
  onToggleAction: (id: string) => void;
  onAssigneeChange: (id: string, val: string) => void;
  onToggleDiscussing: (id: string) => void;
  onLinksChange?: (
    id: string,
    update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]
  ) => void;
  /** False for a visitor-room participant: add in Write, vote in Vote, nothing else. */
  canModerate?: boolean;
  /** False hides the add-card input (e.g. a participant without a seat yet). */
  canAdd?: boolean;
  /** Longest card text the input accepts. */
  maxCardLength?: number;
  /** Most cards one multi-line paste adds. */
  pasteCap?: number;
  /** Votes each voter has. */
  maxVotes?: number;
  /** Cards in this column the screen doesn't show (hidden while people write). */
  hiddenCount?: number;
  /** Cards the viewer added and may delete as its own (a room participant). */
  ownIds?: ReadonlySet<string>;
  /** Votes the current voter has on each card. */
  myVotes?: Readonly<Record<string, number>>;
  /** Take one of the current voter's votes off a card. */
  onUnvote?: (id: string) => void;
  /** The take-back button's name (default "Take my vote back"). */
  unvoteLabel?: string;
  /** An overall retro's teams: each card gets a team select (the host's board only). */
  teams?: readonly string[] | null;
  /** Set a card's team (null for none). */
  onTeamChange?: (id: string, team: string | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const form = useItemForm<CardDraft, string, "text">({
    initial: EMPTY_CARD,
    validate: (d) => validateCardText(d, maxCardLength),
    onSave: (text) => {
      onAdd(column.key, text);
      // The box stays ready for the next card, even after a click on "+".
      inputRef.current?.focus();
    },
  });
  const toggleRef = useRef<HTMLButtonElement>(null);
  // Outside Write the input opens on demand, for the phase it was opened in:
  // a phase change closes it again.
  const [addingIn, setAddingIn] = useState<BoardPhase | null>(null);
  if (addingIn !== null && addingIn !== phase) setAddingIn(null);
  const isWrite = phase === "write";
  const showInput = canAdd && (isWrite || (canModerate && addingIn === phase));
  const canVote = votesUsed < maxVotes;
  const votesOn = (id: string) =>
    myVotes && Object.prototype.hasOwnProperty.call(myVotes, id) ? myVotes[id] : 0;

  // Opening the input from the button puts the cursor in it.
  const focusOnOpen = useRef(false);
  useEffect(() => {
    if (showInput && focusOnOpen.current) {
      focusOnOpen.current = false;
      inputRef.current?.focus();
    }
  }, [showInput]);

  function openAdd() {
    focusOnOpen.current = true;
    // A box closed by a phase change may have kept an error; start clean.
    form.reset();
    setAddingIn(phase);
  }

  function closeAdd() {
    setAddingIn(null);
    form.reset();
    toggleRef.current?.focus();
  }

  // A card written without groupedWith is a top-level card (lib/retro/cards),
  // as the header and Amr count it: read as null here, so the card item
  // draws it at the top with its own Discuss click, action toggle and Group
  // with place, not indented as a grouped card. A card written without
  // votes shows 0, the count its vote button adds to.
  const columnCards = useMemo(() => withDrawnFields(cards), [cards]);
  const boardCards = useMemo(() => withDrawnFields(allCards), [allCards]);
  const displayCards =
    phase === "discuss" || phase === "actions"
      ? sortedByVotes(columnCards, boardCards)
      : columnCards;
  const ringed = (card: RetroCard) =>
    Boolean(
      highlightIds &&
      (highlightIds.has(card.id) || (card.groupedWith && highlightIds.has(card.groupedWith)))
    );

  // Several lines pasted: one card per line. What's typed in the box stays.
  function handlePaste(e: ClipboardEvent<HTMLInputElement>) {
    const pasted = splitPastedLines(e.clipboardData.getData("text"), pasteCap);
    if (!pasted) return;
    e.preventDefault();
    const texts = maxCardLength
      ? pasted.lines.map((line) => line.slice(0, maxCardLength).trim())
      : pasted.lines;
    if (onAddMany) onAddMany(column.key, texts);
    else for (const text of texts) onAdd(column.key, text);
    if (pasted.dropped > 0) {
      // One toast per column: a second paste updates it in place.
      toast.info(`Added ${texts.length} cards.`, {
        id: `retro-paste:${column.key}`,
        description: `${leftOutMessage(pasted.dropped)} One paste adds up to ${pasteCap}.`,
      });
    }
    inputRef.current?.focus();
  }

  return (
    <div className="flex flex-col min-h-0 print:block print:min-h-fit" data-retro-column="">
      {/* Column header: a strip of the column's own paper, laid over the top of the column */}
      <div
        className="ink-note relative z-[1] -mx-1 flex min-h-12 items-center justify-between gap-2 px-2.5 py-1.5"
        style={columnPaper(column.color)}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          {picture && <InkArt drawing={picture} still rich className="h-11 w-11 shrink-0" />}
          <span className="min-w-0 text-sm font-bold text-text">{column.label}</span>
        </div>
        <Badge variant="outline" className="shrink-0 text-xs bg-card border-border text-sub">
          {cards.length + hiddenCount}
        </Badge>
      </div>

      {/* Cards */}
      <div className="flex-1 bg-card border border-t-0 border-border rounded-b-lg p-2 pt-3 space-y-3 min-h-[120px]">
        <AnimatePresence initial={false}>
          {displayCards
            // A card written without groupedWith is top-level too, so it is
            // drawn, as the header and Amr count it (lib/retro/cards).
            .filter((c) => !isGrouped(c))
            .map((card) => {
              // Include grouped children right after parent
              const children = displayCards.filter((c) => c.groupedWith === card.id);
              return (
                <div key={card.id} className="space-y-2" data-card-group="">
                  <RetroCardItem
                    card={card}
                    allCards={boardCards}
                    column={column}
                    phase={phase}
                    canVote={canVote}
                    highlighted={ringed(card)}
                    highlightWord={highlightWord}
                    onVote={onVote}
                    onDelete={onDelete}
                    onGroup={onGroup}
                    onToggleAction={onToggleAction}
                    onAssigneeChange={onAssigneeChange}
                    onToggleDiscussing={onToggleDiscussing}
                    onLinksChange={onLinksChange}
                    onEdit={onEdit}
                    maxCardLength={maxCardLength}
                    canModerate={canModerate}
                    ownCard={ownIds?.has(card.id) ?? false}
                    myVotes={votesOn(card.id)}
                    onUnvote={onUnvote}
                    unvoteLabel={unvoteLabel}
                    teams={teams}
                    onTeamChange={onTeamChange}
                  />
                  {children.map((child) => (
                    <RetroCardItem
                      key={child.id}
                      card={child}
                      allCards={boardCards}
                      column={column}
                      phase={phase}
                      canVote={canVote}
                      highlighted={ringed(child)}
                      highlightWord={highlightWord}
                      onVote={onVote}
                      onDelete={onDelete}
                      onGroup={onGroup}
                      onToggleAction={onToggleAction}
                      onAssigneeChange={onAssigneeChange}
                      onToggleDiscussing={onToggleDiscussing}
                      onLinksChange={onLinksChange}
                      onEdit={onEdit}
                      maxCardLength={maxCardLength}
                      canModerate={canModerate}
                      ownCard={ownIds?.has(child.id) ?? false}
                      myVotes={votesOn(child.id)}
                      onUnvote={onUnvote}
                      unvoteLabel={unvoteLabel}
                      teams={teams}
                      onTeamChange={onTeamChange}
                    />
                  ))}
                </div>
              );
            })}
        </AnimatePresence>

        {/* The cards this screen doesn't show yet: only how many */}
        {hiddenCount > 0 && (
          <p className="flex items-center gap-1.5 rounded-md border border-dashed border-border px-2 py-1.5 text-xs text-sub">
            <EyeOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            {hiddenCount} {hiddenCount === 1 ? "card" : "cards"} from others, hidden until Vote
          </p>
        )}

        {/* Add a card after Write: a button that opens the input */}
        {!isWrite && canModerate && canAdd && (
          <Button
            ref={toggleRef}
            size="sm"
            variant="ghost"
            onClick={() => (showInput ? closeAdd() : openAdd())}
            aria-expanded={showInput}
            aria-label={`Add a card to ${column.label}`}
            className="min-touch-coarse h-8 w-full justify-start px-2 text-xs text-sub hover:text-accent hover:bg-accent-cyan/10"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Add a card
          </Button>
        )}

        {/* Add card input — always open in Write, on demand after it */}
        {showInput && (
          <form
            ref={form.formRef}
            onSubmit={form.submit}
            noValidate
            className="flex items-start gap-1.5 pt-1"
          >
            <Field
              label={`New card for ${column.label}`}
              hideLabel
              error={form.errors.text}
              className="min-w-0 flex-1 gap-1"
            >
              {(props) => (
                <Input
                  {...props}
                  ref={inputRef}
                  value={form.draft.text}
                  onChange={(e) => form.update({ text: e.target.value })}
                  onPaste={handlePaste}
                  onKeyDown={(e) => {
                    // Handled here rather than by the form's implicit submit,
                    // so a composing IME's Enter never adds a half-typed card.
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      form.submit();
                    } else if (e.key === "Escape" && !isWrite) closeAdd();
                  }}
                  placeholder="Add a card…"
                  maxLength={maxCardLength}
                  className="pointer-fine:md:h-8 pointer-fine:md:text-xs bg-cardH border-border text-text placeholder:text-sub focus:border-accent-cyan/50"
                />
              )}
            </Field>
            <Button
              type="submit"
              size="sm"
              variant="ghost"
              aria-label={`Add card to ${column.label}`}
              className="min-touch-coarse h-8 w-8 shrink-0 p-0 text-sub hover:text-accent hover:bg-accent-cyan/10"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
