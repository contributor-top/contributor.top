// Integration: builds the whole site from hostile data and inspects the output.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join, sep } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LOGIN, SLUG } from "../src/collector/patterns.ts";
import { inlineScript } from "../src/web/lib/inline.ts";

// On the project's disk, not in the system temp directory: Astro moves built files into the output with rename(),
// which fails (EXDEV) where /tmp is another file system, as on some CI runners.
const cache = join("node_modules", ".cache");
mkdirSync(cache, { recursive: true });
const root = mkdtempSync(join(cache, "ct-site-"));
const out = join(root, "dist");
const presetsDir = join(root, "presets");
const dataDir = join(root, "data");
/** Countries with a fixture and a description to check; every one is built in every language. */
const describedCountries = ["big_land", "cote_divoire", "congo_kinshasa"];
const languages = readdirSync(join("src", "web", "i18n")).filter((f) => f.endsWith(".json")).length;

const row = (rank: number, login: string, id: number, contributions: number) => ({ rank, login, id, contributions });
const country = (slug: string, title: string, rows: ReturnType<typeof row>[]) => ({
  slug,
  title,
  updatedAt: "2026-10-28T12:00:00.000Z",
  totalUsers: 100,
  considered: rows.length,
  minFollowers: 3,
  tabs: { public: rows, all: rows, commits: rows },
  breakdown: Object.fromEntries(rows.map((r) => [r.id, { commits: 1, prs: 2, issues: 3, reviews: 4, private: 0 }])),
});

/** Built HTML documents: every page, without the row fragments (pages/rows). */
const documents = () => files(out).filter((f) => f.endsWith(".html") && !f.startsWith(join(out, "rows")));

/** The text of every sitemap that the index names. */
const sitemaps = () =>
  [...readFileSync(join(out, "sitemap.xml"), "utf8").matchAll(/[/](sitemap-[a-z]+[.]xml)</g)]
    .map(([, name]) => readFileSync(join(out, name ?? ""), "utf8"))
    .join("");

/** An inline script as the pages carry it: minified from its source file. */
const embedded = (name: string) => inlineScript(name, readFileSync(`src/web/scripts/${name}.js`, "utf8"));

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

afterAll(() => rmSync(root, { recursive: true, force: true }));

beforeAll(() => {
  mkdirSync(presetsDir);
  mkdirSync(join(dataDir, "countries"), { recursive: true });
  writeFileSync(
    join(presetsDir, "cote_divoire.yml"),
    'title: Côte d\'Ivoire\niso: "CI"\ninclude: [abidjan]\nexclude: []\n',
  );
  writeFileSync(
    join(presetsDir, "congo_kinshasa.yml"),
    'title: Congo (Kinshasa)\niso: "CD"\ninclude: [kinshasa]\nexclude: []\n',
  );
  writeFileSync(join(presetsDir, "empty_land.yml"), "title: Empty Land\niso: null\ninclude: [nowhere]\nexclude: []\n");
  writeFileSync(join(presetsDir, "no_data.yml"), "title: No Data\niso: null\ninclude: [nodata]\nexclude: []\n");
  const ci = country("cote_divoire", "Côte d'Ivoire", [
    row(1, "farm-bot", 13, 900000),
    row(2, "Octo-Cat", 11, 50),
    row(3, "zed", 12, 40),
    row(4, "quiet-farm", 14, 30),
  ]);
  // A commit farm: almost nothing but commits. The collector ranks none, so only a file from before that (or from
  // before a change of the rule) still has one: the world leaves it out, its country shows it like any other row.
  ci.breakdown["13"] = { commits: 900000, prs: 1, issues: 0, reviews: 0, private: 0 };
  // Pull requests enough for the ratio, but three quarters of the commits in one repository of its own nobody stars;
  // almost everything else it does is private.
  Object.assign(ci.breakdown, {
    14: { commits: 40000, prs: 2000, issues: 0, reviews: 0, private: 900000, quiet: 30000, popular: 0 },
  });
  // A maintainer committing straight to a widely used project: few pull requests, but not automated.
  Object.assign(ci.breakdown, {
    12: { commits: 30000, prs: 0, issues: 0, reviews: 0, private: 0, quiet: 0, popular: 29000 },
  });
  const cd = country("congo_kinshasa", "Congo (Kinshasa)", [row(1, "octo-cat", 11, 90)]);
  writeFileSync(join(dataDir, "countries", "cote_divoire.json"), JSON.stringify(ci));
  writeFileSync(join(dataDir, "countries", "congo_kinshasa.json"), JSON.stringify(cd));
  writeFileSync(join(dataDir, "countries", "empty_land.json"), JSON.stringify(country("empty_land", "Empty Land", [])));
  // More rows than the default size: the page carries 100, the rest are fragments loaded on demand.
  writeFileSync(join(presetsDir, "big_land.yml"), "{ title: Big Land, iso: null, include: [bigtown], exclude: [] }");
  const big = Array.from({ length: 300 }, (_, i) => row(i + 1, `big-${i + 1}`, 1000 + i, 30 - Math.floor(i / 20)));
  writeFileSync(join(dataDir, "countries", "big_land.json"), JSON.stringify(country("big_land", "Big Land", big)));
  // Data left over from a removed preset: no page, so no badge may link to it.
  writeFileSync(
    join(dataDir, "countries", "orphan.json"),
    JSON.stringify(country("orphan", "Orphan", [row(1, "ghost", 99, 999)])),
  );
  const env = { ...process.env, OUT_DIR: out, DATA_DIR: dataDir, PRESETS_DIR: presetsDir };
  execFileSync(process.execPath, ["node_modules/astro/bin/astro.mjs", "build", "--silent"], { env, stdio: "pipe" });
  execFileSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "src/scripts/build-badges.ts"], {
    env,
    stdio: "pipe",
  });
}, 120_000);

