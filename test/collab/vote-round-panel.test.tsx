import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { GuestProfileProvider } from "@/lib/auth/guest-profile-provider";
import { VOTE_ROOM_CONSENT_TEXT } from "@/components/collab/visitor-room-consent";
import { ballotAad, type VoteCrypto } from "@/lib/realtime/vote-room/crypto";
import { VOTE_ROOM_EVENTS, type VoteStateMessage } from "@/lib/realtime/vote-room/protocol";
import type { SaveVoteRound } from "@/components/collab/vote-room/save-round";
import { fakeRealtime, type FakeChannel, type FakeMember } from "../realtime/fake-realtime";
import { QUESTIONNAIRE, answerString, fakeVoteCrypto } from "../realtime/vote-room-fixtures";

/**
 * The tool's entry point: count entry when live rounds are off, otherwise
 * consent, then a live room whose link carries the host key, a polite
 * count, Reveal from minN, and Save once with totals only.
 */

const h = vi.hoisted(() => ({ realtime: true }));
const toastMock = vi.hoisted(() =>
  Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() })
);
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
vi.mock("@/lib/realtime/supabase-client", async () => {
  const { fakeRealtime: fake } = await import("../realtime/fake-realtime");
  return { isRealtimeAvailable: () => h.realtime, getSupabaseClient: () => fake.client };
});
vi.mock("@/lib/sonification/emit", () => ({ emit: () => {}, emitRtEvent: () => {} }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastMock }));

import {
  VoteRoundPanel,
  type ScaleVoteRoundPanelProps,
} from "@/components/collab/vote-room/vote-round-panel";

// Names with a space can't turn up by chance in a random round id.
const A: FakeMember = { id: "alice_0000000000", name: "Alex Ng", joinedAt: "2026-10-26T09:01:00Z" };
const B: FakeMember = { id: "bobby_0000000000", name: "Bo Li", joinedAt: "2026-10-26T09:02:00Z" };
const C: FakeMember = { id: "carol_0000000000", name: "Cy Ray", joinedAt: "2026-10-26T09:03:00Z" };
const D: FakeMember = { id: "dave0_0000000000", name: "Dee Fox", joinedAt: "2026-10-26T09:04:00Z" };
const E: FakeMember = { id: "erin0_0000000000", name: "Eve Kim", joinedAt: "2026-10-26T09:05:00Z" };

function renderPanel(
  props: Partial<ScaleVoteRoundPanelProps> = {},
  wrap: (n: ReactNode) => ReactNode = (n) => n
) {
  const onSave = vi.fn<SaveVoteRound>(props.onSave ?? (() => undefined));
  const crypto = props.crypto === undefined ? fakeVoteCrypto() : props.crypto;
  render(
    <LiveAnnouncerProvider>
      {wrap(
        <VoteRoundPanel
          tool="health-check"
          toolName="Health Check"
          questionnaire={QUESTIONNAIRE}
          minN={3}
          {...props}
          onSave={onSave}
          crypto={crypto}
        />
      )}
    </LiveAnnouncerProvider>
  );
  return { onSave, crypto };
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "1");
  h.realtime = true;
  fakeRealtime.reset();
  toastMock.success.mockClear();
  toastMock.error.mockClear();
  window.sessionStorage.clear();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

// The live room loads once a room opens (next/dynamic): warm it so the first wait is short.
beforeAll(() => import("@/components/collab/vote-room/host-vote-room"));

