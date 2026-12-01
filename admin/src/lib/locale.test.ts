import { describe, expect, it } from "vitest";
import { flag, pickName, slugify } from "./locale";

describe("locale helpers", () => {
  it("turns country codes into flags", () => {
    expect(flag("de")).toBe("🇩🇪");
    expect(flag("AM")).toBe("🇦🇲");
    expect(flag("x")).toBe("🏳️");
  });

  it("picks the preferred name, then any", () => {
    expect(pickName({ de: "Stuhl", en: "Chair" }, ["fr", "en"])).toBe("Chair");
    expect(pickName({ de: "Stuhl" }, ["en"])).toBe("Stuhl");
    expect(pickName({})).toBe("Untitled product");
  });

  it("slugifies website keys", () => {
    expect(slugify("Nordic Home Österreich")).toBe("nordic-home-osterreich");
    expect(slugify("  Straße & Co!  ")).toBe("strasse-co");
  });
});
