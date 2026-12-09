// Rolls the data branch back to a previous snapshot (data-prev by default), then starts a deploy.
// Destructive by design: the workflow asks for an explicit confirmation before it calls this script.
import { appBotIdentity, installationToken } from "../collector/app-token.ts";
import { loadConfig } from "../collector/config.ts";
import { workflowApi } from "../collector/workflow.ts";
import { BranchStore } from "./branch-store.ts";

const env = process.env;
if (env["CONFIRM"] !== "restore") throw new Error("set CONFIRM=restore to replace the data branch");

const appId = env["COLLECTOR_APP_ID"] ?? "";
const privateKey = env["COLLECTOR_APP_KEY"] ?? "";
if (!appId || !privateKey) throw new Error("COLLECTOR_APP_ID and COLLECTOR_APP_KEY must be set");
// git and every other child process inherit the environment; the App key stays here.
delete env["COLLECTOR_APP_KEY"];

const repo = loadConfig().site.repo;
const token = installationToken({ appId, privateKey, repo });
const identity = await appBotIdentity({ appId, privateKey }, token);
const store = new BranchStore(env["DATA_DIR"] ?? "../.data", "data", repo, token, identity);
await store.prepare();

const from = env["RESTORE_FROM"] ?? "data-prev";
if (await store.sameTree("data", from)) {
  // A no-op here usually means data-prev was never refreshed; fail instead of starting a pointless deploy.
  console.error(`${from} has the same content as data; nothing to restore.`);
  process.exitCode = 1;
} else {
  await store.restoreFrom(from, `data: restore from ${from}`);

  try {
    await workflowApi(repo, token, "deploy.yml", "dispatches");
    console.log(`data restored from ${from}; deploy started`);
  } catch (e) {
    console.log(`data restored from ${from}; deploy dispatch failed: ${e instanceof Error ? e.message : String(e)}`);
  }
}
