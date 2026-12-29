"use client";

/**
 * Participant view of a host-authoritative Retro visitor room.
 *
 * The join page mounts this after the consent-and-name step, so the channel
 * opens only then. The board here is the host's, from its last snapshot, in
 * memory only: nothing is written to this browser's workspace (not even its
 * own `retro:current`) unless the person asks for a copy: "Save a copy" goes
 * through the snapshot importer into Past retros, "Download Markdown" saves a
 * file. Nothing is logged to history.
 *
 * It renders its own end states (host ended, removed, expired, full,
 * unavailable). Each notice takes focus on its heading and is announced
 * politely. The 3-hour limit is enforced here, per client, by the hook.
 *
 * Participants add cards in Write and vote in Vote. While the host hides
 * cards (the default), each person sees only their own cards in Write and a
 * count of everyone else's per column; all the text arrives when the host
 * moves to Vote. A participant can delete its own card in Write, with Undo,
 * and take its own vote back in Vote. It doesn't edit or group cards. A
 * pasted list adds one card per line.
 *
 * If the host leaves for good, the member every peer elects carries on
 * hosting from the last snapshot (still in memory) and gets the phase, timer,
 * hide-cards, member and End room controls here, and can fix a card's text.
 * If cards were hidden, the old host took them with it: the room stays in
 * Write and everyone is told to add theirs again, with their own cards
 * listed under the notice and an "Add again" button for each. A card added
 * again leaves the list, and focus moves to the next one's button, or to
 * the notice once none is left.
 *
 * Once the host's connection is back the room is theirs again: they get what
 * was done meanwhile, this screen follows them, and says so.
 */

import { useEffect, useMemo, useRef, useState, type JSX } from "react";
import { Check, Download } from "lucide-react";
import { VoteStrip } from "@/components/retro/vote-dots";
import { Button } from "@/components/ui/button";
import { AmrBeside } from "@/components/shared/amr-still";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { VisitorRoomChip } from "@/components/collab/visitor-room-chip";
import { TypedCodeHint } from "@/components/collab/typed-code-hint";
import { RoomClosedWords, type RoomClosedCopy } from "@/components/collab/room-closed-panel";
import { RoomReactions } from "@/components/collab/room-reactions";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { useRoomExtras } from "@/lib/realtime/use-room-extras";
import { SNAPSHOT_IMPORTERS } from "@/lib/share/snapshot-import";
import {
  VISITOR_LIMITS,
  visitorRoomsEnabled,
  type VisitorIdentity,
} from "@/lib/realtime/visitor-rooms";
import { AMR_HIDDEN_UNTIL_REVEAL } from "@/lib/mascot/pictures/hidden-until-reveal";
import { AMR_LEFT_ROOM } from "@/lib/mascot/pictures/left-room";
import { AMR_THAT_IS_A_WRAP } from "@/lib/mascot/pictures/that-is-a-wrap";
import { AMR_WRONG_FIT } from "@/lib/mascot/pictures/wrong-fit";
import { exportToMarkdown } from "@/lib/utils/export";
import { focusPastDisabled } from "@/lib/utils/focus-soon";
import { todayLocalISO } from "@/lib/utils/formatters";
import { toast } from "@/lib/utils/toast";
import { undoable } from "@/lib/utils/undoable";
import { useFlash } from "@/hooks/use-flash";
import { PHASES, phaseDescription, type BoardState } from "../types";
import { retroFileStem, shortText } from "../helpers";
import { toMarkdown } from "../markdown";
import { boardThemes } from "../themes";
import { PhaseIndicator } from "../components/phase-indicator";
import { TimerWidget } from "../components/timer-widget";
import { hiddenTotal } from "./hidden";
import { MEMBER_CARD_CAP } from "./protocol";
import { ParticipantBoard } from "./participant-board";
import { ThumbsVoteCard, shownTotals, thumbsHiddenLine, thumbsVerdict } from "./thumbs-vote-card";
import {
  HideCardsSetting,
  IdlePromptDialog,
  RoomMemberList,
  RoomPhaseSteps,
  RoomTimerReadout,
  useRoomCountdown,
  useRoomTimerAlarm,
} from "./room-controls";
import {
  useRetroRoom,
  type AddCardResult,
  type EndReason,
  type RetroRoomStatus,
} from "./use-retro-room";

