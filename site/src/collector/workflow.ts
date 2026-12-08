// One call to a workflow's Actions API. Kept here so the collector and the maintenance scripts share it.

export type Workflow = "deploy.yml" | "update.yml" | "optout-manual.yml" | "restore-data.yml";

/** Starts a workflow on main, or enables its schedule. A non-204 answer is an error for the caller to handle. */
export async function workflowApi(
  repo: string,
  token: () => Promise<string>,
  workflow: Workflow,
  action: "dispatches" | "enable",
): Promise<void> {
  const response = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/${workflow}/${action}`, {
    method: action === "dispatches" ? "POST" : "PUT",
    headers: {
      Authorization: `Bearer ${await token()}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    ...(action === "dispatches" ? { body: JSON.stringify({ ref: "main" }) } : {}),
  });
  if (response.status !== 204) throw new Error(`returned ${response.status}`);
}
