// Integration: real git commands against a temporary bare repository, no network.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { BranchStore } from "../src/scripts/branch-store.ts";

// A git hook run from a worktree (our pre-push runs these tests) exports GIT_DIR, which wins over `-C`:
// the commands below would change the developer's own repository instead of the temporary ones.
const repositoryVariables = execFileSync("git", ["rev-parse", "--local-env-vars"], { encoding: "utf8" });
for (const name of repositoryVariables.trim().split("\n")) delete process.env[name];

const roots: string[] = [];
const identity = { name: "Branch Test", email: "branch@example.test" };

function setup() {
  const root = mkdtempSync(join(tmpdir(), "ct-branch-"));
  roots.push(root);
  const bare = join(root, "origin.git");
  execFileSync("git", ["init", "--bare", "-q", bare]);
  const remote = pathToFileURL(bare).href;
  const store = (name = "work") => new BranchStore(join(root, name), "data", "owner/repo", null, identity, remote);
  return { bare, store };
}

const git = (cwd: string, args: string[]) => execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8" }).trim();
const show = (bare: string, ref: string, file: string) => git(bare, ["show", `${ref}:${file}`]);
const write = (store: BranchStore, text: string) => writeFileSync(join(store.dir, "file.txt"), `${text}\n`);

afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

describe("BranchStore", { timeout: 30_000 }, () => {
  it("publishes a new branch, squashes it and keeps the previous snapshot", async () => {
    const { bare, store } = setup();
    const first = store();
    await first.prepare();
    write(first, "one");
    expect(await first.commit("one")).toBe(true);
    await first.push(() => write(first, "one"), "one");
    expect(show(bare, "data", "file.txt")).toBe("one");
    expect(await first.commit("nothing changed")).toBe(false);

    // The first run starts from an orphan: there is no earlier snapshot to keep.
    await first.squash("snapshot 1", "data-prev", true);
    expect(show(bare, "data-prev", "file.txt")).toBe("one");

    const second = store();
    await second.prepare();
    write(second, "two");
    await second.commit("two");
    await second.push(() => write(second, "two"), "two");
    await second.squash("snapshot 2", "data-prev", true);
    expect(show(bare, "data", "file.txt")).toBe("two");
    expect(show(bare, "data-prev", "file.txt")).toBe("one");
  });

  it("recovers a rejected push by resetting and rewriting this run's changes", async () => {
    const { bare, store } = setup();
    const first = store("first");
    const second = store("second");
    await first.prepare();
    await second.prepare(); // also an orphan: the first push will race it

    write(first, "first");
    await first.commit("first");
    await first.push(() => write(first, "first"), "first");

    write(second, "second");
    await second.commit("second");
    await second.push(() => write(second, "second"), "second");
    expect(show(bare, "data", "file.txt")).toBe("second");
  });

  it("lets a rewrite re-read the branch after a rejected push", async () => {
    const { bare, store } = setup();
    const first = store("first");
    const second = store("second");
    await first.prepare();
    await second.prepare(); // an orphan too: its push will race the first one

    write(first, "one");
    await first.commit("one");
    await first.push(() => write(first, "one"), "one");

    write(second, "two");
    await second.commit("two");
    await second.push(() => {
      // After the reset the working copy is GitHub's version: read it and merge, don't overwrite it.
      const current = readFileSync(join(second.dir, "file.txt"), "utf8").trim();
      write(second, `${current}+two`);
    }, "two");
    expect(show(bare, "data", "file.txt")).toBe("one+two");
  });

  it("restores the branch from another snapshot and can drop the older one", async () => {
    const { bare, store } = setup();
    const first = store("first");
    await first.prepare();
    write(first, "one");
    await first.commit("one");
    await first.push(() => write(first, "one"), "one");
    await first.squash("snapshot 1", "data-prev", true);

    const second = store("second");
    await second.prepare();
    write(second, "two");
    await second.commit("two");
    await second.push(() => write(second, "two"), "two");
    await second.squash("snapshot 2", "data-prev", true);

    const restore = store("restore");
    await restore.prepare();
    await restore.restoreFrom("data-prev", "restore one");
    expect(show(bare, "data", "file.txt")).toBe("one");
    // A fresh commit, not the old data-prev SHA: Pages must see a deployment name it has not used.
    expect(git(bare, ["rev-parse", "data"])).not.toBe(git(bare, ["rev-parse", "data-prev"]));

    const third = store("third");
    await third.prepare();
    write(third, "three");
    await third.commit("three");
    await third.push(() => write(third, "three"), "three");
    await third.squash("snapshot 3", "data-prev", false);
    expect(show(bare, "data-prev", "file.txt")).toBe("three");
  });

  it("tells whether two branches hold the same tree", async () => {
    const { store } = setup();
    const first = store();
    await first.prepare();
    write(first, "one");
    await first.commit("one");
    await first.push(() => write(first, "one"), "one");
    expect(await first.sameTree("data", "missing")).toBe(false);
    expect(await first.sameTree("data", "data")).toBe(true);
    await first.squash("snapshot 1", "data-prev", true);
    // The first snapshot has no earlier one to keep: data-prev is data.
    expect(await first.sameTree("data", "data-prev")).toBe(true);

    const second = store("second");
    await second.prepare();
    write(second, "two");
    await second.commit("two");
    await second.push(() => write(second, "two"), "two");
    await second.squash("snapshot 2", "data-prev", true);
    expect(await second.sameTree("data", "data-prev")).toBe(false);
  });

  it("stops instead of starting from nothing when the remote cannot be read", async () => {
    const root = mkdtempSync(join(tmpdir(), "ct-branch-"));
    roots.push(root);
    const store = new BranchStore(
      join(root, "work"),
      "data",
      "owner/repo",
      null,
      identity,
      pathToFileURL(join(root, "missing.git")).href,
    );
    await expect(store.prepare()).rejects.toThrow(/cannot read the data branch/);
  });

  it("keeps the working copy readable after a squash", async () => {
    const { store } = setup();
    const first = store();
    await first.prepare();
    write(first, "one");
    await first.commit("one");
    await first.push(() => write(first, "one"), "one");
    await first.squash("snapshot 1", "data-prev", true);
    expect(readFileSync(join(first.dir, "file.txt"), "utf8")).toBe("one\n");
  });
});
