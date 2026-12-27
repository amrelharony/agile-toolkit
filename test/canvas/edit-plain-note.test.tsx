/**
 * Opening a note or a text box whose words are plain text (an imported key
 * result, a note from an older board) in the rich editor: every line and
 * every character is still there after an edit.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import { TiptapInlineEditor } from "@/app/(tools)/canvas/components/tiptap-inline-editor";

afterEach(cleanup);

async function open(initialText: string) {
  const onCommit = vi.fn();
  render(<TiptapInlineEditor initialText={initialText} onCommit={onCommit} />);
  const field = await waitFor(() => {
    const el = document.querySelector<HTMLElement & { editor?: Editor }>('[role="textbox"]');
    expect(el?.editor).toBeTruthy();
    return el!;
  });
  return { field, editor: field.editor!, onCommit };
}

/** Types `text` at the end, then Esc: what the edit saves. */
async function editAtEnd(initialText: string, text: string) {
  const { field, editor, onCommit } = await open(initialText);
  act(() => {
    editor.chain().setTextSelection(editor.state.doc.content.size).insertContent(text).run();
  });
  fireEvent.keyDown(field, { key: "Escape" });
  return onCommit.mock.calls[0][0] as string;
}

describe("editing a note whose text is plain", () => {
  it("keeps its lines", async () => {
    expect(await editAtEnd("Raise NPS\n45%", "!")).toBe("<p>Raise NPS</p><p>45%!</p>");
  });

  it("keeps words written like a tag, and an ampersand", async () => {
    expect(await editAtEnd("Swap <div> for <main> & go", "!")).toBe(
      "<p>Swap &lt;div&gt; for &lt;main&gt; &amp; go!</p>"
    );
  });

  it("changes nothing when it's opened and closed", async () => {
    const plain = "a < b & c > d\nSwap <div>";
    const { field, onCommit } = await open(plain);
    fireEvent.keyDown(field, { key: "Escape" });
    expect(onCommit).toHaveBeenCalledWith(plain);
  });

  it("still opens rich text as rich text", async () => {
    expect(await editAtEnd("<p>One <strong>two</strong></p>", "!")).toMatch(
      /^<p>One <strong>two!?<\/strong>!?<\/p>$/
    );
  });
});

describe("a press on the note beside its text", () => {
  it("goes on with the edit, the caret at the end when it's under the text", async () => {
    const { field, editor, onCommit } = await open("Raise NPS");
    act(() => {
      editor.commands.focus("start");
    });
    // jsdom lays nothing out: the text's foot is at 0, so y 40 is under it.
    const note = field.closest('[role="presentation"]')!;
    let kept = true;
    act(() => {
      kept = !fireEvent.mouseDown(note, { clientY: 40 });
    });
    expect(kept).toBe(true);
    expect(editor.state.selection.from).toBe(editor.state.doc.content.size - 1);
    expect(onCommit).not.toHaveBeenCalled();
  });
});
