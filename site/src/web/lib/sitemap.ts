import { DEFAULT_LANG, LANGS, prefixOf } from "../i18n/index.ts";
import { collected, SITE, TABS, tabHref, updates } from "./site.ts";

type Page = { loc: string; lastmod?: string | undefined };

const newest = updates.at(-1);
const others = LANGS.filter((lang) => lang !== DEFAULT_LANG);

// "Collecting" pages are thin; a country joins the sitemap once it has data, with all three tabs: each is indexable
// (#247). Country pages carry their own update time as lastmod.
const rankings = (tabs: typeof TABS): Page[] =>
  collected.flatMap(({ slug, data }) => tabs.map((tab) => ({ loc: tabHref(slug, tab), lastmod: data.updatedAt })));

const main: Page[] = [
  { loc: "/", lastmod: newest },
  { loc: "/world/", lastmod: newest },
  { loc: "/badge/" },
  { loc: "/methodology/" },
  { loc: "/privacy/" },
  ...rankings(["public"]),
];

const inLanguages = (langs: readonly (typeof LANGS)[number][], pages: Page[]): Page[] =>
  langs.flatMap((lang) => pages.map(({ loc, lastmod }) => ({ loc: `${prefixOf(lang)}${loc}`, lastmod })));

/**
 * All indexable pages, in every language, in three files: Search Console counts indexed pages per file, so it shows
 * which kind of page Google leaves out. The pages name their other languages themselves (hreflang in <head>), so the
 * sitemaps only list them.
 */
export const SITEMAPS: Record<string, Page[]> = {
  main: inLanguages([DEFAULT_LANG], main),
  translations: inLanguages(others, main),
  tabs: inLanguages(LANGS, rankings(TABS.filter((tab) => tab !== "public"))),
};

const xml = (root: string, item: string, entries: Page[]) =>
  new Response(
    `<?xml version="1.0" encoding="UTF-8"?><${root} xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries
      .map(
        ({ loc, lastmod }) =>
          `<${item}><loc>${SITE}${loc}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}</${item}>`,
      )
      .join("")}</${root}>`,
    { headers: { "Content-Type": "application/xml; charset=utf-8" } },
  );

export const sitemap = (pages: Page[]): Response => xml("urlset", "url", pages);
export const sitemapIndex = (files: Page[]): Response => xml("sitemapindex", "sitemap", files);
