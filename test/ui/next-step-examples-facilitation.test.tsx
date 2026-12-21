import { beforeAll, beforeEach, describe, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { NextStepPage } from "@/components/tool-frame/next-step-page";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { expectCardFollowsExample, type ExampleCase } from "./next-step-examples.harness";

/**
 * Facilitation, voting and planning-game tools whose example never reaches
 * the workspace (held in the page's state or the tool's own store): their
 * "Next step" card says its step is for the person's own data exactly
 * while the example shows (audit V3 T020's root cause, S10). See
 * next-step-examples.harness for how the card is fed.
 */

vi.mock("@/components/layout/tool-page-wrapper", async () => {
  const { NextStepCard } = await import("@/components/tool-frame/next-step");
  return {
    ToolPageWrapper: ({
      toolId,
      nextStep,
      children,
    }: {
      toolId?: string;
      nextStep?: NextStepPage;
      children: ReactNode;
    }) => (
      <div>
        {children}
        {toolId && <NextStepCard toolId={toolId} page={nextStep} />}
      </div>
    ),
  };
});
// Every tool's rule gives one step: the card always shows (see the harness).
vi.mock("@/lib/tools/next-steps", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/tools/next-steps")>();
  const none = {};
  const probe = {
    select: () => none,
    steps: () => [{ id: "probe", label: "Probe step", href: "/" }],
  };
  return { ...real, getNextStepRule: () => probe };
});
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), {
    dismiss: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    loading: vi.fn(),
    message: vi.fn(),
    promise: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
  }),
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => undefined, toolRunId: "test" }),
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/celebrate/cheer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/celebrate/cheer")>()),
  cheer: () => undefined,
}));
// No old blob to move and no cloud to read.
vi.mock("@/lib/data/use-legacy-migration-mode", () => ({ useLegacyMigrationMode: () => "off" }));
vi.mock("@/lib/sync/cloud-blobs", () => ({ readCloudBlobs: async () => null }));
vi.mock("@/lib/sonification/use-sonification", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/sonification/use-sonification")>()),
  useToolSonification: () => () => undefined,
}));
vi.mock("@/lib/sonification/emit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/sonification/emit")>()),
  emit: () => undefined,
  emitRtEvent: () => undefined,
}));
// Offline: no live rooms.
vi.mock("@/lib/realtime/supabase-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/realtime/supabase-client")>()),
  isRealtimeAvailable: () => false,
  getSupabaseClient: () => null,
}));
const router = vi.hoisted(() => ({
  push: () => undefined,
  replace: () => undefined,
  prefetch: () => undefined,
  back: () => undefined,
  refresh: () => undefined,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { QuickVoteClient } from "@/app/(tools)/quick-vote/quick-vote-client";
import { HundredDollarTestClient } from "@/app/(tools)/hundred-dollar-test/hundred-dollar-test-client";
import { BuyAFeatureClient } from "@/app/(tools)/buy-a-feature/buy-a-feature-client";
import { PlanningPokerClient } from "@/app/(tools)/planning-poker/planning-poker-client";
import { AudienceWallClient } from "@/app/(tools)/audience-wall/audience-wall-client";
import { CardDecksClient } from "@/app/(tools)/card-decks/card-decks-client";
import { CeremonyTimerClient } from "@/app/(tools)/ceremony-timer/ceremony-timer-client";
import { FacilitatorTimersClient } from "@/app/(tools)/facilitator-timers/facilitator-timers-client";
import { PickerClient } from "@/app/(tools)/picker/picker-client";
import { IceBreakerClient } from "@/app/(tools)/icebreaker/icebreaker-client";
import { SquadSessionClient } from "@/app/(tools)/squad-session/squad-session-client";
import { PiPlanningClient } from "@/app/(tools)/pi-planning/pi-planning-client";
import { PremortemClient } from "@/app/(tools)/premortem/premortem-client";
import { RelativeSizingClient } from "@/app/(tools)/relative-sizing/relative-sizing-client";
import { TeamMixerClient } from "@/app/(tools)/team-mixer/team-mixer-client";
import { BOOK_EPISODES } from "@/lib/comics/book-episodes";

const EMPTY_WORKSPACE = useWorkspaceStore.getState();

beforeAll(() => {
  // Recharts' ResponsiveContainer needs it; jsdom doesn't ship one.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
});

beforeEach(() => {
  window.localStorage.clear();
  useWorkspaceStore.setState(EMPTY_WORKSPACE, true);
});

const CASES: ExampleCase[] = [
  // In the page's state.
  { tool: "Quick Vote", page: () => <QuickVoteClient /> },
  { tool: "$100 Test", page: () => <HundredDollarTestClient /> },
  { tool: "Buy-a-Feature", page: () => <BuyAFeatureClient /> },
  { tool: "Planning Poker", page: () => <PlanningPokerClient /> },
  // In the tool's own store.
  { tool: "Audience Wall", page: () => <AudienceWallClient /> },
  { tool: "Card Decks", page: () => <CardDecksClient /> },
  { tool: "Ceremony Timer", page: () => <CeremonyTimerClient /> },
  { tool: "Facilitator Timers", page: () => <FacilitatorTimersClient /> },
  { tool: "Picker", page: () => <PickerClient /> },
  { tool: "Icebreaker", page: () => <IceBreakerClient /> },
  {
    tool: "Squad Session",
    page: () => <SquadSessionClient episodes={BOOK_EPISODES} ep={null} />,
    load: /^Load an example session/,
  },
  { tool: "PI Planning", page: () => <PiPlanningClient /> },
  { tool: "Premortem", page: () => <PremortemClient /> },
  { tool: "Relative Sizing", page: () => <RelativeSizingClient /> },
  { tool: "Team Mixer", page: () => <TeamMixerClient /> },
];

describe("the next step beside a facilitation tool's example", () => {
  it.each(CASES)("$tool: for your own data while the example shows", async (c) => {
    await expectCardFollowsExample(c);
  });
});
