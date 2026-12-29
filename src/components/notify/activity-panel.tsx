"use client";

import { useEffect, useMemo, useRef } from "react";
import Link from "@/components/motion/transition-link";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { CheckCheck, Trophy, X, Settings } from "lucide-react";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { ReturningContent, returnFocusTo } from "@/components/ui/dialog";
import { useMediaQuery } from "@/hooks/use-media-query";
import { PHONE_MEDIA_QUERY } from "@/lib/layout/breakpoints";
import { closeAmrSheet } from "@/lib/layout/amr-sheet";
import { useActivityUiStore } from "@/lib/stores/activity-ui-store";
import { useInboxStore } from "@/lib/notify/inbox-store";
import { groupInbox, type InboxGroup, type InboxItem } from "@/lib/notify/inbox";
import { progressLine } from "@/lib/notify/copy";
import { useNotificationPrefsStore } from "@/lib/stores/notification-prefs-store";
import { useVDnaStore } from "@/lib/stores/vdna-store";
import { computeLevel } from "@/lib/gamification/xp-curve";
import { GLOBAL_DAILY_XP_CAP, localDateOf } from "@/lib/gamification/outcomes";
import { findDaily } from "@/lib/gamification/challenges";
import { cn } from "@/lib/utils";
import { ChallengeFlag } from "@/components/gamification/challenge-flag";
import { LevelRosette } from "@/components/gamification/level-rosette";
import { InkArt } from "@/components/ink/ink-art";
import { AmrBeside } from "@/components/shared/amr-still";
import { ACTIVITY_ART, NOTE } from "@/lib/ink/drawings/options/notify";
import { AMR_NOTHING_YET } from "@/lib/mascot/pictures/nothing-yet";
import { visibleInboxItems } from "./activity-dot";

/**
 * Phones: the sheet and overlay stop at Amr's bottom band. The band variable
 * already includes the home-indicator inset; without it (Amr not loaded yet,
 * Save-Data, docked at the top) fall back to the inset alone.
 */
const SHEET_BOTTOM = "var(--amr-band-bottom, env(safe-area-inset-bottom, 0px))";

const GROUP_LABEL: Record<InboxGroup, string> = {
  today: "Today",
  week: "This week",
  earlier: "Earlier",
};

