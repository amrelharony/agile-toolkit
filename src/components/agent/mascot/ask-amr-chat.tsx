"use client";

import { createElement, useEffect, useRef, useState } from "react";
import { useMascotStore, type MascotReaction } from "@/lib/agent/mascot/store";
import { cn } from "@/lib/utils";

/**
 * Amr's online chat, a separate panel in his tool finder. Its code isn't in
 * this repository: the server hands out one custom element, `ask-amr-chat`,
 * for all of Amr's sites, and it asks for consent, sends the question and
 * shows the answer by itself (what it sends: lib/site/privacy). This part
 * loads it, dresses it in the site's own theme and lets Amr act with it.
 */
const CHAT_TAG = "ask-amr-chat";
const CHAT_SRC = "/_ask-amr/widget.js";

let loading: Promise<void> | null = null;
let tries = 0;

/**
 * Loads the chat's code, once for the whole visit. Not next/script: it also
 * preloads the file in a way a module can't use, so every visitor fetched it
 * twice, and a file that failed once (a phone in a tunnel) stayed away until
 * the page was loaded anew. Here the next call tries again, under a new
 * address, because a browser remembers a module that failed.
 */
export function loadChat(): Promise<void> {
  if (customElements.get(CHAT_TAG)) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.type = "module";
    script.referrerPolicy = "no-referrer";
    script.src = tries++ ? `${CHAT_SRC}?try=${tries}` : CHAT_SRC;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      loading = null;
      reject(new Error("The chat's code didn't load"));
    };
    document.head.append(script);
  });
  return loading;
}

/**
 * The chat's colours, from the site's theme. On its own it follows the
 * device's, so with a dark device and the site switched to light (or the other
 * way round, or to high contrast) it stood in the panel as a dark box. The
 * `--amr-chat-*` names are set on the element, in the page; the chat's own
 * names are set from them inside it (`--surface` has the same name in both, so
 * it can't be passed straight through).
 */
const THEME: Readonly<Record<string, string>> = {
  ink: "--text",
  muted: "--sub",
  sea: "--accent",
  line: "--rule",
  paper: "--card",
  surface: "--surface",
  tint: "--surface-hover",
  alert: "--danger",
  focus: "--ring",
};
const HOST_STYLE = Object.fromEntries(
  Object.entries({ ...THEME, edge: "--input" }).map(([name, token]) => [
    `--amr-chat-${name}`,
    `var(${token})`,
  ])
);
const CHAT_STYLE = `.launch, .panel { color-scheme: inherit; ${Object.keys(THEME)
  .map((name) => `--${name}: var(--amr-chat-${name});`)
  .join(" ")} } textarea { border-color: var(--amr-chat-edge); }`;

/** Puts the theme in, after the chat's own stylesheet. Resolves once that one has loaded. */
function dress(chat: HTMLElement): Promise<void> {
  const root = chat.shadowRoot;
  if (!root) return Promise.resolve();
  if (!root.querySelector("style[data-site-theme]")) {
    const style = document.createElement("style");
    style.dataset.siteTheme = "";
    style.textContent = CHAT_STYLE;
    root.append(style);
  }
  const own = root.querySelector<HTMLLinkElement>('link[rel="stylesheet"]');
  if (!own || own.sheet) return Promise.resolve();
  return new Promise((resolve, reject) => {
    own.addEventListener("load", () => resolve(), { once: true });
    own.addEventListener("error", () => reject(new Error("The chat's style didn't load")), {
      once: true,
    });
  });
}

/**
 * Loads and dresses the chat. Until it is ready its place is kept, empty (the
 * tasks under it don't move under a finger); when it can't load the place
 * goes, and it is tried again when the connection is back or the panel is
 * next opened.
 */
function useChatReady(ref: React.RefObject<HTMLElement | null>): "loading" | "ready" | "down" {
  const [state, setState] = useState<"loading" | "ready" | "down">("loading");
  useEffect(() => {
    let gone = false;
    const start = () => {
      loadChat()
        .then(() => (ref.current ? dress(ref.current) : undefined))
        .then(
          () => {
            if (!gone) setState("ready");
          },
          () => {
            if (gone) return;
            setState("down");
            window.addEventListener("online", start, { once: true });
          }
        );
    };
    start();
    return () => {
      gone = true;
      window.removeEventListener("online", start);
    };
  }, [ref]);
  return state;
}

/** Amr acts with the chat: it names a cue, never the words, and he plays it. */
function useChatGestures(ref: React.RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const chat = ref.current;
    if (!chat) return;
    let owner = -1;
    let pose: MascotReaction | null = null;
    const release = () => {
      const state = useMascotStore.getState();
      if (owner !== -1 && !pose) state.setTalking(false);
      if (owner === state.interrupt && pose) {
        // Release only our own cue. Preserve any subsequent tool or touch reaction.
        if (state.acting === pose || state.reactionQueue[0] === pose) {
          useMascotStore.setState({
            interrupt: state.interrupt + 1,
            playedNow: null,
            reactionQueue:
              state.acting === pose ? state.reactionQueue : state.reactionQueue.slice(1),
          });
        }
      }
      owner = -1;
      pose = null;
    };
    const react = (event: Event) => {
      if (!(event instanceof CustomEvent)) return;
      release();
      const state = useMascotStore.getState();
      if (
        state.talking ||
        state.awaiting ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      )
        return;
      // The chat panel is on the inside of the docked figure.
      switch (event.detail) {
        case "welcome":
          pose = "palmHello";
          break;
        case "thinking":
          pose = "consider";
          break;
        case "point":
          pose = state.placed.side === "right" ? "pointUpLeft" : "pointUpRight";
          break;
        case "encourage":
          pose = "thumbsUp";
          break;
        case "unsure":
          pose = "shrug";
          break;
        case "listening":
          pose = "listening";
          break;
        case "speaking":
        case "explain":
          state.setTalking(true);
          break;
        default:
          return;
      }
      if (pose) state.playNow(pose);
      owner = useMascotStore.getState().interrupt;
    };
    chat.addEventListener("ask-amr-gesture", react);
    return () => {
      chat.removeEventListener("ask-amr-gesture", react);
      release();
    };
  }, [ref]);
}

export function AskAmrChat() {
  const ref = useRef<HTMLElement>(null);
  const state = useChatReady(ref);
  useChatGestures(ref);
  return createElement(CHAT_TAG, {
    ref,
    "data-ai": "",
    "data-title": "Agile Toolkit",
    style: HOST_STYLE,
    // A custom element takes `class`, not `className`. 54px: its one button's height.
    class: cn(
      "block",
      state === "loading" && "invisible min-h-[54px]",
      state === "down" && "hidden"
    ),
  });
}
