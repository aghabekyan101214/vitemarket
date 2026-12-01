import { describe, expect, it } from "vitest";
import { ApiError, describeProblem, toProblem } from "./errors";

describe("describeProblem", () => {
  it("uses the detail and lists related websites", () => {
    const problem = toProblem(409, {
      code: "product_in_use",
      detail: "The product is used by these websites; remove it there first",
      websites: ["nordic-home-de", "nordic-home-fr"],
    });
    expect(describeProblem(problem)).toBe(
      "The product is used by these websites; remove it there first (nordic-home-de, nordic-home-fr)",
    );
  });

  it("shows the first field errors of a validation failure without the body prefix", () => {
    const problem = toProblem(422, {
      detail: "The request is invalid.",
      errors: [{ loc: ["body", "translations", "de", "specs"], msg: "Value error, duplicate spec name 'Size'" }],
    });
    expect(new ApiError(problem).message).toBe(
      "The request is invalid. translations.de.specs: Value error, duplicate spec name 'Size'",
    );
  });

  it("falls back to the status for non-JSON bodies", () => {
    expect(describeProblem(toProblem(502, "<html>"))).toBe("Request failed (502)");
  });
});
