// The badge-link lookup (src/web/scripts/find.js), run as the browser does, with the page and the network faked.
import { readFileSync } from "node:fs";
import { setImmediate } from "node:timers/promises";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/web/scripts/find.js", "utf8");
const data = {
  slugs: { Atlantis: "atlantis" },
  sizes: [10, 50, 100, 256, 512],
  steps: [100, 256, 512],
  base: "",
  text: { notFound: "Not in this ranking.", see: "Who is.", failed: "Reload to try again." },
};

/** Opens /find/?login=octo-cat with this answer to its request: the text the page ends with, and where it goes. */
async function lookUp(answer: () => Promise<Response>) {
  const status = {
    textContent: "Looking up…",
    append(link: { textContent: string }) {
      this.textContent += link.textContent;
    },
  };
  let opened: string | null = null;
  runInNewContext(source, {
    URLSearchParams,
    fetch: answer,
    localStorage: { getItem: () => null },
    location: {
      search: "?login=octo-cat",
      replace: (url: string) => {
        opened = url;
      },
    },
    document: {
      readyState: "complete",
      head: { append: () => undefined },
      querySelector: () => ({ getAttribute: () => JSON.stringify(data) }),
      getElementById: () => status,
      createElement: () => ({}),
    },
  });
  await setImmediate();
  return { text: status.textContent, opened };
}

describe("the badge-link lookup", () => {
  it("opens the ranking at a size that shows the row", async () => {
    const badge = { message: "#17 Atlantis (public contributions)" };
    const { opened } = await lookUp(async () => Response.json(badge));
    expect(opened).toBe("/atlantis/?top=50#octo-cat");
  });

  it("says a developer without a badge file, or without a rank, is not in the ranking", async () => {
    const unranked = { message: "Atlantis: unranked (public contributions)" };
    for (const answer of [new Response("", { status: 404 }), Response.json(unranked)]) {
      expect(await lookUp(async () => answer)).toEqual({ text: "Not in this ranking. Who is.", opened: null });
    }
  });

  it("does not say so when the request fails: it asks to try again", async () => {
    const failures = [
      async () => new Response("", { status: 503 }),
      async () => new Response("<html>"),
      async () => {
        throw new TypeError("Failed to fetch");
      },
    ];
    for (const failure of failures) {
      expect(await lookUp(failure)).toEqual({ text: "Reload to try again.", opened: null });
    }
  });
});
