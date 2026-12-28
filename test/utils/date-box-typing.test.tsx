/**
 * A date half typed in Firefox (lib/utils/date-box-typing): Firefox empties
 * every part of the box when its `value` attribute is written, which React
 * does as soon as the half date reads as "". jsdom has no parts, so what is
 * tested is the attribute.
 */

import { afterEach, beforeEach, expect, it } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { watchDateBoxes } from "@/lib/utils/date-box-typing";

let stop: () => void;
let set: (value: string) => void;

function Field({ type = "date", start }: { type?: string; start: string }) {
  const [value, setValue] = useState(start);
  set = setValue;
  return (
    <input type={type} aria-label="Day" value={value} onChange={(e) => setValue(e.target.value)} />
  );
}

beforeEach(() => {
  stop = watchDateBoxes();
});
afterEach(() => stop());

it.each([
  ["date", "2027-05-03"],
  ["time", "09:30"],
])("leaves the attribute of a %s box alone while the cursor is in it", (type, start) => {
  render(<Field type={type} start={start} />);
  const box = screen.getByLabelText<HTMLInputElement>("Day");
  act(() => box.focus());
  fireEvent.change(box, { target: { value: "" } });
  expect(box.value).toBe("");
  expect(box.getAttribute("value")).toBe(start);
});

it("and after it, while only a part is there", () => {
  render(<Field start="2027-05-03" />);
  const box = screen.getByLabelText<HTMLInputElement>("Day");
  act(() => box.focus());
  let half = true;
  Object.defineProperty(box, "validity", { get: () => ({ badInput: half }) });
  act(() => box.blur());
  act(() => set(""));
  expect(box.getAttribute("value")).toBe("2027-05-03");
  half = false;
  act(() => set("2027-06-03"));
  expect(box.value).toBe("2027-06-03");
  expect(box.getAttribute("value")).toBe("2027-06-03");
});

it("changes nothing for other boxes", () => {
  render(<Field type="text" start="a" />);
  const box = screen.getByLabelText<HTMLInputElement>("Day");
  act(() => box.focus());
  fireEvent.change(box, { target: { value: "b" } });
  expect(box.getAttribute("value")).toBe("b");
});
