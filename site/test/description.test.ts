import { describe, expect, it } from "vitest";
import { fitDescription, MAX_DESCRIPTION } from "../src/web/lib/description.ts";

describe("meta description", () => {
  const text = (base: string) => (logins: readonly string[]) =>
    `${base}${logins.length ? `: ${logins.join(", ")} and more` : ""}. Updated 6 Dec 2026.`;
  const logins = ["a".repeat(20), "b".repeat(20), "c".repeat(20)];

  it("names everyone when that fits what a search result shows", () => {
    expect(fitDescription(logins, text("Top 512 developers in Chad"))).toBe(
      `Top 512 developers in Chad: ${logins.join(", ")} and more. Updated 6 Dec 2026.`,
    );
  });

  it("names fewer people, from the end, until it fits", () => {
    const base = "x".repeat(80);
    const fitted = fitDescription(logins, text(base));
    expect(fitted).toBe(`${base}: ${logins[0]}, ${logins[1]} and more. Updated 6 Dec 2026.`);
    expect(fitted.length).toBeLessThanOrEqual(MAX_DESCRIPTION);
    expect(fitDescription(logins, text("x".repeat(100)))).toBe(
      `${"x".repeat(100)}: ${logins[0]} and more. Updated 6 Dec 2026.`,
    );
  });

  it("names nobody when even one does not fit, or there is nobody", () => {
    expect(fitDescription(logins, text("x".repeat(130)))).toBe(`${"x".repeat(130)}. Updated 6 Dec 2026.`);
    expect(fitDescription([], text("Top 0 developers"))).toBe("Top 0 developers. Updated 6 Dec 2026.");
  });

  it("counts characters, not UTF-16 units", () => {
    const wide = "𝒳".repeat(55);
    expect(fitDescription(logins, text(wide))).toContain(logins[2]);
  });
});
