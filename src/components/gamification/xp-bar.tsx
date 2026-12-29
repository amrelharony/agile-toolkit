"use client";

import { useEffect, useState } from "react";
import { useVDnaStore } from "@/lib/stores/vdna-store";
import { computeLevel } from "@/lib/gamification/xp-curve";
import { activeAchievements } from "@/lib/gamification/achievements";
import { LevelSeal, PrestigeCrown } from "@/components/gamification/level-rosette";
import { cn } from "@/lib/utils";
import { useActivityUiStore } from "@/lib/stores/activity-ui-store";
import { useNotificationPrefsStore } from "@/lib/stores/notification-prefs-store";
import { ActivityDot, useVisibleUnreadCount } from "@/components/notify/activity-dot";

const ACTIVE_IDS: ReadonlySet<string> = new Set(activeAchievements.map((a) => a.id));

interface XpBarProps {
  /** Overrides what a click does (default: open or close the Activity panel). */
  onOpen?: () => void;
}

/**
 * Header XP pill — opens the Activity panel on click (the panel links on to
 * the trophy case). Carries the unread dot too, so desktop users see new
 * Activity without opening the avatar menu. Hidden when Settings ›
 * Notifications turns the XP bar or gamification off.
 *
 * Lives inline inside the header action cluster (previously was a
 * fixed-bottom floating pill, moved up for a cleaner page surface).
 * Responsive:
 *   - xs (mobile): level chip + tight progress bar only
 *   - sm+:        + xp/needed counter
 *   - md+:        + achievements count
 *
 * Everything it shows comes from store subscriptions: no timers, no
 * polling (the combo readout that polled every 150–500 ms is gone with
 * the combo itself).
 */
export function XpBar({ onOpen }: XpBarProps) {
  const [mounted, setMounted] = useState(false);
  const toggleActivity = useActivityUiStore((s) => s.toggleActivity);
  const unread = useVisibleUnreadCount();
  const shown = useNotificationPrefsStore((s) => s.showXpBar && s.gamificationEnabled);
  const xp = useVDnaStore((s) => s.xp);
  const prestige = useVDnaStore((s) => s.prestige);
  // Retired badges a user still holds don't count toward the total.
  const unlockedCount = useVDnaStore((s) => s.unlocked.filter((id) => ACTIVE_IDS.has(id)).length);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Reserve layout space pre-mount so the header doesn't shift on hydrate.
  if (!mounted) return <div className="h-8 w-28 sm:w-44 md:w-56" aria-hidden="true" />;
  if (!shown) return null;
  const info = computeLevel(xp, prestige);
  const pct = Math.round(info.progress01 * 100);

  return (
    <button
      type="button"
      onClick={onOpen ?? toggleActivity}
      data-activity-trigger=""
      data-no-sound="true"
      aria-label={`Level ${info.level}, ${pct}% to next level. ${unlockedCount} achievements.${unread > 0 ? ` ${unread} new in Activity.` : ""} Open Activity.`}
      title="Open Activity"
      className={cn(
        "relative min-touch-coarse flex items-center gap-2 h-8 rounded-md",
        "border border-border bg-surface",
        "px-2.5 sm:px-3",
        "text-xs font-mono",
        "text-sub hover:text-text hover:border-accent",
        "transition-all duration-fast",
        "shrink-0"
      )}
    >
      <ActivityDot className="-top-0.5 -right-0.5" />
      {prestige > 0 && (
        <span className="flex items-center gap-0.5 text-warning shrink-0">
          <PrestigeCrown />
          <span className="font-data">{prestige}</span>
        </span>
      )}
      <span className="flex items-center gap-1 shrink-0">
        <LevelSeal level={info.level} />
        {info.atMax && <span className="text-xs text-accent">MAX</span>}
      </span>
      {/* Decorative: a button's children are presentational, so a
          progressbar role here was never exposed — the button's
          aria-label already carries the percentage. */}
      <div
        className={cn(
          "meter meter-sm shrink-0",
          // The seal caps the tube, touching its rim. At the top "MAX" stands between
          // them, and the tube is shorter so the bar takes no more of the header.
          info.atMax ? "w-12 sm:w-20 md:w-24" : "-ml-2.5 w-14 sm:w-[5.5rem] md:w-[6.5rem]"
        )}
        aria-hidden="true"
      >
        <div className="meter-fill transition-[width]" style={{ width: `${pct}%` }} />
      </div>
      <span className="font-data text-text/80 whitespace-nowrap hidden sm:inline">
        {info.atMax ? `${xp.toLocaleString()}` : `${info.xpIntoLevel}/${info.xpNeededForLevel}`}
      </span>
      <span className="hidden md:flex items-center gap-1 text-sub shrink-0">
        <span className="text-sub">·</span>
        <span className="font-data text-accent">{unlockedCount}</span>
        <span className="text-xs">ach</span>
      </span>
    </button>
  );
}