describe("VoteRoundPanel: when live rounds are off", () => {
  it.each([
    [
      "the flag is off",
      () => vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", ""),
      {},
      /Live rounds are off on this site/,
    ],
    ["Supabase isn't set up", () => (h.realtime = false), {}, /need the realtime service/],
    ["the browser has no WebCrypto", () => {}, { crypto: null }, /can't encrypt answers/],
  ])("falls back to count entry when %s", async (_label, arrange, props, reason) => {
    arrange();
    renderPanel(props);
    expect(await screen.findByText(reason)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show totals" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Run a live round" })).toBeNull();
    expect(fakeRealtime.client.channel).not.toHaveBeenCalled();
  });

  it("falls back to count entry for a squad guest", async () => {
    renderPanel({}, (n) => (
      <GuestProfileProvider
        profile={{
          id: "g1",
          displayName: "Gus",
          color: "#00f0ff",
          squadId: "s1",
          squadOwnerId: "o1",
        }}
      >
        {n}
      </GuestProfileProvider>
    ));
    expect(await screen.findByText(/Guests can't host live rounds/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Run a live round" })).toBeNull();
  });

  it("asks for something to ask when there's no questionnaire", () => {
    renderPanel({ questionnaire: null });
    expect(screen.getByText("Add something to ask first, then run a round.")).toBeInTheDocument();
  });

  it("says why questions can't be shared live, before any consent, and offers count entry", async () => {
    renderPanel({
      questionnaire: {
        ...QUESTIONNAIRE,
        questions: [...QUESTIONNAIRE.questions, { id: "blank", text: "   " }],
      },
    });
    expect(
      await screen.findByText(
        "These questions can't be shared live: Question 4 needs text. Count hands or collect paper answers and enter the totals here."
      )
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Run a live round" })).toBeNull();
    expect(screen.getByRole("button", { name: "Show totals" })).toBeInTheDocument();
    expect(fakeRealtime.client.channel).not.toHaveBeenCalled();
  });

  it("accepts the app's usual UUID ids", async () => {
    renderPanel({
      questionnaire: {
        ...QUESTIONNAIRE,
        questions: [{ id: "dim:6f1c2a9e-3b7d-4c55-9a0e-1f2b3c4d5e6f", text: "Fun" }],
      },
    });
    expect(await screen.findByRole("button", { name: "Run a live round" })).toBeInTheDocument();
  });
});

describe("VoteRoundPanel: the two ways to run a round", () => {
  it("offers One screen and Everyone on their own device, with the room's limits", async () => {
    renderPanel();
    const choice = await screen.findByRole("group", { name: "How will you run it?" });
    const one = within(choice).getByRole("group", { name: "One screen" });
    const own = within(choice).getByRole("group", { name: "Everyone on their own device" });
    expect(one).toHaveTextContent(
      "Count hands or collect paper answers, then enter the totals here."
    );
    expect(within(one).getByRole("button", { name: "Enter counts" })).toBeInTheDocument();
    expect(own).toHaveTextContent(/People answer on their own phones, anonymously/);
    expect(own).toHaveTextContent("No account needed, for you or your guests.");
    expect(within(own).getByRole("button", { name: "Run a live round" })).toBeInTheDocument();
    expect(within(one).queryByText(/No account needed/)).toBeNull();
  });

  it("One screen: Enter counts shows the count entry and Hide count entry puts it away", async () => {
    renderPanel();
    const toggle = await screen.findByRole("button", { name: "Enter counts" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("button", { name: "Show totals" })).toBeNull();

    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "Hide count entry" })).toHaveAttribute(
      "aria-expanded",
      "true"
    );
    expect(screen.getByRole("button", { name: "Show totals" })).toBeInTheDocument();
    expect(fakeRealtime.client.channel).not.toHaveBeenCalled();

    fireEvent.change(screen.getAllByRole("spinbutton")[0], { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Hide count entry" }));
    expect(screen.queryByRole("button", { name: "Show totals" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Enter counts" }));
    expect(screen.getAllByRole("spinbutton")[0]).toHaveValue(4);
  });

  it("names neither way when live rounds are off: the count entry shows on its own", async () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "");
    renderPanel();
    expect(await screen.findByRole("button", { name: "Show totals" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "How will you run it?" })).toBeNull();
  });
});

describe("VoteRoundPanel: paperOnly, where nobody's answer may be seen", () => {
  it("counts from paper slips on One screen, never a show of hands", async () => {
    renderPanel({ paperOnly: true });
    const one = await screen.findByRole("group", { name: "One screen" });
    expect(one).toHaveTextContent(
      "Collect paper slips, so nobody's answer is seen, count them, then enter the totals here."
    );
    fireEvent.click(within(one).getByRole("button", { name: "Enter counts" }));
    expect(
      screen.getByText(
        /^Collect paper slips, so nobody's answer is seen, count them, then enter how many people chose each answer\./
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/count hands/i)).toBeNull();
  });

  it("says paper slips when live rounds are off", async () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "");
    renderPanel({ paperOnly: true });
    expect(
      await screen.findByText(
        "Live rounds are off on this site, so collect paper slips, count them and enter the totals here."
      )
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show totals" })).toBeInTheDocument();
    expect(screen.queryByText(/count hands/i)).toBeNull();
  });

  it("says paper slips to a squad guest", async () => {
    renderPanel({ paperOnly: true }, (n) => (
      <GuestProfileProvider
        profile={{
          id: "g1",
          displayName: "Gus",
          color: "#00f0ff",
          squadId: "s1",
          squadOwnerId: "o1",
        }}
      >
        {n}
      </GuestProfileProvider>
    ));
    expect(
      await screen.findByText(
        "Guests can't host live rounds. Collect paper slips, count them and enter the totals here."
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/count hands/i)).toBeNull();
  });

  it("says paper slips for questions that can't be shared live", async () => {
    renderPanel({
      paperOnly: true,
      questionnaire: {
        ...QUESTIONNAIRE,
        questions: [...QUESTIONNAIRE.questions, { id: "blank", text: "   " }],
      },
    });
    expect(
      await screen.findByText(
        "These questions can't be shared live: Question 4 needs text. Collect paper slips, count them and enter the totals here."
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/count hands/i)).toBeNull();
  });
});

describe("VoteRoundPanel: a live round", () => {
  async function startRound(
    props: Partial<ScaleVoteRoundPanelProps> = {},
    present: FakeMember[] = [A, B, C]
  ) {
    const writeText = vi.fn<(text: string) => Promise<void>>(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const view = renderPanel(props);
    fireEvent.click(await screen.findByRole("button", { name: "Run a live round" }));
    const dialog = screen.getByRole("dialog", {
      name: `Start a live ${props.toolName ?? "Health Check"} room`,
    });
    expect(dialog).toHaveAccessibleDescription(VOTE_ROOM_CONSENT_TEXT);
    // Nothing opens before consent.
    expect(fakeRealtime.client.channel).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText(/your name/i), { target: { value: "Hana" } });
    fireEvent.click(within(dialog).getByRole("checkbox"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Start room" }));
    await waitFor(() => expect(fakeRealtime.client.channel).toHaveBeenCalledTimes(1));
    const ch = fakeRealtime.last();
    const code = ch.name.split(":")[2];
    expect(ch.name).toMatch(
      new RegExp(`^visitor:${props.tool ?? "health-check"}:[23456789A-HJKMNP-Z]{12}$`)
    );
    const hostId = JSON.parse(
      window.sessionStorage.getItem(`agile-toolkit:visitor-room:${code}`) ?? "{}"
    ).id as string;
    const host = { id: hostId, name: "Hana", joinedAt: "2026-10-26T09:00:00Z" };
    act(() => {
      ch.connect();
      ch.setPresence([host, ...present]);
    });
    await waitFor(() => expect(ch.sent(VOTE_ROOM_EVENTS.state).length).toBeGreaterThan(0));
    return { ...view, ch, code, writeText };
  }

  async function answer(
    ch: FakeChannel,
    crypto: VoteCrypto,
    m: FakeMember,
    bid: string,
    picks: number[] = [0, 1, 2]
  ) {
    const s = ch.sent(VOTE_ROOM_EVENTS.state).at(-1) as VoteStateMessage;
    const sealed = await crypto.seal(
      s.keys.ecdh,
      ballotAad(s.roundId, m.id, bid),
      answerString(picks)
    );
    await act(async () => {
      ch.deliver(VOTE_ROOM_EVENTS.ballot, { v: 1, by: m.id, roundId: s.roundId, bid, ...sealed });
      for (let i = 0; i < 30; i++) await Promise.resolve();
    });
  }

  it("copies a link that carries the host key after #k=", async () => {
    const { code, writeText, ch } = await startRound();
    fireEvent.click(await screen.findByRole("button", { name: "Copy link" }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    const s = ch.sent(VOTE_ROOM_EVENTS.state).at(-1) as VoteStateMessage;
    const fp = await fakeVoteCrypto().fingerprint(s.keys.sig);
    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}/join/health-check/${code}#k=${fp}`
    );
  });

  it("names both ways to share the keyed link: Copy link and Show QR code", async () => {
    await startRound();
    expect(
      await screen.findByText(
        "Share it with Copy link or Show QR code: both carry the key that shows the questions come from you. Only the totals are kept, and only if you save them."
      )
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show QR code" })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId("live-polite")).toHaveTextContent(
        "Live round started. Share it with your team: Copy link or Show QR code."
      )
    );
  });

  it("keeps Reveal off until minN, announces the count politely, and saves once with totals only", async () => {
    const { ch, crypto, onSave } = await startRound();
    const reveal = await screen.findByRole("button", { name: "Reveal results" });
    expect(reveal).toBeDisabled();
    expect(reveal).toHaveAccessibleDescription("0 of 3 answers. Results show from 3.");
    expect(screen.getByText(/^0 people have answered\./)).toBeInTheDocument();

    await answer(ch, crypto!, A, "bid_00000001");
    await answer(ch, crypto!, B, "bid_00000002");
    expect(screen.getByRole("button", { name: "Reveal results" })).toBeDisabled();
    await answer(ch, crypto!, C, "bid_00000003");
    expect(screen.getByText(/^3 people have answered\./)).toBeInTheDocument();
    await waitFor(
      () => expect(screen.getByTestId("live-polite")).toHaveTextContent("3 people have answered."),
      { timeout: 3000 }
    );

    const enabled = screen.getByRole("button", { name: "Reveal results" });
    expect(enabled).toBeEnabled();
    fireEvent.click(enabled);
    expect(await screen.findByRole("heading", { name: "Results" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    fireEvent.click(screen.getByRole("button", { name: "Round saved" }));
    expect(onSave).toHaveBeenCalledTimes(1);
    const saved = onSave.mock.calls[0][0];
    expect(saved).toMatchObject({ tool: "health-check", ballots: 3, source: "live", minN: 3 });
    expect(saved.questions.map((q) => q.distribution)).toEqual([
      [3, 0, 0],
      [0, 3, 0],
      [0, 0, 3],
    ]);
    const json = JSON.stringify(saved);
    for (const m of [A, B, C]) {
      expect(json).not.toContain(m.id);
      expect(json).not.toContain(m.name);
    }
  });

  it("tells the tool when its room opens, with the minN it took, and when the host closes it", async () => {
    const onLiveChange = vi.fn();
    const { ch } = await startRound({ minN: 5, onLiveChange });
    expect(onLiveChange).toHaveBeenCalledTimes(1);
    expect(onLiveChange).toHaveBeenLastCalledWith({ minN: 5, unsaved: false });
    fireEvent.click(screen.getByRole("button", { name: "End room" }));
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "End the live room?" })).getByRole("button", {
        name: "End room",
      })
    );
    await waitFor(() => expect(ch.removed).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(await screen.findByRole("button", { name: "Run a live round" })).toBeInTheDocument();
    expect(onLiveChange).toHaveBeenCalledTimes(2);
    expect(onLiveChange).toHaveBeenLastCalledWith(null);
  });

  it("says when its room has ended, before Close, and when its ended panel goes", async () => {
    const onLiveChange = vi.fn();
    const onRoomEndedChange = vi.fn();
    const { ch } = await startRound({ onLiveChange, onRoomEndedChange });
    // Open and live: nothing has ended.
    expect(onRoomEndedChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "End room" }));
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "End the live room?" })).getByRole("button", {
        name: "End room",
      })
    );
    await waitFor(() => expect(ch.removed).toBe(true));
    await screen.findByRole("heading", { name: "You ended the live round" });
    // Ended, its panel still showing: the room is still reported, and has ended.
    expect(onRoomEndedChange.mock.calls).toEqual([[true]]);
    expect(onLiveChange).toHaveBeenLastCalledWith({ minN: 3, unsaved: false });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(await screen.findByRole("button", { name: "Run a live round" })).toBeInTheDocument();
    expect(onRoomEndedChange.mock.calls).toEqual([[true], [false]]);
    expect(onLiveChange).toHaveBeenLastCalledWith(null);
  });

  it("asks before New round throws answers away, and before ending the room", async () => {
    const { ch, crypto } = await startRound();
    await answer(ch, crypto!, A, "bid_00000001");
    fireEvent.click(screen.getByRole("button", { name: "Start over with a new round" }));
    const confirmNew = screen.getByRole("dialog", { name: "Start a new round?" });
    expect(confirmNew).toHaveTextContent("The 1 answer so far is discarded.");
    fireEvent.click(within(confirmNew).getByRole("button", { name: "Cancel" }));

    fireEvent.click(screen.getByRole("button", { name: "End room" }));
    const confirmEnd = screen.getByRole("dialog", { name: "End the live room?" });
    expect(ch.removed).toBe(false);
    fireEvent.click(within(confirmEnd).getByRole("button", { name: "End room" }));
    expect(
      await screen.findByRole("heading", { name: "You ended the live round" })
    ).toBeInTheDocument();
    await waitFor(() => expect(ch.removed).toBe(true));
    expect(ch.sent(VOTE_ROOM_EVENTS.end)).toEqual([expect.objectContaining({ reason: "host" })]);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(await screen.findByRole("button", { name: "Run a live round" })).toBeInTheDocument();
  });

  it("hands the tool an end that ends the room for every phone, signed, and resolves after", async () => {
    // A tool about to take the room away (another board shown) ends it first.
    const endRoomRef: { current: (() => Promise<void>) | null } = { current: null };
    const { ch } = await startRound({ endRoomRef });
    expect(endRoomRef.current).toBeTypeOf("function");
    let ended = false;
    // Not awaited inside act: it resolves once the room's closed render has run.
    act(() => {
      void endRoomRef.current!().then(() => {
        ended = true;
      });
    });
    await waitFor(() => expect(ended).toBe(true));
    expect(ch.sent(VOTE_ROOM_EVENTS.end)).toEqual([expect.objectContaining({ reason: "host" })]);
    expect(
      await screen.findByRole("heading", { name: "You ended the live round" })
    ).toBeInTheDocument();
    // A room already over resolves at once, and ends nothing more.
    let again = false;
    act(() => {
      void endRoomRef.current?.().then(() => {
        again = true;
      });
    });
    await waitFor(() => expect(again).toBe(true));
    expect(ch.sent(VOTE_ROOM_EVENTS.end)).toHaveLength(1);
  });

  async function revealThree(ch: FakeChannel, crypto: VoteCrypto) {
    await answer(ch, crypto, A, "bid_00000001");
    await answer(ch, crypto, B, "bid_00000002");
    await answer(ch, crypto, C, "bid_00000003");
    fireEvent.click(screen.getByRole("button", { name: "Reveal results" }));
    return screen.findByRole("heading", { name: "Results" });
  }

  it("moves focus to the results and says so when Reveal replaces its button", async () => {
    const { ch, crypto } = await startRound();
    const heading = await revealThree(ch, crypto!);
    expect(heading).toHaveFocus();
    await waitFor(() =>
      expect(screen.getByTestId("live-polite")).toHaveTextContent(
        "Results revealed: 3 people answered."
      )
    );
  });

  it("asks before Close throws away totals that aren't saved", async () => {
    const { ch, crypto, onSave } = await startRound();
    await revealThree(ch, crypto!);
    fireEvent.click(screen.getByRole("button", { name: "End room" }));
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "End the live room?" })).getByRole("button", {
        name: "End room",
      })
    );
    await screen.findByRole("heading", { name: "You ended the live round" });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    const dialog = screen.getByRole("dialog", { name: "Close without saving?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("heading", { name: "Results" })).toBeInTheDocument();
    // Saved: Close needs no question.
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    expect(onSave).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await screen.findByRole("button", { name: "Run a live round" })).toBeInTheDocument();
  });

  it("offers Undo when the tool returns one, and lets the round be saved again after it", async () => {
    const undo = vi.fn();
    const { ch, crypto, onSave } = await startRound({ onSave: () => undo });
    await revealThree(ch, crypto!);
    toastMock.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    expect(screen.getByRole("button", { name: "Round saved" })).toBeDisabled();
    // Greyed out, it hands the keyboard's place to the button beside it.
    await waitFor(() => expect(screen.getByRole("button", { name: "New round" })).toHaveFocus());
    expect(toastMock).toHaveBeenCalledWith(
      "Saved the round",
      expect.objectContaining({ action: expect.objectContaining({ label: "Undo" }) })
    );
    const { action } = toastMock.mock.calls[0][1] as { action: { onClick: () => void } };
    act(() => action.onClick());
    expect(undo).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    expect(onSave).toHaveBeenCalledTimes(2);
  });

  it("keeps Save round when the tool refuses the round, in the room and after it ends", async () => {
    let accept = false;
    const { ch, crypto, onSave } = await startRound({ onSave: () => (accept ? undefined : false) });
    await revealThree(ch, crypto!);
    toastMock.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(toastMock).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Save round" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Round saved" })).toBeNull();
    // Not saved: New round still asks before it clears the results.
    fireEvent.click(screen.getByRole("button", { name: "New round" }));
    const confirmNew = screen.getByRole("dialog", { name: "Start a new round?" });
    expect(confirmNew).toHaveTextContent("These results aren't saved yet.");
    fireEvent.click(within(confirmNew).getByRole("button", { name: "Cancel" }));

    fireEvent.click(screen.getByRole("button", { name: "End room" }));
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "End the live room?" })).getByRole("button", {
        name: "End room",
      })
    );
    await screen.findByRole("heading", { name: "You ended the live round" });
    expect(screen.getByText(/^Save the totals below if you want to keep them/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    expect(onSave).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "Save round" })).toBeEnabled();
    // Close still asks: nothing was kept.
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    const dialog = screen.getByRole("dialog", { name: "Close without saving?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    // Once the tool takes it, the round is saved.
    accept = true;
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    expect(onSave).toHaveBeenCalledTimes(3);
    expect(screen.getByRole("button", { name: "Round saved" })).toBeDisabled();
    expect(screen.getByText("This round's totals are saved.")).toBeInTheDocument();
  });

  it("offers nothing to save once the room ends when every question was withheld", async () => {
    const allOptional = {
      ...QUESTIONNAIRE,
      questions: QUESTIONNAIRE.questions.map((q) => ({ ...q, optional: true })),
    };
    const { ch, crypto, onSave } = await startRound({ questionnaire: allOptional });
    // Three people, each answering a different question: none reaches 3 answers.
    await answer(ch, crypto!, A, "bid_00000001", [0, -1, -1]);
    await answer(ch, crypto!, B, "bid_00000002", [-1, 1, -1]);
    await answer(ch, crypto!, C, "bid_00000003", [-1, -1, 2]);
    fireEvent.click(screen.getByRole("button", { name: "Reveal results" }));
    await screen.findByRole("heading", { name: "Results" });
    fireEvent.click(screen.getByRole("button", { name: "End room" }));
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "End the live room?" })).getByRole("button", {
        name: "End room",
      })
    );
    await screen.findByRole("heading", { name: "You ended the live round" });
    expect(screen.getByText(/^No question had enough answers to show/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save round" })).toBeNull();
    // Nothing to lose, so Close doesn't ask.
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onSave).not.toHaveBeenCalled();
    expect(await screen.findByRole("button", { name: "Run a live round" })).toBeInTheDocument();
  });

  it("announces a new round only once it has started", async () => {
    const { ch, crypto } = await startRound();
    await answer(ch, crypto!, A, "bid_00000001");
    const rotate = crypto!.rotateRoundKey;
    crypto!.rotateRoundKey = () => Promise.reject(new Error("no key"));
    fireEvent.click(screen.getByRole("button", { name: "Start over with a new round" }));
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "Start a new round?" })).getByRole("button", {
        name: "New round",
      })
    );
    await waitFor(() =>
      expect(toastMock.error).toHaveBeenCalledWith("Couldn't start a new round. Try again.")
    );
    expect(screen.getByTestId("live-polite")).not.toHaveTextContent(/New round started/);
    expect(screen.getByText(/^1 person has answered\./)).toBeInTheDocument();

    crypto!.rotateRoundKey = rotate;
    fireEvent.click(screen.getByRole("button", { name: "Start over with a new round" }));
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "Start a new round?" })).getByRole("button", {
        name: "New round",
      })
    );
    await waitFor(() =>
      expect(screen.getByTestId("live-polite")).toHaveTextContent(
        "New round started. Answers from the last round are gone."
      )
    );
    expect(screen.getByText(/^0 people have answered\./).closest("[tabindex='-1']")).toHaveFocus();
  });

  it("warns the host when an answer comes under a name that already answered", async () => {
    const { ch, crypto } = await startRound();
    await answer(ch, crypto!, A, "bid_00000001");
    expect(screen.queryByText(/already answered/)).toBeNull();
    await answer(ch, crypto!, A, "bid_00000009");
    expect(screen.getByRole("alert")).toHaveTextContent(
      /An answer came under a name that had already answered\. Someone may be answering for other people/
    );
  });

  it("needs 5 answers for Psych Safety even when the tool passes no minN", async () => {
    const { ch, crypto } = await startRound(
      { tool: "psych-safety", toolName: "Psych Safety", minN: undefined },
      [A, B, C, D, E]
    );
    expect(ch.name).toMatch(/^visitor:psych-safety:/);
    await answer(ch, crypto!, A, "bid_00000001");
    await answer(ch, crypto!, B, "bid_00000002");
    await answer(ch, crypto!, C, "bid_00000003");
    const reveal = screen.getByRole("button", { name: "Reveal results" });
    expect(reveal).toBeDisabled();
    expect(reveal).toHaveAccessibleDescription("3 of 5 answers. Results show from 5.");
    await answer(ch, crypto!, D, "bid_00000004");
    await answer(ch, crypto!, E, "bid_00000005");
    expect(screen.getByRole("button", { name: "Reveal results" })).toBeEnabled();
  });

  it("tells the tool when revealed results are unsaved, saved, and still unsaved after the end", async () => {
    const onLiveChange = vi.fn();
    const { ch, crypto } = await startRound({ onLiveChange });
    expect(onLiveChange).toHaveBeenLastCalledWith({ minN: 3, unsaved: false });
    await revealThree(ch, crypto!);
    await waitFor(() => expect(onLiveChange).toHaveBeenLastCalledWith({ minN: 3, unsaved: true }));
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    await waitFor(() => expect(onLiveChange).toHaveBeenLastCalledWith({ minN: 3, unsaved: false }));
    // Told only when it changes: three reports so far.
    expect(onLiveChange).toHaveBeenCalledTimes(3);
  });

  it("keeps reporting unsaved results after the room ends, until the host closes them", async () => {
    const onLiveChange = vi.fn();
    const { ch, crypto } = await startRound({ onLiveChange });
    await revealThree(ch, crypto!);
    fireEvent.click(screen.getByRole("button", { name: "End room" }));
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "End the live room?" })).getByRole("button", {
        name: "End room",
      })
    );
    await screen.findByRole("heading", { name: "You ended the live round" });
    expect(onLiveChange).toHaveBeenLastCalledWith({ minN: 3, unsaved: true });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "Close without saving?" })).getByRole("button", {
        name: "Close without saving",
      })
    );
    expect(await screen.findByRole("button", { name: "Run a live round" })).toBeInTheDocument();
    expect(onLiveChange).toHaveBeenLastCalledWith(null);
    // A new room starts with nothing unsaved.
    onLiveChange.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Run a live round" }));
    const dialog = screen.getByRole("dialog", { name: "Start a live Health Check room" });
    fireEvent.change(within(dialog).getByLabelText(/your name/i), { target: { value: "Hana" } });
    fireEvent.click(within(dialog).getByRole("checkbox"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Start room" }));
    await waitFor(() => expect(onLiveChange).toHaveBeenCalled());
    expect(onLiveChange.mock.calls[0]).toEqual([{ minN: 3, unsaved: false }]);
  });

  it("askOnce: no Start over, and after the reveal no New round but the asked-once line", async () => {
    const { ch, crypto } = await startRound({ askOnce: true });
    await answer(ch, crypto!, A, "bid_00000001");
    expect(screen.getByText(/^1 person has answered\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start over with a new round" })).toBeNull();
    await answer(ch, crypto!, B, "bid_00000002");
    await answer(ch, crypto!, C, "bid_00000003");
    fireEvent.click(screen.getByRole("button", { name: "Reveal results" }));
    await screen.findByRole("heading", { name: "Results" });
    expect(screen.getByRole("button", { name: "Save round" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "New round" })).toBeNull();
    expect(
      screen.getByText("This round can be asked once. End the room when you're done.")
    ).toBeInTheDocument();
    // Saving doesn't bring New round back.
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    expect(screen.getByRole("button", { name: "Round saved" })).toBeDisabled();
    // With no button beside the greyed one, the line that says what is next has the focus.
    await waitFor(() => expect(screen.getByText(/^This round can be asked once\./)).toHaveFocus());
    expect(screen.queryByRole("button", { name: "New round" })).toBeNull();
  });

  it("askOnce: the duplicate warning says not to save the totals", async () => {
    const { ch, crypto } = await startRound({ askOnce: true });
    await answer(ch, crypto!, A, "bid_00000001");
    await answer(ch, crypto!, A, "bid_00000009");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "To be safe, don't save these totals: end the room and set up a new round."
    );
    expect(screen.getByRole("alert")).not.toHaveTextContent(/share a new link/);
  });

  it("without askOnce, offers Start over before the reveal and New round after it, without the line", async () => {
    const { ch, crypto } = await startRound();
    await answer(ch, crypto!, A, "bid_00000001");
    expect(screen.getByRole("button", { name: "Start over with a new round" })).toBeInTheDocument();
    await answer(ch, crypto!, B, "bid_00000002");
    await answer(ch, crypto!, C, "bid_00000003");
    fireEvent.click(screen.getByRole("button", { name: "Reveal results" }));
    await screen.findByRole("heading", { name: "Results" });
    expect(screen.getByRole("button", { name: "New round" })).toBeInTheDocument();
    expect(screen.queryByText(/can be asked once/)).toBeNull();
  });

  it("askOnce: the answered-twice warning says not to save the totals, not to start again", async () => {
    // Alex again from a second tab: a new id under the same name.
    const A2: FakeMember = { ...A, id: "alice_1111111111", joinedAt: "2026-10-26T09:06:00Z" };
    const { ch, crypto } = await startRound({ askOnce: true }, [A, B, C, A2]);
    await answer(ch, crypto!, A, "bid_00000001");
    await answer(ch, crypto!, B, "bid_00000002");
    await answer(ch, crypto!, C, "bid_00000003");
    await answer(ch, crypto!, A2, "bid_00000004");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "If the totals look wrong, don't save these totals: end the room and set up a new round."
    );
    expect(screen.getByRole("alert")).not.toHaveTextContent(/start a new round/);
  });

  it("without askOnce, the duplicate warning still says to share a new link", async () => {
    const { ch, crypto } = await startRound();
    await answer(ch, crypto!, A, "bid_00000001");
    await answer(ch, crypto!, A, "bid_00000009");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "To be safe, end the room and share a new link."
    );
  });
});

