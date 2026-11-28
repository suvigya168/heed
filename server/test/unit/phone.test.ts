import { describe, expect, it } from "vitest";
import { maskPhone, normalisePhone } from "../../src/domain/phone.js";

describe("normalisePhone", () => {
  it.each([
    ["9876543210", "+919876543210"],
    ["98765 43210", "+919876543210"],
    ["098765-43210", "+919876543210"],
    ["+91 98765 43210", "+919876543210"],
    ["919876543210", "+919876543210"],
    ["0091 9876543210", "+919876543210"],
    ["(987) 654-3210", "+919876543210"],
    ["+1 415 555 2671", "+14155552671"],
    ["+44 7400 123456", "+447400123456"],
  ])("normalises %s to %s", (input, expected) => {
    expect(normalisePhone(input)).toBe(expected);
  });

  it.each(["", "   ", "12345", "1234567890", "abcdefghij", "+91 98765 4321a", "98765432101234567890123", "+", "++919876543210"])(
    "rejects %j",
    (input) => {
      expect(normalisePhone(input)).toBeNull();
    },
  );

  it("rejects non-strings", () => {
    expect(normalisePhone(9876543210)).toBeNull();
    expect(normalisePhone(undefined)).toBeNull();
    expect(normalisePhone({})).toBeNull();
  });
});

describe("maskPhone", () => {
  it("keeps only the country prefix and last 4 digits", () => {
    expect(maskPhone("+919876543210")).toBe("+91******3210");
  });
});
