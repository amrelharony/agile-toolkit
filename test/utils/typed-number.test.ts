/**
 * Numbers as people type them (lib/utils/typed-number): a decimal comma is
 * the decimal point, a comma before three digits marks thousands, Arabic
 * digits read as digits, and anything else is not a number, never a guess.
 */

import { describe, expect, it } from "vitest";
import {
  commaCouldBeEither,
  hasDecimalComma,
  latinDigits,
  numberText,
} from "@/lib/utils/typed-number";

const read = (raw: string) => Number(numberText(raw));

describe("numberText", () => {
  it("reads a decimal comma as the point", () => {
    expect(read("2,5")).toBe(2.5);
    expect(read("3,75")).toBe(3.75);
    expect(read("1250,75")).toBe(1250.75);
    expect(read("-0,5")).toBe(-0.5);
    expect(read(",5")).toBe(0.5);
    // Three decimals, where no thousands mark can stand.
    expect(read("0,125")).toBe(0.125);
    expect(read("1250,750")).toBe(1250.75);
    // The point marks the thousands.
    expect(read("1.250,75")).toBe(1250.75);
    expect(read("1.250.000,5")).toBe(1_250_000.5);
    // Half typed.
    expect(read("1250,")).toBe(1250);
  });

  it("reads thousands marks as thousands", () => {
    expect(read("1,200")).toBe(1200);
    expect(read("1,250.456")).toBe(1250.456);
    expect(read("1,250,000")).toBe(1_250_000);
    expect(read("12,50,000")).toBe(1_250_000);
    expect(read("1 200")).toBe(1200);
    expect(read("1 250 000,5")).toBe(1_250_000.5);
    expect(read("-1,200")).toBe(-1200);
  });

  it("leaves a plain number and blank text alone", () => {
    expect(numberText(" 42 ")).toBe("42");
    expect(numberText("1.234")).toBe("1.234");
    expect(numberText("  ")).toBe("");
  });

  it("doesn't guess at commas that fit neither", () => {
    for (const raw of ["1,5,5", "2.5,0", "1,20.5", "12,00,", ",", "a,b", "1 2", "10, 20"]) {
      expect(read(raw), raw).toBeNaN();
    }
  });

  it("reads Arabic digits, marks and commas", () => {
    expect(read("١٢٥٠")).toBe(1250);
    expect(read("١٢٫٥")).toBe(12.5);
    expect(read("١٬٢٥٠٫٧٥")).toBe(1250.75);
    expect(read("٢،٥")).toBe(2.5);
    expect(latinDigits("۱۴۴۶-٠٩")).toBe("1446-09");
  });
});

describe("the comma", () => {
  it("is a decimal one unless it can mark thousands", () => {
    for (const raw of ["2,5", "0,125", "1250,75", "1,5,5"]) {
      expect(hasDecimalComma(raw), raw).toBe(true);
    }
    for (const raw of ["1,500", "12,000.5", "2.5", ""]) {
      expect(hasDecimalComma(raw), raw).toBe(false);
    }
  });

  it("could be either before exactly three digits", () => {
    for (const raw of ["1,234", "-12,500"]) expect(commaCouldBeEither(raw), raw).toBe(true);
    for (const raw of ["0,125", "1,234.5", "1,234,567", "2,5", "1234"]) {
      expect(commaCouldBeEither(raw), raw).toBe(false);
    }
  });
});
