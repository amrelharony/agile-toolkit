"use client";

/**
 * One open space event: its title, theme, date and status (Close the
 * event, or Reopen), then five tabs: Marketplace, Agenda, On the day,
 * Proceedings and Set up. The Agenda and Proceedings tabs load on first
 * use. Once the live board has been asked for, the Marketplace tab stays
 * mounted (hidden while another tab shows), so switching tabs never ends
 * the board.
 */

import { useRef, useState, type RefObject } from "react";
import dynamic from "next/dynamic";
import { CheckCircle2, LayoutGrid, RotateCcw } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { notePaper } from "@/components/boards/board-art";
import { CalendarLeaf } from "@/components/ink/calendar-leaf";
import { InkArt } from "@/components/ink/ink-art";
import { part } from "@/components/shared/page-part";
import { AlertDialog } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cheer } from "@/lib/celebrate/cheer";
import { OPEN_SPACE_ACTIONS } from "@/lib/history/event-actions";
import { PART_ART } from "@/lib/ink/drawings/options/open-space";
import {
  dayLabel,
  quoted,
  quotedList,
  sessionsText,
  unplacedSessions,
  withStatus,
} from "@/lib/open-space/model";
import { setupOf, withSetup } from "@/lib/open-space/setup";
import { focusSoon } from "@/lib/utils/focus-soon";
import type { OpenSpaceHandle } from "./event-handle";
import type { LiveBoardState } from "./live-board";
import { Marketplace } from "./marketplace";
import { OnTheDay } from "./on-the-day";
import { SetupForm } from "./setup-form";

const loading = (what: string) =>
  function Loading() {
    return (
      <p role="status" className="text-sm text-sub">
        Loading the {what}…
      </p>
    );
  };

const AgendaPanel = dynamic(
  part(() => import("./agenda").then((m) => m.AgendaPanel)),
  {
    ssr: false,
    loading: loading("agenda"),
  }
);
const ProceedingsPanel = dynamic(
  part(() => import("./proceedings").then((m) => m.ProceedingsPanel)),
  {
    ssr: false,
    loading: loading("proceedings"),
  }
);

const TABS = [
  { value: "marketplace", label: "Marketplace" },
  { value: "agenda", label: "Agenda" },
  { value: "day", label: "On the day" },
  { value: "proceedings", label: "Proceedings" },
  { value: "setup", label: "Set up" },
] as const;
type Tab = (typeof TABS)[number]["value"];

/** The selected tab keeps a border and weight, so it shows in high contrast too. */
const TAB_CLASS =
  "min-w-0 gap-1 border border-transparent px-2 text-sub pointer-coarse:min-h-11 sm:px-3 data-[state=active]:border-accent data-[state=active]:bg-surface data-[state=active]:font-semibold data-[state=active]:text-text";

const nowIso = () => new Date().toISOString();

/** The set up form of an event that has started: saves over what is stored only what was changed in it. */
function SetupTab({ handle, onSaved }: { handle: OpenSpaceHandle; onSaved: () => void }) {
  const [opened] = useState(handle.event);
  const [refused, setRefused] = useState<string | null>(null);
  return (
    <>
      <SetupForm
        initial={() => setupOf(opened)}
        submitLabel="Save changes"
        editing
        stored={handle.read}
        onSave={(v) => {
          const w = handle.write((ev) => withSetup(ev, opened, v));
          setRefused(w.ok ? null : w.message);
          if (!w.ok) return;
          handle.log(OPEN_SPACE_ACTIONS.EVENT_UPDATED, { eventId: opened.id });
          onSaved();
        }}
      />
      {refused && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {refused}
        </p>
      )}
    </>
  );
}

