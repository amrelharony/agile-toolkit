import { StrictMode, useState, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

/**
 * Fields that save as they are left (BlurInput, BlurTextarea and the tools'
 * own) lost their words when the page went first: Back, a reload, or a press
 * on one of the tool's tabs, which swaps its panel before focus moves. React
 * calls no onBlur for a field it takes away. useSaveTypingOnLeave, mounted
 * once by DocumentBody, tells the field it was left while it is still there.
 */

vi.mock("@/components/layout/app-shell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock("@/components/layout/app-toaster", () => ({ AppToaster: () => null }));
vi.mock("@/components/layout/theme-restore", () => ({ ThemeRestore: () => null }));
vi.mock("@/components/pwa/service-worker", () => ({ ServiceWorker: () => null }));
vi.mock("@/lib/notify/provider", () => ({ NotifyProvider: () => null }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { NoteInput } from "@/app/(tools)/adkar/components/note-input";
import { PersonField, RequiredBlurInput } from "@/app/(tools)/improve/fields";
import { OodaLoopClient } from "@/app/(tools)/ooda-loop/ooda-loop-client";
import { PolarityMapClient } from "@/app/(tools)/polarity-map/polarity-map-client";
import { DocumentBody } from "@/components/layout/document-body";
import { BlurInput, BlurTextarea } from "@/components/shared/blur-fields";
import { EditableName } from "@/components/shared/editable-name";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { forgetLocalDataInMemory } from "@/lib/utils/local-data-resets";
import { usePersisted } from "@/lib/utils/use-persisted";

const field = (name: string | RegExp) => screen.getByRole("textbox", { name });

/** Types without leaving the field. */
function type(box: HTMLElement, value: string) {
  act(() => box.focus());
  fireEvent.input(box, { target: { value } });
}

let visibility: DocumentVisibilityState = "visible";
const leaving = {
  Back: () => act(() => void window.dispatchEvent(new PopStateEvent("popstate"))),
  "a reload": () => act(() => void window.dispatchEvent(new Event("pagehide"))),
  "switching away": () => {
    visibility = "hidden";
    act(() => void document.dispatchEvent(new Event("visibilitychange", { bubbles: true })));
  },
};
const ways = Object.entries(leaving);

beforeEach(() => {
  visibility = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
});

describe.each(ways)("text still being typed, on %s", (_way, leave) => {
  it("is saved by the shared one-line and long fields, once, and stays in the box", () => {
    const line = vi.fn();
    const long = vi.fn();
    function Page() {
      const [a, setA] = useState("");
      const [b, setB] = useState("Old");
      return (
        <>
          <BlurInput value={a} onCommit={(t) => (line(t), setA(t))} aria-label="Line" />
          <BlurTextarea value={b} onCommit={(t) => (long(t), setB(t))} aria-label="Long" />
        </>
      );
    }
    render(
      <DocumentBody>
        <Page />
      </DocumentBody>
    );
    type(field("Line"), "Card payments");
    leave();
    expect(line.mock.calls).toEqual([["Card payments"]]);
    expect(field("Line")).toHaveFocus();
    expect(field("Line")).toHaveValue("Card payments");

    type(field("Long"), "Three of the last five");
    leave();
    expect(long.mock.calls).toEqual([["Three of the last five"]]);
    expect(line).toHaveBeenCalledTimes(1);
  });

  it("is saved by the tools' own fields, whichever way they listen for being left", () => {
    const note = vi.fn();
    const person = vi.fn();
    const name = vi.fn();
    render(
      <DocumentBody>
        <NoteInput label="Note" value="" max={80} onCommit={note} />
        <PersonField label="Owner" value="" onCommit={person} offerAddToRoster={false} />
        <EditableName value="Role" onChange={name} ariaLabel="Role name" />
      </DocumentBody>
    );
    type(field("Note"), " Ask  the team ");
    leave();
    expect(note.mock.calls).toEqual([["Ask the team"]]);
    // A combobox whose box hears the browser's own focusout.
    type(screen.getByLabelText("Owner"), "Mona");
    leave();
    expect(person.mock.calls).toEqual([["Mona"]]);
    fireEvent.click(screen.getByRole("button", { name: "Role" }));
    type(field("Role name"), "Reviewer");
    leave();
    expect(name.mock.calls).toEqual([["Reviewer"]]);
  });

  it("has reached storage before the page is taken away, on a page of usePersisted", () => {
    function Page() {
      const [text, setText] = usePersisted("test:leave", "");
      return <BlurTextarea value={text} onCommit={setText} aria-label="Decision" />;
    }
    localStorage.removeItem("test:leave");
    const view = render(<Page />);
    const shell = render(<DocumentBody>{null}</DocumentBody>);
    // As the router puts the last page back, and a closing page stops.
    const gone = () => view.unmount();
    for (const event of ["popstate", "pagehide", "visibilitychange"])
      window.addEventListener(event, gone, { once: true });
    type(field("Decision"), "We will use SSE");
    leave();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(JSON.parse(localStorage.getItem("test:leave") ?? "null")).toBe("We will use SSE");
    shell.unmount();
  });
});

describe("text still being typed", () => {
  it("is saved once under StrictMode, and not again as the page then closes", () => {
    const onCommit = vi.fn();
    render(
      <StrictMode>
        <DocumentBody>
          {/* A field whose page doesn't take the value. */}
          <BlurInput value="5" onCommit={onCommit} aria-label="Points" />
        </DocumentBody>
      </StrictMode>
    );
    type(field("Points"), "-3");
    leaving["switching away"]();
    leaving["a reload"]();
    expect(onCommit.mock.calls).toEqual([["-3"]]);
  });

  it("isn't handed over again once its field refused it", () => {
    const onCommit = vi.fn();
    const onBlank = vi.fn();
    render(
      <DocumentBody>
        <RequiredBlurInput id="t" value="Fewer rollbacks" onCommit={onCommit} onBlank={onBlank} />
      </DocumentBody>
    );
    type(screen.getByRole("textbox"), " ");
    act(() => screen.getByRole("textbox").blur());
    expect(onBlank).toHaveBeenCalledTimes(1);
    leaving["a reload"]();
    leaving.Back();
    expect(onBlank).toHaveBeenCalledTimes(1);
    expect(onCommit).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox")).toHaveValue("Fewer rollbacks");
  });

  it("isn't saved after Escape put the old words back", () => {
    const onCommit = vi.fn();
    render(
      <DocumentBody>
        <NoteInput label="Note" value="Old" max={80} onCommit={onCommit} />
      </DocumentBody>
    );
    type(field("Note"), "New");
    fireEvent.keyDown(field("Note"), { key: "Escape" });
    leaving.Back();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it.each(["restored", "cleared"] as const)(
    "isn't written over data another tab %s, as this one reloads to take it",
    (why) => {
      const onCommit = vi.fn();
      render(
        <DocumentBody>
          <BlurInput value="Old" onCommit={onCommit} aria-label="Line" />
        </DocumentBody>
      );
      type(field("Line"), "Old words");
      forgetLocalDataInMemory(why);
      leaving["a reload"]();
      expect(onCommit).not.toHaveBeenCalled();
    }
  );

  it("waits while the page only comes back into view", () => {
    const onCommit = vi.fn();
    render(
      <DocumentBody>
        <BlurInput value="" onCommit={onCommit} aria-label="Line" />
      </DocumentBody>
    );
    type(field("Line"), "Half a sen");
    act(() => void document.dispatchEvent(new Event("visibilitychange", { bubbles: true })));
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("is saved when a tab of the tool is pressed, which swaps the panel at once", () => {
    function Page() {
      const [text, setText] = useState("");
      return (
        <Tabs defaultValue="objective">
          <TabsList>
            <TabsTrigger value="objective">Objective</TabsTrigger>
            <TabsTrigger value="goal">Goal</TabsTrigger>
          </TabsList>
          <TabsContent value="objective">
            <BlurTextarea value={text} onCommit={setText} aria-label="Business objective" />
          </TabsContent>
          <TabsContent value="goal">Next step</TabsContent>
        </Tabs>
      );
    }
    render(
      <DocumentBody>
        <Page />
      </DocumentBody>
    );
    type(field("Business objective"), "Keep more customers");
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Goal" }), { button: 0 });
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Objective" }), { button: 0 });
    expect(field("Business objective")).toHaveValue("Keep more customers");
  });
});

describe("in the tools", () => {
  const cycles = () => useWorkspaceStore.getState().oodaCycles ?? [];
  const cycle = { id: "o1", topic: "Payments outage", startedAt: "2026-12-01T09:00:00.000Z" };

  it("OODA Loop keeps a stage typed before Back, and a deleted cycle stays deleted", () => {
    useWorkspaceStore.setState({ oodaCycles: [cycle] });
    render(
      <DocumentBody>
        <OodaLoopClient />
      </DocumentBody>
    );
    type(field(/observe/i), "One in five cards fail since 21:40");
    leaving.Back();
    expect(cycles()).toMatchObject([{ id: "o1", observe: "One in five cards fail since 21:40" }]);

    type(field(/orient/i), "A bad release");
    act(() => useWorkspaceStore.getState().removeOODACycle("o1"));
    leaving.Back();
    leaving["a reload"]();
    expect(cycles()).toEqual([]);
  });

  it("Polarity Map keeps the lines typed before a reload", () => {
    const pole = (side: "left" | "right", label: string) => ({
      id: `p1-${side}`,
      polarityId: "p1",
      side,
      label,
      upsides: [],
      downsides: [],
    });
    useWorkspaceStore.setState({
      polarities: [{ id: "p1", title: "Speed and quality" }],
      polarityPoles: [pole("left", "Speed"), pole("right", "Quality")],
    });
    render(
      <DocumentBody>
        <PolarityMapClient />
      </DocumentBody>
    );
    const box = screen.getAllByRole("textbox").find((el) => el.tagName === "TEXTAREA")!;
    type(box, "Quick feedback\n\nMore tries ");
    leaving["a reload"]();
    expect(JSON.stringify(useWorkspaceStore.getState().polarityPoles)).toContain(
      '["Quick feedback","More tries"]'
    );
  });
});