function timeLabel(at: string, now: Date): string {
  const d = new Date(at);
  if (!Number.isFinite(d.getTime())) return "";
  if (localDateOf(d) === localDateOf(now)) {
    return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/**
 * What opens Activity, in the order focus tries them when a surface closes
 * and what opened it has gone (the Activity panel itself, or the trophy case
 * opened from it): the header's XP bar or level chip, whichever this screen
 * shows (a hidden one doesn't take focus), or else the account menu's button,
 * which is all a phone shows and all that is left with the XP bar turned off.
 */
export function whatOpensActivity(): HTMLElement[] {
  return [
    ...Array.from(document.querySelectorAll<HTMLElement>("[data-activity-trigger]")),
    ...Array.from(document.querySelectorAll<HTMLElement>("[data-account-menu-trigger]")),
  ];
}

/**
 * The Activity panel: the inbox of rewards (levels, badges, challenges,
 * kudos), your progress and today's challenges. Opened from the avatar menu
 * and, on larger screens, the XP bar.
 *
 * - Phones: a bottom sheet whose bottom edge and overlay stop at Amr's band
 *   (`--amr-band-bottom`), so he stays visible, and its height leaves his
 *   top band clear too. 80 dvh max, 44 px rows.
 * - Larger screens: a 22 rem popover under the header's right cluster.
 *
 * Everything shown is marked read when the panel closes. Closing hands focus
 * back rather than dropping it to <body>: the sheet to what opened it (for
 * the account menu's Activity item, the menu's button), or to what opens
 * Activity once that has gone (a moment chip); the popover, which has no
 * trigger of its own, to what opens Activity, unless a press outside closed
 * it (focus stays where that press put it).
 */
export function ActivityPanel() {
  const open = useActivityUiStore((s) => s.activityOpen);
  const setOpen = useActivityUiStore((s) => s.setActivityOpen);
  const phone = useMediaQuery(PHONE_MEDIA_QUERY);
  // The popover is closing from a press outside it: focus stays where that
  // press put it (Radix's own rule for a popover).
  const interactedOutside = useRef(false);
  const items = useInboxStore((s) => s.items);
  const gamificationEnabled = useNotificationPrefsStore((s) => s.gamificationEnabled);
  const visible = useMemo(
    () => visibleInboxItems(items, gamificationEnabled),
    [items, gamificationEnabled]
  );

  // What the panel showed, so closing marks exactly that read.
  const shownRef = useRef<string[]>([]);
  useEffect(() => {
    if (open) shownRef.current = visible.map((i) => i.id);
  }, [open, visible]);

  // Opening, from the XP bar or the account menu: Amr's phone sheet closes
  // first, so two full-screen surfaces never stack.
  useEffect(() => {
    if (!open) return;
    closeAmrSheet();
    useInboxStore.getState().prune();
  }, [open]);

  // Mark read on the open-to-closed change itself, however it closes:
  // Escape, a click outside, the close button, a row link or the Trophies
  // footer (the last two set the store directly).
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !open) {
      useInboxStore.getState().markRead(shownRef.current);
      shownRef.current = [];
    }
    wasOpen.current = open;
  }, [open]);

  const onOpenChange = (next: boolean) => setOpen(next);

  const body = <ActivityBody items={visible} showProgress={gamificationEnabled} />;
  const visibleUnreadIds = visible.filter((i) => !i.read).map((i) => i.id);

  if (phone) {
    return (
      <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay
            data-testid="activity-overlay"
            className="fixed inset-x-0 top-0 z-modal bg-black/60 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0"
            style={{ bottom: SHEET_BOTTOM }}
          />
          <ReturningContent
            fallbackFocus={whatOpensActivity}
            data-testid="activity-sheet"
            aria-describedby={undefined}
            className="fixed inset-x-0 z-modal flex max-h-[min(80dvh,calc(100dvh-var(--amr-band-top,0px)-var(--amr-band-bottom,0px)-1rem))] flex-col rounded-t-xl border-t border-border bg-bg shadow-lg outline-none pl-safe pr-safe data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom motion-reduce:animate-none"
            style={{ bottom: SHEET_BOTTOM }}
          >
            <div className="flex items-center gap-2 px-4 pt-3 pb-2 border-b border-border">
              <DialogPrimitive.Title className="text-base font-semibold text-text flex-1">
                Activity
              </DialogPrimitive.Title>
              <MarkAllRead unreadIds={visibleUnreadIds} />
              <SettingsLink />
              <DialogPrimitive.Close
                aria-label="Close Activity"
                className="min-touch-coarse inline-flex h-9 w-9 items-center justify-center rounded-md text-sub hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </DialogPrimitive.Close>
            </div>
            <div className="flex-1 overflow-y-auto overscroll-contain px-4 pb-4">{body}</div>
          </ReturningContent>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    );
  }

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverAnchor asChild>
        <span
          aria-hidden="true"
          className="pointer-events-none fixed right-4 top-[calc(var(--header-h,56px)+var(--amr-band-top,0px))] h-0 w-0"
        />
      </PopoverAnchor>
      <PopoverContent
        align="end"
        sideOffset={4}
        role="dialog"
        aria-label="Activity"
        data-testid="activity-popover"
        // Opened from the avatar menu, whose closing hands focus back to its
        // trigger: that must not count as leaving the panel. A click
        // outside or Escape still closes it.
        onFocusOutside={(e) => e.preventDefault()}
        // The XP bar toggles the panel itself; a pointerdown on it must not
        // close the panel first (the click would only reopen it). Any other
        // press outside closes it and keeps focus where the press put it.
        onInteractOutside={(e) => {
          const target = e.target;
          if (target instanceof Element && target.closest("[data-activity-trigger]")) {
            e.preventDefault();
          } else if (!e.defaultPrevented) {
            interactedOutside.current = true;
          }
        }}
        onOpenAutoFocus={() => {
          interactedOutside.current = false;
        }}
        // Radix's popover only refocuses a PopoverTrigger, which this panel
        // hasn't got, so closing it from inside (Escape, the Trophies button,
        // a row link) dropped focus to <body>. It goes to what opens Activity
        // instead, unless something else took it (the trophy case opening).
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          if (!interactedOutside.current) returnFocusTo(whatOpensActivity());
          interactedOutside.current = false;
        }}
        className="w-[22rem] max-w-[min(22rem,calc(100vw-1rem))] p-0 max-h-[min(36rem,var(--radix-popover-content-available-height))] flex flex-col"
      >
        <div className="flex items-center gap-2 px-4 pt-3 pb-2 border-b border-border">
          <h2 className="text-sm font-semibold text-text flex-1">Activity</h2>
          <MarkAllRead unreadIds={visibleUnreadIds} />
          <SettingsLink />
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 pb-3">{body}</div>
      </PopoverContent>
    </Popover>
  );
}