describe("site built from hostile data", () => {
  it("ships no source comments", () => {
    for (const page of files(out).filter((f) => f.endsWith(".html"))) {
      expect(readFileSync(page, "utf8"), page).not.toContain("<!--");
    }
  });

  it("renders every page without undefined, NaN or [object Object]", () => {
    const pages = files(out).filter((f) => f.endsWith(".html"));
    expect(pages.length).toBeGreaterThan(8);
    for (const page of pages) {
      // The whole page, scripts included: JSON-LD and inline data must not carry these either.
      expect(readFileSync(page, "utf8"), page).not.toMatch(/\bundefined\b|\bNaN\b|\[object Object\]/);
    }
  });

  it("creates country pages for titles with apostrophes and parentheses, and the empty states", () => {
    for (const path of ["cote_divoire", "cote_divoire/all", "congo_kinshasa/commits", "empty_land", "no_data"]) {
      expect(existsSync(join(out, path, "index.html")), path).toBe(true);
    }
    expect(readFileSync(join(out, "no_data", "index.html"), "utf8")).toMatch(/noindex/);
    expect(readFileSync(join(out, "cote_divoire", "index.html"), "utf8")).toContain("Côte d&#39;Ivoire");
  });

  it("marks each update date with a time element that carries the ISO timestamp", () => {
    const stamp = /<time datetime="2026-10-28T12:00:00\.000Z"/;
    expect(readFileSync(join(out, "cote_divoire", "index.html"), "utf8")).toMatch(stamp);
    expect(readFileSync(join(out, "index.html"), "utf8")).toMatch(stamp);
    expect(readFileSync(join(out, "cote_divoire", "index.html"), "utf8")).toMatch(
      /<span[^>]*>Updated <time datetime="2026-10-28T12:00:00\.000Z"[^>]*>[^<]+<\/time><\/span>/,
    );
  });

  it("emits valid JSON-LD and API files", () => {
    for (const page of files(out).filter((f) => f.endsWith(".html"))) {
      for (const [, json] of readFileSync(page, "utf8").matchAll(
        /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,
      )) {
        expect(() => JSON.parse(json ?? ""), page).not.toThrow();
      }
    }
    const index = JSON.parse(readFileSync(join(out, "api", "index.json"), "utf8"));
    expect(index.countries.map((c: { slug: string }) => c.slug).sort()).toEqual([
      "big_land",
      "congo_kinshasa",
      "cote_divoire",
      "empty_land",
    ]);
    const world = JSON.parse(readFileSync(join(out, "api", "world.json"), "utf8"));
    const logins = world.rankings.public.map((r: { login: string }) => r.login.toLowerCase());
    expect(new Set(logins).size).toBe(logins.length);
  });

  it("writes one lowercase badge per person and ranking, with the best country", () => {
    const badge = JSON.parse(readFileSync(join(out, "u", "octo-cat.json"), "utf8"));
    expect(badge.message).toBe("#1 Congo (Kinshasa) (public contributions)");
    expect(readdirSync(join(out, "u"))).not.toContain("Octo-Cat.json");
    expect(existsSync(join(out, "u", "zed.commits.json"))).toBe(true);
  });

  it("puts the CSP first in <head>: a meta policy covers only what comes after it", () => {
    for (const page of documents()) {
      const html = readFileSync(page, "utf8");
      const csp = html.search(/<meta http-equiv="content-security-policy"/i);
      expect(csp, page).toBeGreaterThan(-1);
      expect(html.match(/content-security-policy/gi), page).toHaveLength(1);
      expect(csp, page).toBe(html.indexOf('<meta charset="utf-8">') + '<meta charset="utf-8">'.length);
      expect(csp, page).toBeLessThan(html.indexOf("<script"));
      expect(csp, page).toBeLessThan(html.indexOf("<title>"));
    }
  });

  it("writes world badges that match the world page, and none for countries without a page", () => {
    // octo-cat: 90 in Congo (Kinshasa) beats 50 in Côte d'Ivoire; zed has 40.
    const octo = JSON.parse(readFileSync(join(out, "u", "octo-cat.world.json"), "utf8"));
    expect(octo.message).toBe("#1 World (public contributions)");
    expect(JSON.parse(readFileSync(join(out, "u", "zed.world.json"), "utf8")).message).toBe(
      "#2 World (public contributions)",
    );
    const world = readFileSync(join(out, "world", "index.html"), "utf8");
    expect(world).toContain('See the <a href="/methodology/"');
    expect(world).toMatch(/id="octo-cat" data-rank="1"/);
    expect(world).toMatch(/id="zed" data-rank="2"/);
    expect(world).not.toContain("ghost");
    expect(world).not.toContain("farm-bot");
    expect(JSON.parse(readFileSync(join(out, "u", "farm-bot.world.json"), "utf8")).message).toBe(
      "World: unranked (public contributions)",
    );
    expect(existsSync(join(out, "u", "farm-bot.json"))).toBe(true);
    const country = readFileSync(join(out, "cote_divoire", "index.html"), "utf8");
    // No row carries a mark for automated commits: such accounts are in no ranking, so nothing is left to mark.
    expect(country).toContain('id="farm-bot"');
    expect(country).not.toContain("Likely automated");
    expect(country).not.toContain("cannot be checked");
    const all = readFileSync(join(out, "cote_divoire", "all", "index.html"), "utf8");
    const quietRow = all.slice(all.indexOf('id="quiet-farm"'));
    // The lock names its rule and the numbers behind it.
    expect(quietRow).toContain("95% private, cannot be checked (marked from 95%).");
    // The browser gets the numbers to put the message into the page's language.
    const ru = readFileSync(join(out, "ru", "cote_divoire", "all", "index.html"), "utf8");
    expect(ru).toMatch(/data-k="row.privateShare" data-n="95" data-v="[^"]*&quot;limit&quot;:95/);
    expect(existsSync(join(out, "u", "ghost.json"))).toBe(false);
    expect(existsSync(join(out, "u", "ghost.world.json"))).toBe(false);
  });

  it("links one stylesheet from every page, so a page switch never waits for another", () => {
    const sheets = new Set<string>();
    for (const page of documents()) {
      const links = [...readFileSync(page, "utf8").matchAll(/<link rel="stylesheet" href="([^"]+)"/g)];
      expect(links, page).toHaveLength(1);
      sheets.add(links[0]?.[1] ?? "");
    }
    expect(sheets.size).toBe(1);
  });

  it("starts the badge-link lookup inline on /find/, before the stylesheet and after every page switch, with the build's data", () => {
    const html = readFileSync(join(out, "find", "index.html"), "utf8");
    const script = html.indexOf(`<script data-astro-rerun>${embedded("find")}</script>`);
    expect(script).toBeGreaterThan(0);
    expect(script).toBeLessThan(html.indexOf('<link rel="stylesheet"'));
    const meta = html.match(/<meta name="find-data" content="([^"]*)"/)?.[1] ?? "";
    expect(html.indexOf('<meta name="find-data"')).toBeLessThan(script);
    const data = JSON.parse(meta.replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&amp;", "&"));
    expect(data.sizes).toEqual([10, 50, 100, 256, 512]);
    expect(data.steps).toEqual([100, 256, 512]);
    expect(data.slugs).toEqual({
      "Big Land": "big_land",
      "Congo (Kinshasa)": "congo_kinshasa",
      "Côte d'Ivoire": "cote_divoire",
      "Empty Land": "empty_land",
      "No Data": "no_data",
    });
    expect(html).not.toMatch(/find\.astro_astro_type_script/);
  });

  it("checks badge links and #login links with the same patterns as the collector", () => {
    const find = readFileSync("src/web/scripts/find.js", "utf8");
    expect(find).toContain(`const LOGIN = ${LOGIN};`);
    expect(find).toContain(`const SLUG = ${SLUG};`);
    expect(readFileSync("src/web/scripts/ranking.js", "utf8")).toContain(`const LOGIN = ${LOGIN};`);
  });

  it("puts the default size in the page and the larger ones in fragments, one per step", () => {
    const html = readFileSync(join(out, "big_land", "index.html"), "utf8");
    expect(html.match(/<tr id=/g)).toHaveLength(100);
    expect(html).toContain('data-more="/rows/big_land/public/"');
    expect(html).toContain('data-starts="100,256"');
    const step = (n: number) => readFileSync(join(out, "rows", "big_land", "public", String(n), "index.html"), "utf8");
    const ranks = (fragment: string) => [...fragment.matchAll(/data-rank="([0-9]+)"/g)].map((m) => Number(m[1]));
    expect(ranks(step(101))).toEqual(Array.from({ length: 156 }, (_, i) => 101 + i));
    expect(ranks(step(257))).toEqual(Array.from({ length: 44 }, (_, i) => 257 + i));
    for (const fragment of [step(101), step(257)]) {
      expect(fragment.trimStart().startsWith("<tr")).toBe(true);
      expect(fragment).not.toMatch(/<html|<head|<script/);
      expect(fragment).toContain('loading="lazy"');
    }
    // The first screen of rows loads its avatars at once, without waiting for layout; the rest when in view.
    expect(html.match(/loading="eager"/g)).toHaveLength(10);
    expect(html.match(/loading="lazy"/g)).toHaveLength(90);
    expect(existsSync(join(out, "rows", "big_land", "public", "11"))).toBe(false);
    expect(existsSync(join(out, "rows", "big_land", "public", "51"))).toBe(false);
    // A ranking that fits its default size has no fragments and fetches nothing.
    expect(existsSync(join(out, "rows", "cote_divoire"))).toBe(false);
    expect(readFileSync(join(out, "cote_divoire", "index.html"), "utf8")).not.toMatch(
      /data-more="|<meta name="ranking"/,
    );
    expect(readFileSync(join(out, "robots.txt"), "utf8")).toContain("Disallow: /rows/");
  });

  it("starts fetching the steps a size needs from <head>, before the stylesheet", () => {
    const html = readFileSync(join(out, "big_land", "index.html"), "utf8");
    const meta = html.indexOf('<meta name="ranking"');
    const script = html.indexOf(`<script data-astro-rerun>${embedded("ranking-early")}</script>`);
    expect(meta).toBeGreaterThan(0);
    expect(script).toBeGreaterThan(meta);
    expect(script).toBeLessThan(html.indexOf('<link rel="stylesheet"'));
  });

  it("runs the ranking script inline, right after the table, before the first paint and after every page switch", () => {
    const html = readFileSync(join(out, "cote_divoire", "index.html"), "utf8");
    const script = `</table><script data-astro-rerun>${embedded("ranking")}</script>`;
    expect(html).toContain(script);
    expect(html).not.toMatch(/RankingTable\.astro_astro_type_script/);
  });

  it("preloads every module a page imports, so none waits for another", () => {
    for (const page of files(out).filter((f) => f.endsWith(".html"))) {
      const html = readFileSync(page, "utf8");
      const listed = new Set(
        [...html.matchAll(/<(?:script type="module" src|link rel="modulepreload" href)="([^"]+)"/g)].map((m) => m[1]),
      );
      for (const src of listed) {
        const code = readFileSync(join(out, src ?? ""), "utf8");
        for (const [, dep] of code.matchAll(/(?:import|from) *["']([.][/][^"']+[.]js)["']/g)) {
          expect(listed, `${page}: ${dep}`).toContain(`/_astro/${dep?.slice(2)}`);
        }
      }
    }
  });

  it("keeps the CSP: every inline script is hashed", () => {
    for (const page of files(out).filter((f) => f.endsWith(".html"))) {
      const html = readFileSync(page, "utf8");
      const csp = html.match(/content-security-policy" content="([^"]*)"/i)?.[1] ?? "";
      for (const [, body] of html.matchAll(/<script(?![^>]*\bsrc=)(?![^>]*ld\+json)[^>]*>([\s\S]*?)<\/script>/g)) {
        const hash = `sha256-${createHash("sha256")
          .update(body ?? "")
          .digest("base64")}`;
        expect(csp, page).toContain(hash);
      }
    }
  });

  it("describes the pages for search: a descriptive home title, the world ranking as a dataset", () => {
    expect(readFileSync(join(out, "index.html"), "utf8")).toContain(
      "<title>Most active GitHub users by country</title>",
    );
    const world = readFileSync(join(out, "world", "index.html"), "utf8");
    const ld = JSON.parse(world.match(/<script type="application\/ld\+json">(.*?)<\/script>/)?.[1] ?? "{}");
    const [dataset, list] = ld["@graph"] ?? [];
    expect(dataset["@type"]).toBe("Dataset");
    expect(dataset.url).toBe("https://contributors.top/world/");
    expect(dataset.dateModified).toMatch(/^20[0-9]{2}-/);
    expect(list["@type"]).toBe("ItemList");
    expect(list.itemListElement[0].position).toBe(1);
  });

  it("offers search engines every tab of a country under its own address, in every language", () => {
    const page = (path: string) => readFileSync(join(out, path, "index.html"), "utf8");
    const site = "https://contributors.top";
    const escaped = (text: string) => text.replace(/[/.]/g, "[$&]");
    for (const lang of ["", "/ru"]) {
      for (const tab of ["", "all/", "commits/"]) {
        const path = `/big_land/${tab}`;
        const html = page(`${lang}${path}`);
        expect(html, path).not.toContain('name="robots"');
        // Its own canonical URL: a tab that named the main ranking would ask to be left out again.
        expect(html, path).toContain(`<link rel="canonical" href="${site}${lang}${path}">`);
        // The same tab in every language, and nothing else.
        const alternates = [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)];
        expect(alternates.length, path).toBeGreaterThan(15);
        for (const [, , href] of alternates)
          expect(href, path).toMatch(new RegExp(`^${escaped(site)}([/][a-z]{2})?${escaped(path)}$`));
        expect(html, path).toContain(`<link rel="alternate" hreflang="x-default" href="${site}${path}">`);
        expect(html, path).toContain(`<link rel="alternate" hreflang="ru" href="${site}/ru${path}">`);
        // The tabs are one click from each other for visitors and crawlers, with no nofollow on the way.
        for (const other of ["", "all/", "commits/"]) expect(html, path).toContain(`href="${lang}/big_land/${other}"`);
        expect(html, path).not.toContain("nofollow");
        expect(html, path).toContain('id="big-1"');
      }
    }
  });

  it("keeps structured data and the sitemap in step with what is offered to search engines", () => {
    const page = (path: string) => readFileSync(join(out, path, "index.html"), "utf8");
    const site = "https://contributors.top";
    const tabs = ["", "/ru"].flatMap((lang) => ["", "all/", "commits/"].map((tab) => `${lang}/big_land/${tab}`));
    // Structured data describes the country once, on its main ranking.
    expect(page("big_land")).toContain('"@type":"BreadcrumbList"');
    expect(tabs.filter((path) => page(path).includes("application/ld+json"))).toEqual(["/big_land/", "/ru/big_land/"]);
    // Pages with nothing to show stay out: a country still collecting data has no other tabs either.
    expect(page("no_data")).toContain('<meta name="robots" content="noindex, follow">');
    expect(existsSync(join(out, "no_data", "all"))).toBe(false);
    expect(readFileSync(join(out, "robots.txt"), "utf8")).not.toMatch(/Disallow:.*(all|commits)/);
    const sitemap = [...sitemaps().matchAll(/<loc>([^<]+)<[/]loc>/g)].map((m) => m[1]);
    expect(tabs.filter((path) => !sitemap.includes(`${site}${path}`))).toEqual([]);
    expect(sitemap.filter((loc) => loc?.includes("/no_data/"))).toEqual([]);
    expect(new Set(sitemap).size).toBe(sitemap.length);
  });

  it("keeps a country's description within what a search result shows, in every language", () => {
    const description = (file: string) =>
      readFileSync(file, "utf8")
        .match(/<meta name="description" content="([^"]*)"/)?.[1]
        ?.replaceAll(/&#?\w+;/g, "'") ?? "";
    // The main rankings: the pages search results show. Native separators: this runs on Windows too.
    const pages = documents().filter((f) => {
      const parts = f.split(sep);
      return parts.at(-1) === "index.html" && describedCountries.includes(parts.at(-2) ?? "");
    });
    expect(pages.length).toBe(describedCountries.length * languages);
    for (const file of pages) {
      const text = description(file);
      // Longer only where the sentence alone is (one wordy language, a long country name): then it names nobody.
      if ([...text].length > 155) expect(text, file).not.toMatch(/big-1|farm-bot|octo-cat/i);
    }
    const fitting = pages.filter((file) => [...description(file)].length <= 155);
    expect(fitting.length).toBeGreaterThanOrEqual(pages.length - 1);
    // The first three people and the day of the update, without its time.
    const english = description(join(out, "big_land", "index.html"));
    expect(english).toMatch(
      /^Top 300 developers in Big Land .*: big-1, big-2, big-3 and more[.] Updated \d+ \w+ 20\d\d[.]$/,
    );
    expect(english).not.toContain("UTC");
  });

  it("titles a ranking the way people search for it, without the site name after it", () => {
    const page = (path: string) => readFileSync(join(out, path, "index.html"), "utf8");
    expect(page("big_land")).toContain("<title>Top GitHub users in Big Land</title>");
    expect(page("big_land/commits")).toContain("<title>Top GitHub users in Big Land by commits</title>");
    expect(page("ru/big_land")).toContain("<title>Big Land: топ пользователей GitHub</title>");
    expect(page("world")).toContain("<title>Top GitHub users in the world</title>");
    // Only the window title changes: the headings stay as they are.
    expect(page("big_land")).toMatch(/<h1[^>]*>Big Land<[/]h1>/);
    expect(page("world")).toMatch(/<h1[^>]*>World<[/]h1>/);
    // No page puts the site name after its title.
    expect(page("badge")).toContain("<title>Get your contributors.top badge</title>");
    for (const file of documents()) expect(readFileSync(file, "utf8"), file).not.toMatch(/[|] contributors[.]top</);
    // A country still collecting is out of search results: it keeps the plain title.
    expect(page("no_data")).toContain("<title>Most active GitHub users in No Data</title>");
  });

  it("announces the move from the old address only on the badge page, in every language", () => {
    const old = documents().filter((file) => /contributor[.]top/.test(readFileSync(file, "utf8")));
    expect(old.length).toBeGreaterThan(1);
    for (const file of old) expect(file).toMatch(/[/]badge[/]index[.]html$/);
    expect(old).toHaveLength(documents().filter((file) => file.endsWith("/badge/index.html")).length);
  });

  it("states the rules of Methodology with the numbers the collector uses, in every language", () => {
    const en = readFileSync(join(out, "methodology", "index.html"), "utf8");
    expect(en).toContain("1,000 most-followed users");
    expect(en).toContain("95% or more of the contributions are private");
    expect(en).toContain("Public contributions are under 1% of the total");
    expect(en).toContain("20,000 commits or more, at least 50 times as many as pull requests, issues and reviews");
    expect(en).toContain("60% of them or more in one repository of their own with fewer than 10 stars");
    expect(en).toContain("50% of the commits or more go to someone else");
    expect(en).toContain("repository with 1,000 stars or more, or to any repository of an organization");
    const de = readFileSync(join(out, "de", "methodology", "index.html"), "utf8");
    expect(de).toContain("20.000 Commits oder mehr");
    for (const page of documents().filter((p) => p.includes("methodology"))) {
      const html = readFileSync(page, "utf8");
      // The article only: the inline scripts of every page contain "}}".
      expect(html.slice(html.indexOf("<article>"), html.indexOf("</article>")), page).not.toMatch(/[{][{]|[}][}]/);
    }
  });

  it("builds every page in every language and the row fragments once", () => {
    const html = readFileSync(join(out, "ru", "cote_divoire", "index.html"), "utf8");
    expect(html).toContain('<html lang="ru"');
    expect(html).toContain(new Intl.DisplayNames(["ru"], { type: "region" }).of("CI"));
    for (const path of ["ru/world", "ru/badge", "ru/methodology", "ru/privacy", "ru/big_land/all"]) {
      expect(existsSync(join(out, path, "index.html")), path).toBe(true);
    }
    expect(existsSync(join(out, "ru", "rows"))).toBe(false);
    expect(sitemaps()).toContain("<loc>https://contributors.top/ru/world/</loc>");
  });

  it("lists every tab of a country in the sitemap, each with the country's update time", () => {
    const sitemap = sitemaps();
    for (const tab of ["", "all/", "commits/"])
      expect(sitemap).toMatch(new RegExp(`<loc>https://contributors[.]top/ru/big_land/${tab}</loc><lastmod>20`));
  });

  it("splits the sitemap into English pages, translations and tabs, named in an index", () => {
    const locs = (name: string) =>
      [...readFileSync(join(out, name), "utf8").matchAll(/<loc>https:[/][/]contributors[.]top([^<]+)<[/]loc>/g)].map(
        ([, path]) => path ?? "",
      );
    expect(readFileSync(join(out, "sitemap.xml"), "utf8")).toContain("<sitemapindex ");
    expect(locs("sitemap.xml")).toEqual(["/sitemap-main.xml", "/sitemap-translations.xml", "/sitemap-tabs.xml"]);
    const isTab = (path: string) => /[/](?:all|commits)[/]$/.test(path);
    const isTranslated = (path: string) => /^[/][a-z]{2}[/]/.test(path);
    const main = locs("sitemap-main.xml");
    expect(main).toEqual(expect.arrayContaining(["/", "/world/", "/badge/", "/big_land/"]));
    expect(main.filter((path) => isTab(path) || isTranslated(path))).toEqual([]);
    const translations = locs("sitemap-translations.xml");
    expect(translations).toEqual(expect.arrayContaining(["/ru/", "/ru/big_land/"]));
    expect(translations.filter((path) => isTab(path) || !isTranslated(path))).toEqual([]);
    const tabs = locs("sitemap-tabs.xml");
    expect(tabs).toEqual(expect.arrayContaining(["/big_land/all/", "/ru/big_land/commits/"]));
    expect(tabs.filter((path) => !isTab(path))).toEqual([]);
  });

  it("links each page to itself in every language, and puts each in its own canonical URL", () => {
    const html = readFileSync(join(out, "ru", "cote_divoire", "index.html"), "utf8");
    expect(html).toContain('<link rel="canonical" href="https://contributors.top/ru/cote_divoire/">');
    expect(html).toContain('<link rel="alternate" hreflang="en" href="https://contributors.top/cote_divoire/">');
    expect(html).toContain('<link rel="alternate" hreflang="x-default" href="https://contributors.top/cote_divoire/">');
    // Pages kept out of search results name no other versions.
    expect(readFileSync(join(out, "ru", "find", "index.html"), "utf8")).not.toContain('rel="alternate"');
  });

  it("names every page with its trailing slash, wherever it points at one", () => {
    // GitHub Pages answers /badge with a redirect to /badge/. A link, canonical, hreflang, og:url, structured-data
    // URL or sitemap entry without the slash would send every visitor and crawler through it (#208).
    const isPage = (path: string) => !/[.][a-z0-9]+$/.test(path);
    const slashless = (text: string) =>
      [...text.matchAll(/(?:href="|https:[/][/]contributors[.]top)([/][^"<>\s?#]*)/g)]
        .map((m) => m[1] ?? "")
        .filter((path) => isPage(path) && !path.endsWith("/"));
    const pages = files(out).filter((f) => f.endsWith(".html"));
    expect(pages.length).toBeGreaterThan(100);
    for (const file of pages) expect(slashless(readFileSync(file, "utf8")), file).toEqual([]);
    expect(slashless(sitemaps())).toEqual([]);
    expect(slashless('<a href="/badge">')).toEqual(["/badge"]);
    expect(slashless("https://contributors.top/ru/world")).toEqual(["/ru/world"]);
  });

  it("colors the browser's bar like the page in either theme, whatever the system prefers", () => {
    const css = readFileSync(files(out).find((f) => f.endsWith(".css")) as string, "utf8");
    // --bg of the light theme, then of the dark one, as the minifier writes them ("#fff").
    const long = (hex = "") => (hex.length === 4 ? hex.replace(/[0-9a-f]/gi, "$&$&") : hex);
    const [light, dark] = [...css.matchAll(/--bg:\s*(#[0-9a-f]{3,6})/gi)].map((m) => long(m[1]));
    expect([light, dark]).toEqual(["#ffffff", "#0d1117"]);
    for (const page of documents()) {
      const metas = readFileSync(page, "utf8").match(/<meta name="theme-color"[^>]*>/g);
      expect(metas, page).toEqual([
        `<meta name="theme-color" content="${light}" data-light="${light}" data-dark="${dark}">`,
      ]);
    }
  });

  it("has no form on the badge page: Enter in the login field would submit it and lose the choices", () => {
    const badge = readFileSync(join(out, "badge", "index.html"), "utf8");
    expect(badge).toMatch(/<input[^>]* id="login"/);
    expect(badge).not.toContain("<form");
  });

  it("names its controls by what they show and announces the result of a lookup", () => {
    const tag = (html: string, start: string) =>
      html.slice(html.indexOf(start), html.indexOf(">", html.indexOf(start)));
    for (const [dir, shown] of [
      ["", "Light"],
      ["ru", "Светлая"],
    ] as const) {
      const html = readFileSync(join(out, dir, "index.html"), "utf8");
      // The theme switch shows a word: its name starts with it (WCAG 2.5.3, Label in Name).
      const theme = tag(html, '<button type="button" class="theme');
      expect(theme).toContain(`data-light="${shown}"`);
      expect(theme).toContain(`aria-label="${shown}: `);
      // The star link is named by its own text, with no other name over it.
      const stars = html.slice(
        html.indexOf('<a class="stars"'),
        html.indexOf("</a>", html.indexOf('<a class="stars"')),
      );
      expect(stars).not.toContain("aria-label");
      expect(stars).toMatch(/<span class="label"[^>]*>[^<]+<\/span>/);
    }
    // The language switch shows the language's name, or on phones its code: its name holds both.
    const home = readFileSync(join(out, "ru", "index.html"), "utf8");
    expect(home).toContain('<summary aria-label="Язык: Русский, RU"');
    // The lookup page replaces its text when it finds nobody: a status, so the change is read out.
    const find = readFileSync(join(out, "find", "index.html"), "utf8");
    expect(tag(find, '<p id="status"')).toContain('role="status"');
    // A label on a plain <span> names nothing either: each number of a row is an image with its message as the name.
    for (const path of [
      ["cote_divoire", "all"],
      ["rows", "big_land", "public", "101"],
    ]) {
      const tips = readFileSync(join(out, ...path, "index.html"), "utf8").match(/<span[^>]* aria-label=[^>]*>/g) ?? [];
      expect(tips.length, path.join("/")).toBeGreaterThan(0);
      expect(tips.filter((t) => !t.includes('role="img"'))).toEqual([]);
    }
    // A label on a plain <div> names nothing: the example badges are a group.
    const badge = readFileSync(join(out, "badge", "index.html"), "utf8");
    expect(tag(badge, '<div class="examples"')).toMatch(/role="group"[^>]* aria-label="Examples"/);
  });

  it("translates the first rows on the page and hands the browser what it needs for the rest", () => {
    const html = readFileSync(join(out, "ru", "big_land", "index.html"), "utf8");
    expect(html).toMatch(/aria-label="1 публичный коммит"/);
    const words = JSON.parse((html.match(/data-i18n="([^"]*)"/)?.[1] ?? "{}").replaceAll("&quot;", '"'));
    expect(words.locale).toBe("ru");
    expect(Object.keys(words.messages)).toContain("row.commits");
    // Fragments are the same for every language: English, with the raw numbers for ranking.js.
    const fragment = readFileSync(join(out, "rows", "big_land", "public", "101", "index.html"), "utf8");
    expect(fragment).toMatch(/data-k="row.commits" data-n="1"/);
    expect(readFileSync(join(out, "big_land", "index.html"), "utf8")).not.toContain("data-i18n=");
  });
});
