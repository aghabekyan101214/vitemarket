import { describe, expect, it } from "vitest";
import { newRow, parseSpecs, specErrors, toSpecs } from "./specs";

describe("parseSpecs", () => {
  it("reads colon, tab and equals separated lines", () => {
    expect(parseSpecs("Material: Oak\nWidth\t78 cm\nColor = Natural\n\nno separator\nURL: https://x.test/a")).toEqual([
      { name: "Material", value: "Oak" },
      { name: "Width", value: "78 cm" },
      { name: "Color", value: "Natural" },
      { name: "URL", value: "https://x.test/a" },
    ]);
  });
});

describe("toSpecs / specErrors", () => {
  it("drops empty rows and trims", () => {
    expect(toSpecs([newRow(" Material ", " Oak "), newRow("", "")])).toEqual([{ name: "Material", value: "Oak" }]);
  });

  it("flags missing values and case-insensitive duplicates", () => {
    const a = newRow("Size", "M");
    const b = newRow("size", "L");
    const c = newRow("Weight", "");
    const errors = specErrors([a, b, c, newRow()]);
    expect(errors.get(a.id)).toBeUndefined();
    expect(errors.get(b.id)).toBe('"size" is listed twice');
    expect(errors.get(c.id)).toBe("Value is required");
    expect(errors.size).toBe(2);
  });
});
