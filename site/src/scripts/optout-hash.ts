// Local helper for a manual removal request: prints the HMAC of a login's GitHub ID and nothing else.
// The workflow input is public, so the login and the numeric ID never leave this machine.
import { execFileSync } from "node:child_process";
import { optoutHash } from "../collector/optout.ts";
import { LOGIN } from "../collector/patterns.ts";

const login = process.argv[2] ?? "";
if (!LOGIN.test(login)) throw new Error("usage: npm run optout:hash -- <login>");

const key = process.env["OPTOUT_KEY"] ?? "";
if (key.length < 32) throw new Error("OPTOUT_KEY must be set (at least 32 characters)");
// The token lookup below may run gh; no child process needs the opt-out key.
delete process.env["OPTOUT_KEY"];

const token = process.env["GITHUB_TOKEN"] || execFileSync("gh", ["auth", "token"], { encoding: "utf8" }).trim();
const response = await fetch(`https://api.github.com/users/${encodeURIComponent(login)}`, {
  headers: {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "contributors.top-collector",
  },
});
if (!response.ok) throw new Error(`GitHub user lookup failed (${response.status})`);

const body = (await response.json()) as { id?: unknown };
const id = body.id;
if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) {
  throw new Error("GitHub returned no account ID");
}
console.log(optoutHash(id, key));
