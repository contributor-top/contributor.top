/**
 * Where the language menu leads from an address: the same page under `to` ("" or "/ru"), with the query and the hash,
 * which hold what the visitor has open (the size, the linked row, the badge, the login to look up). `from` is the
 * prefix of the page's own language. The path never starts with two slashes, which would make the link leave the site.
 */
export function languageLink(
  { pathname, search, hash }: Pick<Location, "pathname" | "search" | "hash">,
  from: string,
  to: string,
): string {
  return `${to}/${pathname.slice(from.length).replace(/^\/+/, "")}${search}${hash}`;
}