/** The gear: Settings › Notifications. Closing the panel marks its rows read. */
function SettingsLink() {
  const setOpen = useActivityUiStore((s) => s.setActivityOpen);
  return (
    <Link
      href="/settings/notifications"
      onClick={() => setOpen(false)}
      aria-label="Notification settings"
      title="Notification settings"
      className="min-touch-coarse inline-flex h-8 w-8 items-center justify-center rounded-md text-sub hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <Settings className="h-4 w-4" aria-hidden="true" />
    </Link>
  );
}

/** Marks the rows the panel shows read (hidden gamification rows stay as they are). */
function MarkAllRead({ unreadIds }: { unreadIds: string[] }) {
  return (
    <button
      type="button"
      onClick={() => useInboxStore.getState().markRead(unreadIds)}
      disabled={unreadIds.length === 0}
      className="min-touch-coarse inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs text-sub hover:text-text disabled:opacity-50 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
      Mark all read
    </button>
  );
}

function ActivityBody({ items, showProgress }: { items: InboxItem[]; showProgress: boolean }) {
  const now = new Date();
  const groups = groupInbox(items, now);
  const openTrophies = useActivityUiStore((s) => s.openTrophies);
  return (
    <div className="flex flex-col gap-4 pt-3">
      {showProgress && <ProgressCard now={now} />}
      {showProgress && <TodayChallenges now={now} />}
      <section aria-label="Activity items" className="flex flex-col gap-3">
        {groups.length === 0 ? (
          <AmrBeside picture={AMR_NOTHING_YET}>
            <p className="text-sm text-sub">Nothing yet. Finished work shows up here.</p>
          </AmrBeside>
        ) : (
          groups.map((g) => (
            <div key={g.group}>
              <h3 className="text-xs uppercase tracking-wide text-sub mb-1">
                {GROUP_LABEL[g.group]}
              </h3>
              <ul className="flex flex-col">
                {g.items.map((item) => (
                  <ActivityRow key={item.id} item={item} now={now} />
                ))}
              </ul>
            </div>
          ))
        )}
      </section>
      {showProgress && (
        <button
          type="button"
          onClick={openTrophies}
          className="min-touch-coarse flex h-11 items-center justify-center gap-2 rounded-md border border-border text-sm text-text hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Trophy className="h-4 w-4 text-accent" aria-hidden="true" />
          Trophies &amp; challenges
        </button>
      )}
    </div>
  );
}

