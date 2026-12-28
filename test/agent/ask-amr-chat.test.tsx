import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";

/**
 * The online chat in Amr's panel (`ask-amr-chat`). Its code comes from the
 * server and isn't in this repository, so a small stand-in element plays its
 * part here: an open shadow tree with its own stylesheet, a text box and a
 * Send that turns itself off. What is tested is the site's side: loading it
 * once and again after a failure, its colours, its place in the panel, and
 * Amr acting with it.
 */

const SRC = "/_ask-amr/widget.js";
const scripts = () =>
  Array.from(document.head.querySelectorAll<HTMLScriptElement>(`script[src^="${SRC}"]`));
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 0))));

/** The server's element, as far as the site meets it. Defined once: a name can't be taken back. */
function defineChat() {
  if (customElements.get("ask-amr-chat")) return;
  customElements.define(
    "ask-amr-chat",
    class extends HTMLElement {
      constructor() {
        super();
        const root = this.attachShadow({ mode: "open" });
        const css = document.createElement("link");
        css.rel = "stylesheet";
        css.href = "/_ask-amr/widget.css";
        root.append(css, document.createElement("textarea"));
      }
    }
  );
}

async function fresh() {
  vi.resetModules();
  const { AskAmrChat, loadChat } = await import("@/components/agent/mascot/ask-amr-chat");
  const { useMascotStore } = await import("@/lib/agent/mascot/store");
  return { AskAmrChat, loadChat, useMascotStore };
}

const chat = () => document.querySelector<HTMLElement>("ask-amr-chat")!;

beforeEach(() => {
  document.head.querySelectorAll("script").forEach((s) => s.remove());
});
afterEach(() => vi.unstubAllGlobals());

// In this order: once the element is defined it stays defined for the file.
describe("before the server's code is there", () => {
  it("asks for it once, as a module, however often the panel opens", async () => {
    const { AskAmrChat } = await fresh();
    render(<AskAmrChat />).unmount();
    render(<AskAmrChat />);
    expect(scripts()).toHaveLength(1);
    expect(scripts()[0].type).toBe("module");
    expect(scripts()[0].referrerPolicy).toBe("no-referrer");
    // No second copy fetched ahead of it (next/script preloads one a module can't use).
    expect(document.querySelectorAll(`link[href^="${SRC}"]`)).toHaveLength(0);
  });

  it("keeps its place empty while it loads, so nothing under it moves", async () => {
    const { AskAmrChat } = await fresh();
    render(<AskAmrChat />);
    expect(chat()).toHaveClass("invisible", "min-h-[54px]");
  });

  it("gives the place up when it can't load, and tries again once back online", async () => {
    const { AskAmrChat } = await fresh();
    render(<AskAmrChat />);
    scripts()[0].dispatchEvent(new Event("error"));
    await settle();
    expect(chat()).toHaveClass("hidden");
    expect(scripts()).toHaveLength(0);
    act(() => void window.dispatchEvent(new Event("online")));
    // Under a new address: a browser remembers a module that failed.
    expect(scripts().map((s) => s.getAttribute("src"))).toEqual([`${SRC}?try=2`]);
  });

  it("tries again when the panel is next opened", async () => {
    const { AskAmrChat } = await fresh();
    const first = render(<AskAmrChat />);
    scripts()[0].dispatchEvent(new Event("error"));
    await settle();
    first.unmount();
    render(<AskAmrChat />);
    expect(scripts()).toHaveLength(1);
  });
});

describe("once the server's code is there", () => {
  beforeEach(defineChat);

  it("shows it when its own style has loaded, in the site's colours", async () => {
    const { AskAmrChat } = await fresh();
    render(<AskAmrChat />);
    await settle();
    expect(scripts()).toHaveLength(0);
    expect(chat()).toHaveClass("invisible");
    const root = chat().shadowRoot!;
    act(() => void root.querySelector("link")!.dispatchEvent(new Event("load")));
    await settle();
    expect(chat()).not.toHaveClass("invisible");
    expect(chat()).not.toHaveClass("hidden");
    // After its own stylesheet, so the site's theme wins over the device's.
    const own = root.querySelector("style[data-site-theme]")!;
    expect(root.lastElementChild).toBe(own);
    expect(own.textContent).toContain("--paper: var(--amr-chat-paper)");
    expect(own.textContent).toContain("color-scheme: inherit");
    expect(chat().style.getPropertyValue("--amr-chat-paper")).toBe("var(--card)");
    // The same name in both places: passed through another, never set from itself.
    expect(own.textContent).toContain("--surface: var(--amr-chat-surface)");
    expect(chat().style.getPropertyValue("--surface")).toBe("");
  });

  it("stays away when its style can't load, rather than stand there bare", async () => {
    const { AskAmrChat } = await fresh();
    render(<AskAmrChat />);
    await settle();
    chat().shadowRoot!.querySelector("link")!.dispatchEvent(new Event("error"));
    await settle();
    expect(chat()).toHaveClass("hidden");
  });

  it("lets Amr act with it, and rest when it is over or the panel closes", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const { AskAmrChat, useMascotStore } = await fresh();
    const cue = (detail: string) =>
      act(() => void chat().dispatchEvent(new CustomEvent("ask-amr-gesture", { detail })));
    const view = render(<AskAmrChat />);
    cue("thinking");
    expect(useMascotStore.getState().playedNow ?? useMascotStore.getState().reactionQueue[0]).toBe(
      "consider"
    );
    cue("explain");
    expect(useMascotStore.getState().talking).toBe(true);
    cue("rest");
    expect(useMascotStore.getState().talking).toBe(false);
    cue("explain");
    view.unmount();
    expect(useMascotStore.getState().talking).toBe(false);
  });
});
