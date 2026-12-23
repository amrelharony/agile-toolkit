/**
 * A teammate's presence is their latest, and goes when they leave.
 *
 * @supabase/realtime-js up to 2.110 wiped the reference it later removes a
 * presence by, as it told the page of someone's update. Each update (a
 * pointer's move, a selection) then stayed for good under the ones after
 * it, and the page reads the first: everyone's pointer, outline and view
 * stood still from the moment they joined, and people who left stayed.
 * This is the library as installed, on Phoenix's own messages.
 */
import { describe, expect, it } from "vitest";
import { RealtimeClient } from "@supabase/realtime-js";

type Meta = Record<string, unknown> & { phx_ref: string };
type State = Record<string, { metas: Meta[] }>;

function room() {
  const client = new RealtimeClient("ws://localhost/realtime/v1", {
    params: { apikey: "test" },
    transport: class {
      close() {}
      send() {}
    } as never,
  });
  const channel = client.channel("board", { config: { presence: { key: "me" } } });
  const inner = (
    channel as unknown as {
      channelAdapter: {
        getChannel(): {
          joinRef: () => string;
          trigger(event: string, payload: unknown): void;
        };
      };
    }
  ).channelAdapter.getChannel();
  // As joined: changes are held back until then.
  inner.joinRef = () => "1";
  channel.on("presence", { event: "sync" }, () => {});
  return {
    channel,
    state: (state: State) => inner.trigger("presence_state", state),
    diff: (joins: State, leaves: State) => inner.trigger("presence_diff", { joins, leaves }),
  };
}

const mona = (ref: string, selection: string[]): State => ({
  mona: { metas: [{ phx_ref: ref, name: "Mona", selection }] },
});

describe("presence, as the library keeps it", () => {
  it("an update takes the place of the one before it", () => {
    const { channel, state, diff } = room();
    state(mona("r1", []));
    diff(mona("r2", ["note-1"]), mona("r1", []));
    diff(mona("r3", ["note-2"]), mona("r2", ["note-1"]));
    const now = channel.presenceState<{ selection: string[] }>().mona;
    expect(now).toHaveLength(1);
    expect(now[0].selection).toEqual(["note-2"]);
  });

  it("someone who leaves is gone", () => {
    const { channel, state, diff } = room();
    state(mona("r1", []));
    diff(mona("r2", ["note-1"]), mona("r1", []));
    diff({}, mona("r2", ["note-1"]));
    expect(channel.presenceState()).toEqual({});
  });
});
