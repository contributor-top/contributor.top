// The status check: opt-outs of people already published, without collecting their country again.
// A country's own collection reads every candidate's status; a country that keeps failing never does, so the
// people it still shows are checked here at the start of every run.
import type { CountryData } from "./country-data.ts";
import { STATUS_BATCH, statusSchema } from "./details.ts";
import { ApiError, type GitHubGraphQL, RATE_LIMIT } from "./github.ts";
import { decide } from "./optout.ts";

export type Published = { readonly id: number; readonly login: string };

/** People checked per run at most: about 100 requests, a few minutes, so a long outage cannot eat the run. */
export const MAX_CHECKED = 5000;

/**
 * Everyone published in these countries (oldest country first), once each, at most `max`. Fictional fixture
 * rows (id ≤ 0) and people already on the opt-out list are left out.
 */
export function publishedPeople(
  countries: readonly CountryData[],
  skip: (id: number) => boolean,
  max = MAX_CHECKED,
): Published[] {
  const seen = new Map<number, Published>();
  for (const country of countries) {
    for (const row of Object.values(country.tabs).flat()) {
      if (seen.size >= max) return [...seen.values()];
      if (row.id > 0 && !seen.has(row.id) && !skip(row.id)) seen.set(row.id, { id: row.id, login: row.login });
    }
  }
  return [...seen.values()];
}

/**
 * After this many failed requests in a row GitHub is down, and after one it refused (a rate limit, waited out several
 * times by then) it wants none: the rest waits for the next run instead of eating this one.
 */
const MAX_FAILED_IN_A_ROW = 3;

export type StatusCheck = {
  /** IDs of the people whose status now opts out. */
  readonly optedOut: number[];
  /** People whose status could not be read; the next run checks them again. */
  readonly unread: number;
};

type Phrases = { readonly optout: string; readonly optin: string };

/** One request's worth of people; `failed` is the error's HTTP status when GitHub gave no answer at all, else null. */
async function checkBatch(
  client: GitHubGraphQL,
  batch: readonly Published[],
  phrases: Phrases,
): Promise<StatusCheck & { readonly failed: number | null }> {
  // Logins go in as variables, never into the query text.
  const query = `query(${batch.map((_, j) => `$l${j}: String!`).join(", ")}) {
      ${batch.map((_, j) => `u${j}: user(login: $l${j}) { databaseId status { message } }`).join("\n      ")}
      ${RATE_LIMIT}
    }`;
  const variables = Object.fromEntries(batch.map((p, j) => [`l${j}`, p.login]));
  const reply = await client.query<Record<string, unknown>>(query, variables).catch((e: unknown) => {
    if (e instanceof ApiError) return e;
    throw e;
  });
  if (reply instanceof ApiError) return { optedOut: [], unread: batch.length, failed: reply.status };
  const { data, errors } = reply;
  if (data === null) return { optedOut: [], unread: batch.length, failed: 200 };
  const users = batch.map((person, j) => ({ person, user: statusSchema.safeParse(data[`u${j}`]) }));
  const optedOut = users
    .filter(({ person, user }) => user.success && user.data.databaseId === person.id)
    .filter(({ user }) => decide(user.data?.status?.message, phrases.optout, phrases.optin) === "opt-out")
    .map(({ person }) => person.id);
  // An unknown login comes back as null with a NOT_FOUND error: expected. Any other error can hide a status behind
  // the same null.
  const complete = errors.every((e) => e.type === "NOT_FOUND");
  return { optedOut, unread: complete ? 0 : users.filter(({ user }) => !user.success).length, failed: null };
}

/**
 * The people whose status now opts out. Looked up by login, the only handle the published data keeps; a
 * login that now belongs to someone else (renamed, then taken) does not match the ID and is ignored, as is a
 * login that no longer exists. Their country's next collection reads them by ID anyway. A request that fails is
 * passed over and its people counted: it must not hide the opt-outs in the others.
 */
export async function optedOutByStatus(
  client: GitHubGraphQL,
  people: readonly Published[],
  phrases: Phrases,
): Promise<StatusCheck> {
  const optedOut: number[] = [];
  let unread = 0;
  let failedInARow = 0;
  for (let i = 0; i < people.length; i += STATUS_BATCH) {
    if (failedInARow >= MAX_FAILED_IN_A_ROW) return { optedOut, unread: unread + people.length - i };
    const batch = await checkBatch(client, people.slice(i, i + STATUS_BATCH), phrases);
    optedOut.push(...batch.optedOut);
    unread += batch.unread;
    if (batch.failed === null) failedInARow = 0;
    else failedInARow += batch.failed === 403 || batch.failed === 429 ? MAX_FAILED_IN_A_ROW : 1;
  }
  return { optedOut, unread };
}