export interface VisitorRetroRoomProps {
  code: string;
  identity: VisitorIdentity;
  onLeave: () => void;
}

export function VisitorRetroRoom(props: {
  code: string;
  identity: VisitorIdentity;
  onLeave: () => void;
}): JSX.Element {
  if (!visitorRoomsEnabled()) {
    return (
      <main className="mx-auto min-h-screen-dvh w-full max-w-3xl px-4 py-6">
        <ClosedPanel
          title="Live rooms are off"
          body="This site isn't running live rooms right now."
          onLeave={props.onLeave}
          headingLevel={1}
        />
      </main>
    );
  }
  return <ParticipantRoom {...props} />;
}

/** What a participant reads when the host left while cards were hidden. */
export const HOST_LEFT_CARDS_LOST =
  "The host left. Cards written so far were not shared; add yours again.";
/** The same moment, for the member who now hosts (its own cards came with it). */
export const HOST_LEFT_CARDS_LOST_HOSTING =
  "The host left. Cards the others wrote were not shared, so they need to add them again. Yours are still here.";
/** The host is back, and some of this person's cards never reached their board. */
export const HOST_BACK_CARDS_LOST =
  "The host is back, but these cards of yours didn't reach them; add them again.";

function addCardError(result: AddCardResult): string | null {
  switch (result) {
    case "added":
    case "sent":
      return null;
    case "bad-text":
      return "That card is empty. Write something first.";
    case "member-cap":
      return `You've added ${MEMBER_CARD_CAP} cards, the most one person can add.`;
    case "board-full":
      return "The board is full.";
    case "wrong-phase":
      return "Cards can only be added in the Write phase.";
    case "not-admitted":
      return "You can add cards once the host has given you a seat.";
    default:
      return "The room is closed.";
  }
}

function closedCopy(
  status: RetroRoomStatus,
  reason: EndReason | null,
  wasHost: boolean
): RoomClosedCopy {
  switch (status) {
    case "expired":
      return {
        title: "The room has closed",
        body: "Live rooms close after 3 hours. Save a copy if you want to keep the board.",
        picture: AMR_LEFT_ROOM,
      };
    case "kicked":
      return {
        title: "The host removed you from the room",
        body: "You can't add cards or vote here any more. Save a copy if you want to keep what you saw.",
      };
    case "full":
      return {
        title: `This room is full (${VISITOR_LIMITS.maxMembers} people)`,
        body: "Ask the host to start a new room if you need a seat.",
      };
    case "unavailable":
      return {
        title: "Live rooms aren't available right now",
        body: "We couldn't connect to the room. Try again later.",
      };
    default:
      if (wasHost) {
        return {
          title:
            reason === "idle"
              ? "The room ended after 30 minutes without activity"
              : "You ended the room",
          body: "The board isn't stored anywhere. Save a copy if you want to keep it.",
          picture: reason === "idle" ? AMR_LEFT_ROOM : AMR_THAT_IS_A_WRAP,
        };
      }
      return {
        title: "The host ended the room",
        body: "The board below is the last version you saw. Save a copy if you want to keep it.",
        picture: AMR_THAT_IS_A_WRAP,
      };
  }
}

/** A room with no host this long may be the wrong pick of a typed code. */
const TYPED_CODE_HINT_MS = 20_000;

