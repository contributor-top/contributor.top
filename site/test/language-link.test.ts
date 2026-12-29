import { expect, it } from "vitest";
import { languageLink } from "../src/web/lib/language-link.ts";

const at = (address: string) => {
  const { pathname, search, hash } = new URL(address, "https://contributors.top");
  return { pathname, search, hash };
};

it("leads to the same page in the other language, with what the visitor has open", () => {
  expect(languageLink(at("/ukraine/?top=256#octo-cat"), "", "/de")).toBe("/de/ukraine/?top=256#octo-cat");
  expect(languageLink(at("/ru/find/?login=octo-cat&tab=world"), "/ru", "")).toBe("/find/?login=octo-cat&tab=world");
  expect(languageLink(at("/ru/"), "/ru", "/de")).toBe("/de/");
});

it("never leaves the site", () => {
  const strange = { pathname: "//other.site/", search: "", hash: "" };
  expect(languageLink(strange, "", "")).toBe("/other.site/");
  expect(languageLink(strange, "", "/de")).toBe("/de/other.site/");
});
