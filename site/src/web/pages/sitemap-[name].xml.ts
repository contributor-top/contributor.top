import type { APIRoute, GetStaticPaths } from "astro";
import { SITEMAPS, sitemap } from "../lib/sitemap.ts";

export const getStaticPaths = (() =>
  Object.keys(SITEMAPS).map((name) => ({ params: { name } }))) satisfies GetStaticPaths;

export const GET: APIRoute = ({ params }) => sitemap(SITEMAPS[params["name"] ?? ""] ?? []);
