import {
  createOmega,
  createProviderFromModel,
  type AgentWorkflow
} from "@future-agi/omega-core";
import workflowJson from "../omega.workflow.json" with { type: "json" };
import { randomUUID } from "node:crypto";
import { mysteryClubTools, logMessage } from "../tools.js";

const MODEL = "google:gemini-3.5-flash-lite";

async function main() {
  const workflow = workflowJson as AgentWorkflow;
  const app = createOmega({
    providers: [createProviderFromModel(MODEL)],
    tools: mysteryClubTools,
    maxTurns: 4
  });

  const input = {
    owner: process.env.GITHUB_OWNER || "mystery-club",
    repo: process.env.GITHUB_REPO || "github-issue-detective",
    issueNumber: Number(process.env.GITHUB_ISSUE_NUMBER || "1"),
    runId: randomUUID(),
    objective: "Investigate this GitHub issue. Use the assigned tool, preserve the repository and issue identifiers, and pass findings to the next specialist."
  };

  logMessage("INFO", "Starting native Omega graph workflow", {
    workflowId: workflow.id,
    model: MODEL,
    repository: input.owner + "/" + input.repo,
    issueNumber: input.issueNumber,
    runId: input.runId
  });

  const result = await app.runWorkflow(workflow, input, {
    maxSupersteps: 12
  });

  logMessage("INFO", "Native Omega graph workflow finished", {
    status: result.status,
    steps: result.steps.map((step) => ({
      nodeId: step.nodeId,
      status: step.status
    }))
  });

  console.log(JSON.stringify({
    status: result.status,
    output: result.output,
    steps: result.steps.map((step) => ({
      nodeId: step.nodeId,
      status: step.status,
      output: step.output
    })),
    checkpointCount: result.checkpoints.length
  }, null, 2));

  if (result.status === "failed") process.exitCode = 1;
}

main().catch((error) => {
  logMessage("ERROR", "Native Omega graph workflow crashed", {
    message: error instanceof Error ? error.message : String(error)
  });
  process.exitCode = 1;
});
