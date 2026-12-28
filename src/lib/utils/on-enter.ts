import type { KeyboardEvent } from "react";

/**
 * The `onKeyDown` of an add box outside a form: Enter does what the button
 * beside it does. While an input method is composing a word, Enter only
 * accepts that word.
 *
 *   <Input onKeyDown={onEnter(add)} … />
 */
export const onEnter = (run: () => void) => (e: KeyboardEvent<HTMLInputElement>) => {
  // 229: Safari's Enter for the word it has just accepted (./composing-keys).
  if (e.key !== "Enter" || e.nativeEvent.isComposing || e.keyCode === 229) return;
  e.preventDefault();
  run();
};
