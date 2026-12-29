import type { APIRoute } from "astro";
import { updates } from "../lib/site.ts";
import { SITEMAPS, sitemapIndex } from "../lib/sitemap.ts";

/** The index of the sitemaps: the one address that robots.txt and search engines are given. */
export const GET: APIRoute = () =>
  sitemapIndex(Object.keys(SITEMAPS).map((name) => ({ loc: `/sitemap-${name}.xml`, lastmod: updates.at(-1) })));
