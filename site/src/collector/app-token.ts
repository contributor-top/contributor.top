import { createSign } from "node:crypto";
import { AuthError, type Clock, type FetchLike, systemClock } from "./github.ts";

const API = "https://api.github.com";
/** Installation tokens live one hour; a run lasts up to five, so refresh well before expiry. */
const REFRESH_BEFORE_MS = 10 * 60_000;

const b64url = (s: string) => Buffer.from(s).toString("base64url");

/** A GitHub App JWT (RS256), valid for 9 minutes, backdated a minute for clock drift. */
export function appJwt(appId: string, privateKey: string, nowMs: number): string {
  const now = Math.floor(nowMs / 1000);
  const unsigned = `${b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64url(
    JSON.stringify({ iat: now - 60, exp: now + 540, iss: appId }),
  )}`;
  return `${unsigned}.${createSign("RSA-SHA256").update(unsigned).sign(privateKey, "base64url")}`;
}

type AppAuth = { appId: string; privateKey: string; fetch?: FetchLike; clock?: Clock };

const ATTEMPTS = 4;

/**
 * One REST call. Network errors and 5xx are retried (a token refresh in hour three must not end the run);
 * 401/403/404 mean wrong key, App or installation and fail at once as AuthError.
 */
const requestInit = (method: string, bearer: string | null, body: unknown) => ({
  method,
  headers: {
    ...(bearer === null ? {} : { Authorization: `Bearer ${bearer}` }),
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "contributors.top-collector",
    ...(body === undefined ? {} : { "Content-Type": "application/json" }),
  },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

/** The JSON object of a successful reply, or null when the body did not arrive whole. */
function parseReply<T>(text: string): T | null {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null ? (value as T) : null;
  } catch {
    return null;
  }
}

/** One attempt: the reply, or what went wrong ("502", "network error"). 401/403/404 throw. */
async function attempt<T>(fetchFn: FetchLike, url: string, init: ReturnType<typeof requestInit>, what: string) {
  const response = await fetchFn(url, init).catch(() => null);
  if (!response) return { problem: "network error" };
  if ([401, 403, 404].includes(response.status)) {
    throw new AuthError(`GitHub App authentication failed: ${what} → ${response.status}`);
  }
  if (response.status >= 300) return { problem: String(response.status) };
  // The connection can also drop while the body arrives, leaving none or half of one: a network error like any other.
  const reply = parseReply<T>(await response.text().catch(() => ""));
  return reply ? { reply } : { problem: "network error" };
}

async function rest<T>(auth: AppAuth, method: string, path: string, bearer: string | null, body?: unknown): Promise<T> {
  const fetchFn: FetchLike = auth.fetch ?? ((url, init) => fetch(url, init));
  const clock = auth.clock ?? systemClock;
  const init = requestInit(method, bearer, body);
  let problem = "";
  for (let n = 0; n < ATTEMPTS; n++) {
    if (n > 0) await clock.sleep(5000 * 2 ** (n - 1));
    const result = await attempt<T>(fetchFn, `${API}${path}`, init, `${method} ${path}`);
    if ("reply" in result) return result.reply;
    problem = result.problem;
  }
  throw new Error(`GitHub App API unavailable: ${method} ${path} → ${problem}`);
}

const TOKEN_PERMISSIONS = { contents: "write", actions: "write" } as const;

/**
 * Token source for one repository, from the App's ID and private key: finds the installation,
 * issues a token limited to that repository and re-issues it before it expires. The token is also limited to the
 * two permissions the collector uses (pushing the data branches, dispatching the deploy), so it stays that narrow
 * even if the App is later granted more.
 */
export function installationToken(auth: AppAuth & { repo: string }): () => Promise<string> {
  const clock = auth.clock ?? systemClock;
  const [, name] = auth.repo.split("/");
  let cached: { token: string; expiresAt: number } | null = null;
  return async () => {
    if (cached && cached.expiresAt - clock.now() > REFRESH_BEFORE_MS) return cached.token;
    const jwt = appJwt(auth.appId, auth.privateKey, clock.now());
    const { id } = await rest<{ id: number }>(auth, "GET", `/repos/${auth.repo}/installation`, jwt);
    const issued = await rest<{ token: string; expires_at: string }>(
      auth,
      "POST",
      `/app/installations/${id}/access_tokens`,
      jwt,
      { repositories: [name], permissions: TOKEN_PERMISSIONS },
    );
    cached = { token: issued.token, expiresAt: Date.parse(issued.expires_at) };
    return issued.token;
  };
}

/**
 * The App's bot identity for commits: "<slug>[bot]" and its noreply address. The user lookup does not accept the
 * App JWT, and without a token it shares the runner IP's limit of 60 an hour with other jobs (#178), so it uses
 * the installation token.
 */
export async function appBotIdentity(
  auth: AppAuth,
  token: () => Promise<string>,
): Promise<{ name: string; email: string }> {
  const clock = auth.clock ?? systemClock;
  const { slug } = await rest<{ slug: string }>(auth, "GET", "/app", appJwt(auth.appId, auth.privateKey, clock.now()));
  const name = `${slug}[bot]`;
  const { id } = await rest<{ id: number }>(auth, "GET", `/users/${encodeURIComponent(name)}`, await token());
  return { name, email: `${id}+${name}@users.noreply.github.com` };
}
