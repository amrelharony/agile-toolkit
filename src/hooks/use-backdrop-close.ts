"use client";

import { useRef, type MouseEvent, type PointerEvent } from "react";

/**
 * A backdrop's handlers: a press and release on it closes what it's behind.
 * Only a press that began there. A drag that selects a field's text and
 * lets go outside its dialog ends in a click on the backdrop too, and would
 * close the dialog with everything typed in it. So does the finger's tap
 * that opens a sheet (a new comment's), whose click lands on what is under
 * it by then: its mouse press leaves focus in the sheet's field, too. One
 * that began here takes it, so a field saves what's in it as it's left.
 * (A script's click, with no press at all, closes.)
 */
export function useBackdropClose(onClose: () => void): {
  onPointerDown: (e: PointerEvent) => void;
  onMouseDown: (e: MouseEvent) => void;
  onClick: (e: MouseEvent) => void;
} {
  const pressedRef = useRef(false);
  return {
    onPointerDown: (e) => {
      pressedRef.current = e.target === e.currentTarget;
    },
    onMouseDown: (e) => {
      if (e.target === e.currentTarget && !pressedRef.current) e.preventDefault();
    },
    onClick: (e) => {
      const began = pressedRef.current || e.detail === 0;
      pressedRef.current = false;
      if (began && e.target === e.currentTarget) onClose();
    },
  };
}
