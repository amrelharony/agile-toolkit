/**
 * A shape's text colour (canvas round 2, PR 7): `contentColor` was
 * declared but never drawn, so shape text was always light grey,
 * unreadable on a light fill. The renderer draws it now, a peer's copy
 * is checked like every other colour, and a shape with no outline keeps
 * none.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { isValidObject } from "@/lib/whiteboard/object-validator";
import { SHAPE_TEXT_DEFAULT } from "@/lib/whiteboard/paper-ink";
import { ShapeObject } from "@/app/(tools)/canvas/components/objects/shape-object";
import { shapeFixture } from "./object-fixtures";

afterEach(cleanup);

describe("a shape's text colour", () => {
  it("draws the text in its own colour", () => {
    render(
      <ShapeObject
        selected={false}
        object={shapeFixture("rect", { content: "Ship", contentColor: "#0b0f17" })}
      />
    );
    expect(screen.getByText("Ship")).toHaveStyle({ color: "#0b0f17" });
  });

  it("stays light grey without one", () => {
    render(<ShapeObject selected={false} object={shapeFixture("rect", { content: "Ship" })} />);
    expect(screen.getByText("Ship")).toHaveStyle({ color: SHAPE_TEXT_DEFAULT });
  });

  it("draws no outline for None", () => {
    const { container } = render(
      <ShapeObject selected={false} object={shapeFixture("ellipse", { stroke: "transparent" })} />
    );
    expect(container.querySelector("svg path[stroke]")).toHaveAttribute("stroke", "transparent");
  });

  it("is checked like any colour a peer sends", () => {
    expect(isValidObject(shapeFixture("rect", { contentColor: "#ffffff" }))).toBe(true);
    expect(isValidObject(shapeFixture("rect", { stroke: "transparent" }))).toBe(true);
    expect(
      isValidObject(
        shapeFixture("rect", { contentColor: "red; background-image: url(https://x.example/)" })
      )
    ).toBe(false);
  });
});