function ParticipantRoom({ code, identity, onLeave }: VisitorRetroRoomProps) {
  const room = useRetroRoom({ code, identity, role: "participant" });
  // Reactions only: the countdown travels in the snapshot.
  const extras = useRoomExtras(room.extras, { timer: false });
  const announce = useAnnounce();
  const [saved, setSaved] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const countdown = useRoomCountdown(room.timer);

  const { status, isHost, promoted, hostId, hostName, founderHosts, endReason, votesPerPerson } =
    room;
  // What this screen shows: while cards are hidden, only this person's own.
  const shownCards = room.shownCards;
  const board: BoardState | null = useMemo(
    () => (room.board && shownCards ? { ...room.board, cards: shownCards } : room.board),
    [room.board, shownCards]
  );
  const active = status === "connecting" || status === "live";
  const closed = !active;
  // A promoted host's timer widget: the alarm and overtime the Board would give it.
  const hostingTimer = isHost && active;
  const overSince = useRoomTimerAlarm(
    hostingTimer ? room.timer : null,
    hostingTimer ? countdown : null
  );
  const phase = board?.phase ?? null;

  // ── Announcements ────────────────────────────────────────────────
  const lastPhase = useRef<string | null>(null);
  useEffect(() => {
    if (phase === null) return;
    const prev = lastPhase.current;
    lastPhase.current = phase;
    if (prev === null || prev === phase) return;
    const p = PHASES.find((x) => x.key === phase);
    if (p) announce(`${p.label} phase. ${phaseDescription(p.key, votesPerPerson)}.`);
    // Said once per phase change: a new budget mid-phase isn't a new phase.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, announce]);

  const lastStatus = useRef<RetroRoomStatus>(status);
  useEffect(() => {
    const prev = lastStatus.current;
    lastStatus.current = status;
    if (prev === status) return;
    // Closed states announce themselves (ClosedPanel).
    if (status === "live") {
      announce(
        hostName ? `You joined the live retro hosted by ${hostName}.` : "You joined the live retro."
      );
    }
  }, [status, hostName, announce]);

  // The host's thumbs vote: said when it opens and when it closes, since the
  // card can appear above the board while someone is scrolled down to their
  // column. A promoted host runs its own vote, so says nothing here.
  const poll = !isHost && active ? room.poll : null;
  const lastPoll = useRef<{ id: string; open: boolean } | null>(null);
  useEffect(() => {
    const prev = lastPoll.current;
    lastPoll.current = poll ? { id: poll.id, open: poll.open } : null;
    if (!poll) return;
    if (poll.open && prev?.id !== poll.id) {
      announce(`The host asks: keep going or move on? ${poll.topic}`);
    } else if (!poll.open && (prev?.id !== poll.id || prev.open)) {
      // Too few voters: no totals, here as on the card.
      const totals = shownTotals(poll);
      announce(
        totals
          ? `The vote is closed. Keep going ${totals.keep}, move on ${totals.move}. ${thumbsVerdict(totals)}`
          : `The vote is closed. ${thumbsHiddenLine(poll.voters, false)}`
      );
    }
  }, [poll, announce]);

  const lastHost = useRef<string | null>(hostId);
  useEffect(() => {
    const prev = lastHost.current;
    lastHost.current = hostId;
    if (prev === null || hostId === null || prev === hostId) return;
    if (hostId === room.selfId) {
      announce("The host left. You are hosting the room now.");
    } else if (founderHosts) {
      // The person who just hosted reads it in a toast, which is announced too.
      if (prev !== room.selfId)
        announce(`${hostName ?? "The host"} is back and hosts the room again.`);
    } else {
      announce(hostName ? `The host left. ${hostName} is hosting now.` : "The host changed.");
    }
  }, [hostId, hostName, founderHosts, room.selfId, announce]);

  // ── Actions ──────────────────────────────────────────────────────
  // One toast id: a pasted list that fails line after line shows one message.
  const handleAdd = (columnKey: string, text: string) => {
    const error = addCardError(room.addCard(columnKey, text));
    if (error) toast.error(error, { id: "retro-room-add" });
  };

  const handleEdit = (cardId: string, text: string) => {
    if (!room.editCard(cardId, text)) {
      toast.error("Couldn't save the card. Check that it still has some text.");
    }
  };

  // "Delete my card", with Undo: Undo puts the card back if the delete hasn't
  // landed yet, else adds it again as a new card.
  const handleDeleteOwn = (cardId: string) => {
    const card = board?.cards.find((c) => c.id === cardId);
    if (!card || board?.phase !== "write" || !room.ownIds.has(cardId)) return;
    const own = { id: cardId, columnKey: card.columnKey, text: card.text };
    undoable({
      label: `Deleted “${shortText(card.text)}”`,
      apply: () => {
        room.deleteCard(cardId);
      },
      revert: () => {
        const error = addCardError(room.undoDelete(own));
        if (error) toast.error(error, { id: "retro-room-add" });
      },
    });
  };

  const handleVote = (cardId: string) => {
    const before = room.votesLeft;
    if (room.vote(cardId) && before === 1) {
      announce(`You have used all ${room.votesPerPerson} votes.`);
    }
  };

  const handleUnvote = (cardId: string) => {
    const after = room.votesLeft + 1;
    if (room.unvote(cardId)) {
      announce(`Took your vote back. ${after} ${after === 1 ? "vote" : "votes"} left.`);
    }
  };

  // A card added again leaves the list with its button: focus goes to the
  // next card's button (or the one before), or to the notice once none is left.
  const addAgainButtons = useRef(new Map<string, HTMLButtonElement>());
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const refocusTo = useRef<string | null>(null);
  const unsharedCount = room.unsharedCards.length;
  useEffect(() => {
    const target = refocusTo.current;
    if (target === null) return;
    refocusTo.current = null;
    (addAgainButtons.current.get(target) ?? noticeRef.current)?.focus();
  }, [unsharedCount]);

  const handleAddAgain = (id: string) => {
    const list = room.unsharedCards;
    const at = list.findIndex((c) => c.id === id);
    const error = addCardError(room.addAgain(id));
    if (error) {
      toast.error(error, { id: "retro-room-add" });
      return;
    }
    // "" is no card's id: the notice.
    refocusTo.current = (list[at + 1] ?? list[at - 1])?.id ?? "";
  };

  const handleLeave = () => {
    room.leave();
    onLeave();
  };

  const saveCopy = () => {
    if (!board || board.cards.length === 0) return;
    const undo = SNAPSHOT_IMPORTERS.retro.importState({
      format: board.format,
      cards: board.cards,
      votesPerPerson: board.votesPerPerson,
    });
    if (!undo) {
      toast.error("Couldn't save a copy of this board.");
      return;
    }
    setSaved(true);
    toast.success("Saved a copy to Past retros on the Retro page.", {
      action: {
        label: "Undo",
        onClick: () => {
          undo();
          setSaved(false);
        },
      },
    });
  };

  const downloadMarkdown = () => {
    if (!board || board.cards.length === 0) return;
    // The board's summary with its common words, as the Retro page exports it.
    exportToMarkdown(
      toMarkdown(board, new Date(), { themes: boardThemes(board.cards) }),
      `${retroFileStem(board.format)}-${todayLocalISO()}`
    );
  };

  const hosting = isHost && active;
  const canSave = board !== null && board.cards.length > 0;
  const showBoard = board !== null;
  const copy = closed ? closedCopy(status, endReason, isHost) : null;
  const hiddenCount = hiddenTotal(room.hiddenCounts);
  const cardCount =
    (board ? board.cards.filter((c) => c.groupedWith === null).length : 0) + hiddenCount;
  const phaseInfo = PHASES.find((p) => p.key === phase);
  const phaseIndex = PHASES.findIndex((p) => p.key === phase);
  const cardsHiddenNow = room.hiddenCounts !== null;
  const phaseLine = phaseInfo && (
    <p className="text-xs text-sub px-1">
      {phaseDescription(phaseInfo.key, room.votesPerPerson)}
      {cardsHiddenNow &&
        (hosting
          ? ". Everyone's cards stay hidden until you move to Vote, on this screen too."
          : ". Everyone's cards stay hidden until the host moves to Vote. You see only yours.")}
    </p>
  );
  const columnLabel = (key: string) =>
    board?.format.columns.find((c) => c.key === key)?.label ?? key;

  return (
    <main className="mx-auto min-h-screen-dvh w-full max-w-6xl space-y-5 px-4 py-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <h1 className="text-xl font-bold text-text">
            Live retro{board ? ` — ${board.format.name}` : ""}
          </h1>
          <p className="text-sm text-sub">
            {hosting
              ? promoted
                ? "The host left, so you are hosting this room now."
                : "You are hosting this room."
              : hostName
                ? `Hosted by ${hostName}. You are ${identity.name}.`
                : `You are ${identity.name}.`}
          </p>
        </div>
        {active && (
          <VisitorRoomChip
            tool="retro"
            code={code}
            memberCount={room.members.length}
            isHost={isHost}
            onEnd={() => setConfirmEnd(true)}
            onLeave={handleLeave}
          />
        )}
      </header>

      {copy && (
        <ClosedPanel
          title={copy.title}
          body={copy.body}
          picture={copy.picture}
          onLeave={onLeave}
          onSave={canSave ? saveCopy : undefined}
          onDownload={canSave ? downloadMarkdown : undefined}
          saved={saved}
        />
      )}

      {!board && active && (
        <div className="space-y-3">
          <p role="status" className="text-sm text-sub">
            {room.otherVersion
              ? "This room runs on a different version of the Agile Toolkit, so its board can't open here. Ask the host to reload their page, then reload this one."
              : "Connecting to the room…"}
          </p>
          {!room.otherVersion && (
            <TypedCodeHint
              code={code}
              toolName="Retro"
              afterMs={TYPED_CODE_HINT_MS}
              picture={AMR_WRONG_FIT}
            />
          )}
          <Button type="button" variant="outline" onClick={handleLeave}>
            Leave
          </Button>
        </div>
      )}

      {showBoard && board && (
        <>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 grow basis-80 space-y-2">
              {hosting ? (
                <PhaseIndicator
                  current={board.phase}
                  onAdvance={() => {
                    const next = PHASES[phaseIndex + 1];
                    if (next) room.setPhase(next.key);
                  }}
                  onBack={() => {
                    const back = PHASES[phaseIndex - 1];
                    if (back) room.setPhase(back.key);
                  }}
                />
              ) : (
                <RoomPhaseSteps current={board.phase} />
              )}
              <div className="flex items-center gap-3 text-xs text-sub">
                <span>{cardCount} cards</span>
                {board.phase === "vote" && room.admitted && active && (
                  <span className="inline-flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                    <VoteStrip left={room.votesLeft} of={room.votesPerPerson} />
                    <span className="text-accent font-semibold">
                      {room.votesLeft} {room.votesLeft === 1 ? "vote" : "votes"} left
                    </span>
                  </span>
                )}
              </div>
            </div>
            {/* An ended room keeps its board as a snapshot, but no live timer:
                it would count on to a "Time's up" and its alarm for a room
                that's gone. */}
            {hosting && countdown !== null && room.timer ? (
              <TimerWidget
                seconds={countdown}
                running={room.timer.running && countdown > 0}
                overSince={overSince}
                onToggle={room.toggleTimer}
                onReset={() => room.setTimerSeconds(300)}
                onChange={room.setTimerSeconds}
              />
            ) : active ? (
              <RoomTimerReadout timer={room.timer} />
            ) : null}
          </div>

          {/* Small, so the columns stay where they are when the cards show. */}
          {cardsHiddenNow && active ? (
            <AmrBeside picture={AMR_HIDDEN_UNTIL_REVEAL} size="xs">
              {phaseLine}
            </AmrBeside>
          ) : (
            phaseLine
          )}

          {active && room.cardsLost && board.phase === "write" && (
            <section
              aria-label={founderHosts ? "Cards to add again" : "The host left"}
              className="space-y-2 rounded-md border border-warning/60 bg-warning/10 px-3 py-2"
            >
              <p
                ref={noticeRef}
                role="status"
                tabIndex={-1}
                className="text-sm text-text outline-none"
              >
                {hosting
                  ? HOST_LEFT_CARDS_LOST_HOSTING
                  : founderHosts
                    ? HOST_BACK_CARDS_LOST
                    : HOST_LEFT_CARDS_LOST}
              </p>
              {!hosting && room.unsharedCards.length > 0 && (
                <ul aria-label="Your cards from before" className="space-y-1.5">
                  {room.unsharedCards.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="min-w-0 flex-1 basis-40 break-words text-text">
                        {c.text}
                      </span>
                      <span className="min-w-0 text-xs text-sub">{columnLabel(c.columnKey)}</span>
                      <Button
                        ref={(el) => {
                          if (el) addAgainButtons.current.set(c.id, el);
                          else addAgainButtons.current.delete(c.id);
                        }}
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleAddAgain(c.id)}
                        aria-label={`Add “${shortText(c.text)}” again`}
                      >
                        Add again
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {hosting && (
            <HideCardsSetting checked={room.hideWhileWriting} onChange={room.setHideWhileWriting} />
          )}

          {active && !room.admitted && (
            <p className="rounded-md border border-border bg-card px-3 py-2 text-sm text-sub">
              The room is full for now, so you can watch but not add cards or vote.
            </p>
          )}

          {active && room.members.length > 0 && (
            <RoomMemberList
              members={room.members}
              selfId={room.selfId}
              hostId={hostId}
              removedIds={hosting ? room.removedIds : undefined}
              onRemove={
                hosting
                  ? (id, name) => {
                      room.kick(id);
                      toast.success(`Removed ${name}.`);
                    }
                  : undefined
              }
            />
          )}

          {active && !hosting && room.poll && (
            <ThumbsVoteCard
              poll={room.poll}
              myThumb={room.myThumb}
              canVote={room.admitted}
              onThumb={room.thumb}
            />
          )}

          <ParticipantBoard
            board={board}
            votesPerPerson={room.votesPerPerson}
            votesLeft={room.votesLeft}
            canAct={active && room.admitted}
            hiddenCounts={room.hiddenCounts}
            ownIds={room.ownIds}
            myVotes={room.myVotes}
            onAdd={handleAdd}
            onVote={handleVote}
            onDeleteOwn={handleDeleteOwn}
            onUnvote={handleUnvote}
            onEdit={hosting ? handleEdit : undefined}
          />

          {status === "live" && <RoomReactions extras={extras} className="pt-2" />}

          {active && (
            <footer className="flex flex-wrap items-center gap-3 border-t border-border pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={(e) => {
                  saveCopy();
                  focusPastDisabled(e.currentTarget);
                }}
                disabled={!canSave || saved}
              >
                {saved ? "Saved to Past retros" : "Save a copy"}
              </Button>
              <DownloadButton onDownload={canSave ? downloadMarkdown : undefined} />
              <span className="text-xs text-sub">
                Nothing from this room is kept on your device unless you save a copy.
              </span>
            </footer>
          )}
        </>
      )}

      {hosting && (
        <>
          <ConfirmDialog
            open={confirmEnd}
            onOpenChange={setConfirmEnd}
            title="End the live room?"
            description="Everyone in the room is disconnected. Save a copy first if you want to keep the board."
            confirmLabel="End room"
            onConfirm={() => room.end()}
          />
          <IdlePromptDialog
            open={room.idlePrompt}
            onKeepOpen={room.keepOpen}
            onEnd={() => room.end()}
          />
        </>
      )}
    </main>
  );
}

/** "Download Markdown": the board as this person last saw it, as a file. */
function DownloadButton({ onDownload }: { onDownload?: () => void }) {
  // Confirmed in place, not with a toast: the file is the confirmation.
  const { flash, isFlashing } = useFlash();
  const done = isFlashing();
  return (
    <Button
      type="button"
      variant="outline"
      className="gap-1.5"
      onClick={
        onDownload
          ? () => {
              onDownload();
              flash("Downloaded a copy as Markdown.");
            }
          : undefined
      }
      disabled={!onDownload}
    >
      {done ? (
        <Check className="w-4 h-4" aria-hidden="true" />
      ) : (
        <Download className="w-4 h-4" aria-hidden="true" />
      )}
      {done ? "Downloaded" : "Download Markdown"}
    </Button>
  );
}

/** A notice for a room that has closed (or never opened). Focuses its heading and announces it. */
function ClosedPanel({
  title,
  body,
  picture,
  onLeave,
  onSave,
  onDownload,
  saved = false,
  headingLevel = 2,
}: RoomClosedCopy & {
  onLeave: () => void;
  /** Into Past retros, through the snapshot importer. */
  onSave?: () => void;
  /** As a Markdown file. */
  onDownload?: () => void;
  saved?: boolean;
  /** 1 when the panel is the whole page. */
  headingLevel?: 1 | 2;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const announce = useAnnounce();
  const Heading = headingLevel === 1 ? "h1" : "h2";
  // The room just closed under the person: move focus to the explanation and say it.
  useEffect(() => {
    headingRef.current?.focus();
    announce(`${title}.`);
  }, [title, announce]);
  return (
    <section className="space-y-3 rounded-lg border border-border bg-card p-4">
      <RoomClosedWords picture={picture}>
        <Heading
          ref={headingRef}
          tabIndex={-1}
          className="text-base font-semibold text-text outline-none"
        >
          {title}
        </Heading>
        <p className="text-sm text-sub">{body}</p>
      </RoomClosedWords>
      <div className="flex flex-wrap gap-2">
        {onSave && (
          <Button
            type="button"
            variant="toolkit"
            onClick={(e) => {
              onSave();
              focusPastDisabled(e.currentTarget);
            }}
            disabled={saved}
          >
            {saved ? "Saved to Past retros" : "Save a copy"}
          </Button>
        )}
        {onDownload && <DownloadButton onDownload={onDownload} />}
        <Button type="button" variant="outline" onClick={onLeave}>
          Leave
        </Button>
      </div>
    </section>
  );
}
