// Adds one hash to the encrypted opt-out list and starts an update, so the next collection purges that person.
// The hash is the only input: workflow inputs are public, so a login or a numeric ID must never be passed here.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { appBotIdentity, installationToken } from "../collector/app-token.ts";
import { loadConfig } from "../collector/config.ts";
import { decryptHashes, encryptHashes, LIST_FILE } from "../collector/optout-list.ts";
import { workflowApi } from "../collector/workflow.ts";
import { BranchStore } from "./branch-store.ts";

const HASH = /^[0-9a-f]{64}$/;
const env = process.env;

const hash = env["OPTOUT_HASH"] ?? "";
if (!HASH.test(hash)) throw new Error("OPTOUT_HASH must be a 64-character lowercase hex hash");

const key = env["OPTOUT_KEY"] ?? "";
if (key.length < 32) throw new Error("OPTOUT_KEY must be set (at least 32 characters)");

const appId = env["COLLECTOR_APP_ID"] ?? "";
const privateKey = env["COLLECTOR_APP_KEY"] ?? "";
if (!appId || !privateKey) throw new Error("COLLECTOR_APP_ID and COLLECTOR_APP_KEY must be set");
// git and every other child process inherit the environment; the App key and opt-out key stay here.
delete env["COLLECTOR_APP_KEY"];
delete env["OPTOUT_KEY"];

const repo = loadConfig().site.repo;
const token = installationToken({ appId, privateKey, repo });
const identity = await appBotIdentity({ appId, privateKey }, token);
const store = new BranchStore(env["OPTOUT_DIR"] ?? "../.optout", "optout", repo, token, identity);
await store.prepare();

const file = join(store.dir, LIST_FILE);
/** Missing means the first opt-out; a damaged file stops the run instead of publishing an empty list. */
function readList(): string | null {
  try {
    return readFileSync(file, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}
const write = (hashes: ReadonlySet<string>) => writeFileSync(file, encryptHashes(hashes, key));

/** Re-reads the list after a rejected push and adds the one hash on top: hashes the collector added meanwhile survive. */
function writeWithHash(): void {
  const text = readList();
  const hashes = text === null ? new Set<string>() : decryptHashes(text, key);
  hashes.add(hash);
  write(hashes);
}

writeWithHash();

const message = "optout: manual removal";
await store.commit(message);
await store.push(writeWithHash, message);
await store.squash(`optout: snapshot ${new Date().toISOString()}`, null, false);

try {
  await workflowApi(repo, token, "update.yml", "dispatches");
  console.log("opt-out hash added; update started");
} catch (e) {
  // The hash is safe on the optout branch; the next scheduled run still applies it.
  console.log(`opt-out hash added; update dispatch failed: ${e instanceof Error ? e.message : String(e)}`);
}
