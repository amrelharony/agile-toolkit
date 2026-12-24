/**
 * useVoiceInput: the board's one dictation, owned by canvas-client. Tap
 * to open the mic, talk, and the final words become one sticky where the
 * board was centred when the mic was tapped. Going read-only, losing the
 * board or leaving the page drops the recognizer without committing. The
 * live state (connecting, listening, the words so far) re-renders only
 * the views that read it with useVoiceInputState, never the owner.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, renderHook, screen } from "@testing-library/react";
import {
  useVoiceInput,
  useVoiceInputState,
  type VoiceInput,
} from "@/app/(tools)/canvas/hooks/use-voice-input";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useCanvasUndoStack } from "@/app/(tools)/canvas/use-undo-stack";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { stickyFixture } from "./object-fixtures";

const BOARD = "wb_voice_test";

/** As the standard has it: `isFinal` is on the result, not on its guesses. */
type Result = { transcript: string }[] & { isFinal: boolean };

/** A stand-in for the browser's SpeechRecognition, keeping every one made. */
class FakeRecognition {
  static made: FakeRecognition[] = [];
  lang = "";
  continuous = false;
  interimResults = false;
  onresult: ((ev: { results: Result[]; resultIndex: number }) => void) | null = null;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((ev: { error?: string; message?: string }) => void) | null = null;
  start = vi.fn();
  stop = vi.fn();
  // Some engines fire onend synchronously from abort(): a drop that
  // left the handlers on would commit a sticky here.
  abort = vi.fn(() => this.onend?.());
  constructor() {
    FakeRecognition.made.push(this);
  }
}

const last = () => FakeRecognition.made[FakeRecognition.made.length - 1];

/** Words heard: [text, final?] pairs, from `resultIndex` on. */
function hear(rec: FakeRecognition, words: [string, boolean][], resultIndex = 0) {
  act(() =>
    rec.onresult?.({
      resultIndex,
      results: words.map(([transcript, isFinal]) => Object.assign([{ transcript }], { isFinal })),
    })
  );
}

const boardObjects = () =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).filter((o) => o.boardId === BOARD);

type Props = { boardId: string | null; readOnly: boolean };

function setup(initialProps: Props = { boardId: BOARD, readOnly: false }) {
  const worldCenter = vi.fn(() => ({ x: 500, y: 400 }));
  const hook = renderHook(
    (p: Props) => {
      const voice = useVoiceInput({ ...p, worldCenter });
      return { voice, state: useVoiceInputState(voice) };
    },
    { initialProps }
  );
  return { ...hook, worldCenter };
}

beforeEach(() => {
  (window as { SpeechRecognition?: unknown }).SpeechRecognition = FakeRecognition;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  delete (window as { SpeechRecognition?: unknown }).SpeechRecognition;
  FakeRecognition.made = [];
  useWorkspaceStore.setState((s) => ({
    whiteboardObjects: (s.whiteboardObjects ?? []).filter((o) => o.boardId !== BOARD),
  }));
  useCanvasStore.getState().setSelection([]);
});