function ActivityRow({ item, now }: { item: InboxItem; now: Date }) {
  const setOpen = useActivityUiStore((s) => s.setActivityOpen);
  const sub =
    item.children && item.children.length > 0
      ? item.children.map((c) => c.title).join(" · ")
      : item.body;
  const content = (
    <>
      <InkArt drawing={ACTIVITY_ART[item.kind] ?? NOTE} still className="mt-0.5 h-8 w-8 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span
            className={cn("truncate text-sm", item.read ? "text-text" : "font-medium text-text")}
          >
            {item.title}
          </span>
          {item.xp !== undefined && item.xp > 0 && (
            <span className="shrink-0 font-data text-xs text-accent">+{item.xp} XP</span>
          )}
        </span>
        {sub && <span className="block truncate text-xs text-sub">{sub}</span>}
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        <span className="text-xs text-sub">{timeLabel(item.at, now)}</span>
        {!item.read && (
          <span
            className="ink-dot m-0.5 h-2 w-2 rounded-full bg-accent"
            aria-label="Unread"
            role="img"
          />
        )}
      </span>
    </>
  );
  const rowClass =
    "flex min-h-11 items-start gap-2 rounded-md px-1 py-2 text-left hover:bg-surface";
  return (
    <li
      data-testid="activity-row"
      data-read={item.read ? "true" : "false"}
      // A thread from this row's picture down to the next one's.
      className="relative after:pointer-events-none after:absolute after:-bottom-2 after:left-[19px] after:top-[2.875rem] after:border-l-2 after:border-dotted after:border-sub last:after:hidden print:after:hidden"
    >
      {item.href ? (
        <Link href={item.href} className={rowClass} onClick={() => setOpen(false)}>
          {content}
        </Link>
      ) : (
        <div className={rowClass}>{content}</div>
      )}
    </li>
  );
}

function ProgressCard({ now }: { now: Date }) {
  const xp = useVDnaStore((s) => s.xp);
  const prestige = useVDnaStore((s) => s.prestige);
  const xpDay = useVDnaStore((s) => s.xpDay);
  const info = computeLevel(xp, prestige);
  const today = xpDay && xpDay.date === localDateOf(now) ? xpDay.total : 0;
  const toNext = Math.max(0, info.xpNeededForLevel - info.xpIntoLevel);
  const pct = Math.round(info.progress01 * 100);
  return (
    <section
      aria-label="Your progress"
      className="flex items-center gap-3 rounded-md border border-border bg-surface px-3 py-2"
    >
      <LevelRosette
        level={info.level}
        crowned={prestige > 0}
        className={cn("h-[51px] w-[39px]", prestige > 0 && "mt-1")}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-medium text-text">Level {info.level}</span>
          <span className="text-xs text-sub">{pct}%</span>
        </div>
        <div className="meter meter-sm mt-1" aria-hidden="true">
          <div className="meter-fill" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-1 text-xs text-sub">
          {progressLine(toNext, info.level + 1, today, GLOBAL_DAILY_XP_CAP, info.atMax)}
        </p>
      </div>
    </section>
  );
}

function TodayChallenges({ now }: { now: Date }) {
  const daily = useVDnaStore((s) => s.dailyChallenges);
  const today = localDateOf(now);
  const list = daily.filter((c) => c.seedDate === today && findDaily(c.id)).slice(0, 3);
  if (list.length === 0) return null;
  return (
    <section aria-label="Today's challenges">
      <h3 className="text-xs uppercase tracking-wide text-sub mb-1">Today&apos;s challenges</h3>
      <ul className="flex flex-col gap-1">
        {list.map((c) => {
          const def = findDaily(c.id);
          return (
            <li key={c.id} className="flex min-h-9 items-center gap-2 text-sm">
              <ChallengeFlag
                progress={c.progress}
                goal={c.goal}
                done={c.completed}
                className="h-8 w-5"
              />
              <span className={cn("flex-1 truncate", c.completed ? "text-sub" : "text-text")}>
                {def?.title ?? c.id}
              </span>
              <span className="font-data text-xs text-sub">
                {c.completed ? "Done" : `${Math.min(c.progress, c.goal)}/${c.goal}`}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
