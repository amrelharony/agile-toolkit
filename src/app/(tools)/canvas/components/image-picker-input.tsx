"use client";

import { forwardRef } from "react";
import { useOpenCanvasActions } from "../hooks/use-canvas-shortcuts";

/**
 * "Photo or image": the hidden file input behind that row in the Board
 * menu and the Tools sheet. A tap on the row clicks it (the device's
 * photo picker or camera); what is picked goes to the open board's
 * importImages (whiteboard-canvas's importImagesAt), in the middle of the
 * view. `onPicked` runs first, to close the sheet the row is in.
 */
export const ImagePickerInput = forwardRef<
  HTMLInputElement,
  { onPicked: () => void; "data-testid"?: string }
>(function ImagePickerInput({ onPicked, "data-testid": testId }, ref) {
  const edit = useOpenCanvasActions();
  return (
    <input
      ref={ref}
      type="file"
      accept="image/*"
      multiple
      hidden
      data-testid={testId}
      onChange={(e) => {
        const files = Array.from(e.target.files ?? []);
        e.target.value = "";
        if (files.length === 0) return;
        onPicked();
        edit?.importImages?.(files);
      }}
    />
  );
});