describe("VoteRoundPanel: a room that never opens", () => {
  /** Consent and Start room, without the channel ever connecting. */
  async function consent(props: Partial<ScaleVoteRoundPanelProps> = {}) {
    renderPanel(props);
    fireEvent.click(await screen.findByRole("button", { name: "Run a live round" }));
    const dialog = screen.getByRole("dialog", { name: "Start a live Health Check room" });
    fireEvent.change(within(dialog).getByLabelText(/your name/i), { target: { value: "Hana" } });
    fireEvent.click(within(dialog).getByRole("checkbox"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Start room" }));
    await waitFor(() => expect(fakeRealtime.client.channel).toHaveBeenCalledTimes(1));
    return fakeRealtime.last();
  }

  it("offers End room while it connects, and Close after it", async () => {
    const onLiveChange = vi.fn();
    const ch = await consent({ onLiveChange });
    expect(await screen.findByText("Connecting to the room…")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "End room" }));
    await screen.findByRole("heading", { name: "You ended the live round" });
    await waitFor(() => expect(ch.removed).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(await screen.findByRole("button", { name: "Run a live round" })).toBeInTheDocument();
    expect(onLiveChange).toHaveBeenLastCalledWith(null);
  });

  it("under private rooms, says live rounds aren't available when the server turns it away", async () => {
    vi.stubEnv("NEXT_PUBLIC_PRIVATE_ROOMS", "1");
    const onLiveChange = vi.fn();
    const ch = await consent({ onLiveChange });
    const status = ch.subscribe.mock.calls[0][0];
    act(() => status("CHANNEL_ERROR"));
    expect(
      await screen.findByRole("heading", { name: "Live rounds aren't available right now" })
    ).toBeInTheDocument();
    expect(ch.removed).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(await screen.findByRole("button", { name: "Run a live round" })).toBeInTheDocument();
    expect(onLiveChange).toHaveBeenLastCalledWith(null);
  });
});

describe("VoteRoundPanel: alsoOneScreen, another one-screen way", () => {
  const also = {
    description: "Pass one phone around: each person answers in turn.",
    action: (
      <button type="button" className="h-11">
        Pass one device around
      </button>
    ),
  };

  it("joins the One screen card, under count entry's words, its button in the same row", async () => {
    renderPanel({ alsoOneScreen: also });
    const choice = await screen.findByRole("group", { name: "How will you run it?" });
    const one = within(choice).getByRole("group", { name: "One screen" });
    expect(one).toHaveTextContent(
      "Count hands or collect paper answers, then enter the totals here.Pass one phone around: each person answers in turn."
    );
    const enter = within(one).getByRole("button", { name: "Enter counts" });
    const pass = within(one).getByRole("button", { name: "Pass one device around" });
    expect(enter.parentElement).toBe(pass.parentElement);
    expect(enter.parentElement).toHaveClass("flex-wrap");
    const own = within(choice).getByRole("group", { name: "Everyone on their own device" });
    expect(within(own).queryByRole("button", { name: "Pass one device around" })).toBeNull();
  });

  it("sits above the count entry when live rounds are off", async () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "");
    renderPanel({ alsoOneScreen: also });
    const totals = await screen.findByRole("button", { name: "Show totals" });
    const pass = screen.getByRole("button", { name: "Pass one device around" });
    expect(screen.getByText(also.description)).toBeInTheDocument();
    expect(pass.compareDocumentPosition(totals) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole("group", { name: "How will you run it?" })).toBeNull();
  });

  it("sits above the count entry when the questions can't be shared live", async () => {
    renderPanel({
      alsoOneScreen: also,
      questionnaire: {
        ...QUESTIONNAIRE,
        questions: [...QUESTIONNAIRE.questions, { id: "blank", text: "   " }],
      },
    });
    expect(await screen.findByRole("button", { name: "Show totals" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pass one device around" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Run a live round" })).toBeNull();
  });

  it("changes nothing without it: One screen holds count entry alone", async () => {
    renderPanel();
    const one = await screen.findByRole("group", { name: "One screen" });
    expect(within(one).getAllByRole("button")).toHaveLength(1);
  });
});