export function EventView({
  handle,
  headingRef,
  onBoardChange,
}: {
  handle: OpenSpaceHandle;
  /** Focus lands here when the event is opened. */
  headingRef: RefObject<HTMLSpanElement>;
  onBoardChange: (state: LiveBoardState | null) => void;
}) {
  const { event: e, example } = handle;
  const announce = useAnnounce();
  const [tab, setTab] = useState<Tab>("marketplace");
  const [boardOpen, setBoardOpen] = useState(false);
  /** Bumped on each save, so the form starts again from the event as saved (new lanes keep their ids). */
  const [setupKey, setSetupKey] = useState(0);
  const setupRef = useRef<HTMLDivElement>(null);
  const closed = e.status === "closed";
  const unplaced = unplacedSessions(e);
  const waiting = unplaced.length;
  /** Close the event asks first while sessions are still waiting for a place. */
  const [asking, setAsking] = useState(false);
  /** Where the ask gives focus back: Close the event, or the title once it's gone. */
  const closeRef = useRef<HTMLButtonElement>(null);

  const close = () => {
    const w = handle.write((ev) => withStatus(ev, "closed", nowIso()));
    if (!w.ok) return;
    if (!example) {
      handle.log(OPEN_SPACE_ACTIONS.EVENT_CLOSED, { eventId: e.id, sessions: e.sessions.length });
      cheer("open-space", "milestone");
    }
    announce(`Closed ${quoted(e.title)}.`);
  };

  const reopen = () => {
    const w = handle.write((ev) => withStatus(ev, "open", nowIso()));
    if (!w.ok) return;
    handle.log(OPEN_SPACE_ACTIONS.EVENT_UPDATED, { eventId: e.id });
    announce(`Opened ${quoted(e.title)} again.`);
  };

  const meta = [
    e.date ? dayLabel(e.date) : "",
    closed ? `Closed${e.closedAt ? ` ${dayLabel(e.closedAt)}` : ""}` : "Open",
    sessionsText(e.sessions.length),
    waiting > 0 ? `${waiting} not placed` : "",
  ].filter(Boolean);

  return (
    <section aria-labelledby={`${e.id}-heading`} className="min-w-0 space-y-3">
      <div className="space-y-2">
        <div className="flex min-w-0 items-start gap-3">
          {e.date && <CalendarLeaf date={e.date} tone={closed ? "sub" : undefined} />}
          <div className="min-w-0 flex-1 space-y-2">
            <h2
              id={`${e.id}-heading`}
              className="flex items-start gap-2 text-lg font-semibold text-text"
            >
              {!e.date && (
                <LayoutGrid className="mt-1 h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
              )}
              <span
                ref={headingRef}
                tabIndex={-1}
                className="min-w-0 break-words rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {e.title}
              </span>
            </h2>
            {e.theme && (
              <p
                className="ink-note taped !mt-3 w-fit max-w-full break-words px-4 py-2 text-base italic text-text"
                style={notePaper(undefined)}
              >
                “{e.theme}”
              </p>
            )}
            <p className="text-xs text-sub">{meta.join(" · ")}</p>
          </div>
          {closed && (
            // A phone keeps the width for the title: the line below says it there.
            <span className="ink-stamp hidden sm:inline-block" aria-hidden="true">
              Closed
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2 pt-1">
          {closed ? (
            <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={reopen}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Reopen
            </Button>
          ) : (
            <Button
              ref={closeRef}
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => (waiting > 0 ? setAsking(true) : close())}
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              Close the event
            </Button>
          )}
          <AlertDialog
            open={asking}
            onOpenChange={setAsking}
            title="Close the event?"
            description={`${sessionsText(waiting)} ${waiting === 1 ? "isn't" : "aren't"} on the agenda yet: ${quotedList(
              unplaced.map((s) => s.text)
            )}. Closing leaves ${waiting === 1 ? "it" : "them"} unplaced; Reopen to place ${waiting === 1 ? "it" : "them"} later.`}
            confirmLabel="Close the event"
            onConfirm={close}
            returnFocus={() => closeRef.current ?? headingRef.current}
          />
        </div>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
        <TabsList
          aria-label="Parts of the open space"
          className="h-auto w-full flex-wrap justify-start gap-1 border border-border bg-surface-deep p-1"
        >
          {TABS.map((t) => (
            <TabsTrigger key={t.value} value={t.value} className={TAB_CLASS}>
              <InkArt drawing={PART_ART[t.value]} still className="hidden h-6 w-6 sm:block" />
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>
        <div className="mt-4">
          {/* Kept mounted once the board was asked for: unmounting it would end the board. */}
          <TabsContent
            value="marketplace"
            forceMount={boardOpen || undefined}
            hidden={boardOpen ? tab !== "marketplace" : undefined}
          >
            <Marketplace
              handle={handle}
              boardOpen={boardOpen}
              onOpenBoard={() => setBoardOpen(true)}
              onBoardChange={onBoardChange}
            />
          </TabsContent>
          <TabsContent value="agenda">
            <AgendaPanel handle={handle} />
          </TabsContent>
          <TabsContent value="day">
            <OnTheDay event={e} />
          </TabsContent>
          <TabsContent value="proceedings">
            <ProceedingsPanel handle={handle} />
          </TabsContent>
          <TabsContent value="setup">
            <div ref={setupRef}>
              <SetupTab
                key={setupKey}
                handle={handle}
                onSaved={() => {
                  setSetupKey((n) => n + 1);
                  announce("Saved the changes.");
                  // The form starts again, and the pressed button went with the old one.
                  focusSoon(() =>
                    setupRef.current?.querySelector<HTMLElement>("button[type=submit]")
                  );
                }}
              />
            </div>
          </TabsContent>
        </div>
      </Tabs>
    </section>
  );
}