describe("useVoiceInput", () => {
  it("is unsupported without the Speech API, and says so when started", () => {
    delete (window as { SpeechRecognition?: unknown }).SpeechRecognition;
    const { result } = setup();
    expect(result.current.voice.supported).toBe(false);
    act(() => result.current.voice.start());
    expect(FakeRecognition.made).toHaveLength(0);
    expect(result.current.state.error).toBe("Voice input not supported in this browser.");
  });

  it("is connecting once tapped, and listening once the mic opens", () => {
    const { result } = setup();
    expect(result.current.voice.supported).toBe(true);
    act(() => result.current.voice.start());
    const rec = last();
    expect(rec.start).toHaveBeenCalledTimes(1);
    expect(rec.continuous).toBe(true);
    expect(rec.interimResults).toBe(true);
    expect(result.current.state).toMatchObject({
      connecting: true,
      listening: false,
      active: true,
    });

    act(() => rec.onstart?.());
    expect(result.current.state).toMatchObject({
      connecting: false,
      listening: true,
      active: true,
    });
  });

  it("commits the final words as one sticky, at the centre when the mic was tapped, on the board", () => {
    const { result, worldCenter } = setup();
    act(() => result.current.voice.start());
    const rec = last();
    act(() => rec.onstart?.());
    // The camera moves while they talk: the sticky still lands where
    // the board was centred at the tap.
    worldCenter.mockReturnValue({ x: 0, y: 0 });

    hear(rec, [["move the", false]]);
    expect(result.current.state).toMatchObject({ liveText: "", interim: "move the" });
    hear(rec, [["move the standup", true]]);
    hear(
      rec,
      [
        ["move the standup", true],
        [" to ten", false],
      ],
      1
    );
    expect(result.current.state).toMatchObject({
      liveText: "move the standup",
      interim: " to ten",
    });
    expect(boardObjects()).toHaveLength(0);

    // Stop asks the browser to finish; its onend commits.
    act(() => result.current.voice.stop());
    expect(rec.stop).toHaveBeenCalledTimes(1);
    act(() => rec.onend?.());

    const made = boardObjects();
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({
      type: "sticky",
      boardId: BOARD,
      content: "move the standup",
      x: 500 - 220 / 2,
      y: 400 - 180 / 2,
    });
    expect(useCanvasStore.getState().selection).toEqual([made[0].id]);
    expect(result.current.state).toMatchObject({
      connecting: false,
      listening: false,
      active: false,
      liveText: "",
      interim: "",
    });
  });

  it("keeps every final result of a long dictation once", () => {
    const { result } = setup();
    act(() => result.current.voice.start());
    const rec = last();
    act(() => rec.onstart?.());
    hear(rec, [["we need a plan", true]]);
    hear(
      rec,
      [
        ["we need a plan", true],
        [" by Friday", false],
      ],
      1
    );
    hear(
      rec,
      [
        ["we need a plan", true],
        [" by Friday", true],
      ],
      1
    );
    act(() => rec.onend?.());
    expect(boardObjects()).toMatchObject([{ content: "we need a plan by Friday" }]);
  });

  it("keeps two sentences apart when the browser sends the second with no space before it", () => {
    const { result } = setup();
    act(() => result.current.voice.start());
    const rec = last();
    act(() => rec.onstart?.());
    hear(rec, [
      ["نحتاج خطة", true],
      ["قبل الجمعة", true],
    ]);
    expect(result.current.state.liveText).toBe("نحتاج خطة قبل الجمعة");
    act(() => rec.onend?.());
    expect(boardObjects()).toMatchObject([{ content: "نحتاج خطة قبل الجمعة" }]);
  });

  it("doesn't repeat words an Android phone calls final while still hearing them", () => {
    const { result } = setup();
    act(() => result.current.voice.start());
    const rec = last();
    act(() => rec.onstart?.());
    const heard: [string, boolean][] = [["we", true]];
    hear(rec, heard);
    heard.push(["we need", true]);
    hear(rec, heard, 1);
    heard.push(["we need a plan", true]);
    hear(rec, heard, 2);
    act(() => rec.onend?.());
    expect(boardObjects()).toMatchObject([{ content: "we need a plan" }]);
  });

  it("is an undo step of its own: one undo leaves the edit before it", () => {
    const undo = renderHook(() => useCanvasUndoStack(BOARD)).result;
    act(() => {
      undo.current.pushSnapshot();
      useWorkspaceStore
        .getState()
        .upsertWhiteboardObject(stickyFixture({ id: "typed", boardId: BOARD, content: "Mine" }));
    });
    const { result } = setup();
    act(() => result.current.voice.start());
    const rec = last();
    act(() => rec.onstart?.());
    hear(rec, [["said aloud", true]]);
    act(() => rec.onend?.());
    expect(boardObjects()).toHaveLength(2);

    act(() => undo.current.undo());
    expect(boardObjects()).toMatchObject([{ id: "typed", content: "Mine" }]);
  });

  it("makes no sticky when nothing final was heard", () => {
    const { result } = setup();
    act(() => result.current.voice.start());
    const rec = last();
    act(() => rec.onstart?.());
    hear(rec, [["um", false]]);
    act(() => rec.onend?.());
    expect(boardObjects()).toHaveLength(0);
    expect(result.current.state.interim).toBe("");
  });

  it.each([
    ["goes read-only", { boardId: BOARD, readOnly: true }],
    ["loses its board", { boardId: null, readOnly: false }],
  ] as const)("drops the dictation, uncommitted, when the board %s", (_, next) => {
    const { result, rerender } = setup();
    act(() => result.current.voice.start());
    const rec = last();
    act(() => rec.onstart?.());
    hear(rec, [["a share link resolved", true]]);

    rerender(next);
    expect(rec.abort).toHaveBeenCalledTimes(1);
    expect(rec.onend).toBeNull();
    expect(rec.onresult).toBeNull();
    expect(boardObjects()).toHaveLength(0);
    expect(result.current.state).toEqual({
      connecting: false,
      listening: false,
      active: false,
      liveText: "",
      interim: "",
      error: null,
    });

    // And the mic can't be opened again until the board is editable.
    act(() => result.current.voice.start());
    expect(FakeRecognition.made).toHaveLength(1);
  });

  it("drops the dictation, uncommitted, when the page unmounts", () => {
    const { result, unmount } = setup();
    act(() => result.current.voice.start());
    const rec = last();
    act(() => rec.onstart?.());
    hear(rec, [["leaving mid-sentence", true]]);
    unmount();
    expect(rec.abort).toHaveBeenCalledTimes(1);
    expect(boardObjects()).toHaveLength(0);
  });

  it("gives up after 5 s when the mic never opens, until the error is dismissed", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { result } = setup();
    act(() => result.current.voice.start());
    const rec = last();
    act(() => vi.advanceTimersByTime(4_999));
    expect(result.current.state.connecting).toBe(true);
    act(() => vi.advanceTimersByTime(1));
    expect(rec.abort).toHaveBeenCalledTimes(1);
    expect(result.current.state).toMatchObject({
      connecting: false,
      listening: false,
      error: "Microphone failed to open. Try again.",
    });
    act(() => result.current.voice.dismissError());
    expect(result.current.state.error).toBeNull();
  });

  it("says why the mic failed, and a new start clears it", () => {
    const { result } = setup();
    act(() => result.current.voice.start());
    act(() => last().onerror?.({ error: "not-allowed" }));
    expect(result.current.state).toMatchObject({
      connecting: false,
      listening: false,
      error: "Microphone permission denied.",
    });
    act(() => result.current.voice.start());
    expect(result.current.state.error).toBeNull();
    expect(FakeRecognition.made).toHaveLength(2);
  });

  it("re-renders only the views that read the live state, never the owner", () => {
    const renders = { owner: 0, view: 0 };
    let voice: VoiceInput | null = null;
    const worldCenter = () => ({ x: 0, y: 0 });
    function MicView({ voice: v }: { voice: VoiceInput }) {
      renders.view += 1;
      const s = useVoiceInputState(v);
      return (
        <span data-testid="mic">
          {s.listening ? "listening" : "idle"}:{s.liveText}|{s.interim}
        </span>
      );
    }
    function Owner() {
      renders.owner += 1;
      voice = useVoiceInput({ boardId: BOARD, worldCenter });
      return <MicView voice={voice} />;
    }
    render(<Owner />);
    const ownerAfterMount = renders.owner;
    const viewAfterMount = renders.view;

    act(() => voice!.start());
    const rec = last();
    act(() => rec.onstart?.());
    hear(rec, [["one", false]]);
    hear(rec, [["one two", false]]);
    hear(rec, [["one two three", true]]);
    expect(screen.getByTestId("mic")).toHaveTextContent("listening:one two three|");

    expect(renders.owner).toBe(ownerAfterMount);
    expect(renders.view).toBeGreaterThan(viewAfterMount);
  });
});
