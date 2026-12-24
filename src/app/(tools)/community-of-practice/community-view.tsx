"use client";

/**
 * The shown community: its six tabs (Charter · People and rhythm · Topics ·
 * Sessions · Pulse · How it's going) and Delete community. The Pulse tab
 * stays mounted whatever tab shows (forceMount, hidden), so a live pulse
 * round is never taken away by a tab. The tabs with forms stay mounted once
 * shown, so a half-filled one survives a look at another tab.
 */

import { Trash2 } from "lucide-react";
import type { EndLiveRoomRef } from "@/components/collab/vote-room";
import type { LiveVoteRoom } from "@/components/collab/vote-room/vote-round-panel";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useKeptTabs } from "@/hooks/use-kept-tabs";
import { communityHealth } from "@/lib/community/health";
import type { CommunityPulse, CommunitySession, TrainingPlan } from "@/lib/stores/workspace-types";
import { CharterTab } from "./charter-tab";
import type { CommunityHandle, PulseSave } from "./handle";
import { PeopleTab } from "./people-tab";
import { PulsePanel } from "./pulse-panel";
import { SessionsTab } from "./sessions-tab";
import { TopicsTab } from "./topics-tab";

export const COMMUNITY_TABS = [
  { id: "charter", label: "Charter" },
  { id: "people", label: "People and rhythm" },
  { id: "topics", label: "Topics" },
  { id: "sessions", label: "Sessions" },
  { id: "pulse", label: "Pulse" },
  { id: "health", label: "How it's going" },
] as const;

export type CommunityTab = (typeof COMMUNITY_TABS)[number]["id"];

const TRIGGER_CLASS =
  "data-[state=active]:font-semibold data-[state=active]:underline data-[state=active]:underline-offset-4";

export function CommunityView({
  handle,
  tab,
  onTab,
  allSessions,
  sessions,
  plans,
  today,
  focusTopic,
  focusSession,
  savePulse,
  onLiveChange,
  onRoomEndedChange,
  endRoomRef,
  onRemove,
}: {
  handle: CommunityHandle;
  tab: CommunityTab;
  onTab: (tab: CommunityTab) => void;
  /** Every session (a topic may be done in a session of any row). */
  allSessions: readonly CommunitySession[];
  /** This community's sessions, newest first. */
  sessions: readonly CommunitySession[];
  plans: readonly TrainingPlan[];
  today: string;
  focusTopic: string | null;
  focusSession: string | null;
  savePulse: (communityId: string, pulse: CommunityPulse) => PulseSave;
  onLiveChange: (room: LiveVoteRoom | null) => void;
  /** Whether the pulse's open room has ended (its ended panel shows until Close). */
  onRoomEndedChange?: (ended: boolean) => void;
  endRoomRef: EndLiveRoomRef;
  onRemove: () => void;
}) {
  const c = handle.community;
  const health = communityHealth(c, sessions, today);
  const kept = useKeptTabs(tab);
  return (
    <div className="space-y-4">
      <Tabs value={tab} onValueChange={(v) => onTab(v as CommunityTab)}>
        <TabsList
          aria-label={`${c.name}: parts`}
          className="h-auto max-w-full flex-wrap justify-start gap-1 overflow-visible"
        >
          {COMMUNITY_TABS.map((t) => (
            <TabsTrigger key={t.id} value={t.id} className={TRIGGER_CLASS}>
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>
        <div className="mt-4 min-w-0">
          <TabsContent value="charter" {...kept("charter")}>
            <CharterTab handle={handle} />
          </TabsContent>
          <TabsContent value="people" {...kept("people")}>
            <PeopleTab handle={handle} today={today} />
          </TabsContent>
          <TabsContent value="topics" {...kept("topics")}>
            <TopicsTab
              handle={handle}
              sessions={allSessions}
              plans={plans}
              focusTopic={tab === "topics" ? focusTopic : null}
            />
          </TabsContent>
          <TabsContent value="sessions" {...kept("sessions")}>
            <SessionsTab
              handle={handle}
              sessions={sessions}
              today={today}
              focusSession={tab === "sessions" ? focusSession : null}
            />
          </TabsContent>
          {/* Always mounted: a tab must never take a live round away. */}
          <TabsContent value="pulse" forceMount hidden={tab !== "pulse"}>
            <PulsePanel
              handle={handle}
              savePulse={savePulse}
              onLiveChange={onLiveChange}
              onRoomEndedChange={onRoomEndedChange}
              endRoomRef={endRoomRef}
            />
          </TabsContent>
          <TabsContent value="health">
            {health.length === 0 ? (
              <p className="text-sm text-sub">
                Nothing stands out. This looks at how regularly it meets, attendance, its core
                members, topics waiting a long time and the pulse.
              </p>
            ) : (
              <ul
                aria-label="How it's going"
                className="list-disc space-y-1 pl-5 text-sm text-text"
              >
                {health.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )}
          </TabsContent>
        </div>
      </Tabs>
      <div className="border-t border-border pt-3">
        <Button type="button" variant="ghost" className="gap-1.5 text-danger" onClick={onRemove}>
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          Delete community
        </Button>
      </div>
    </div>
  );
}
