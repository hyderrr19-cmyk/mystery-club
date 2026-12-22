import {
  createOmega,
  createProviderFromModel,
  type AgentWorkflow
} from "@future-agi/omega-core";
import workflowJson from "../omega.workflow.json" with { type: "json" };
import { randomUUID } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { mysteryClubTools, logMessage } from "../tools.js";

const MODEL = "google:gemini-3.5-flash-lite";
const STATE_FILE = path.join(".omega", "native-workflow-run.json");

async function main() {
  const workflow = workflowJson as AgentWorkflow;

  const app = createOmega({
    providers: [createProviderFromModel(MODEL)],
    tools: mysteryClubTools,
    maxTurns: 4
  });

  if (process.env.RUN_MODE === "resume") {
    if (!fs.existsSync(STATE_FILE)) {
      throw new Error("No saved native workflow checkpoint found.");
    }

    const saved = JSON.parse(fs.readFileSync(STATE_FILE, "utf-8"));

    logMessage("INFO", "Restarting native Omega workflow from checkpoint", {
      workflowId: workflow.id,
      runId: saved.runId,
      checkpointPhase: saved.checkpoint.phase,
      completedNodes: saved.checkpoint.completedNodeIds
    });

    const result = await app.resumeWorkflow(
      workflow,
      saved.input,
      {
        checkpoint: saved.checkpoint,
        previousSteps: saved.previousSteps,
        previousCheckpoints: saved.previousCheckpoints,
        runId: saved.runId
      }
    );

    logMessage("INFO", "Native Omega workflow resumed", {
      status: result.status,
      steps: result.steps.map(step => ({
        nodeId: step.nodeId,
        status: step.status
      }))
    });

    console.log(JSON.stringify({
      status: result.status,
      output: result.output,
      steps: result.steps.map(step => ({
        nodeId: step.nodeId,
        status: step.status
      })),
      checkpointCount: result.checkpoints.length
    }, null, 2));

    if (result.status === "failed") process.exitCode = 1;
    return;
  }

  const input = {
    owner: process.env.GITHUB_OWNER || "mystery-club",
    repo: process.env.GITHUB_REPO || "github-issue-detective",
    issueNumber: Number(process.env.GITHUB_ISSUE_NUMBER || "1"),
    runId: randomUUID(),
    objective:
      "Investigate this GitHub issue. Use the assigned tool, preserve the repository and issue identifiers, and pass findings to the next specialist."
  };

  logMessage("INFO", "Starting native Omega graph workflow", {
    workflowId: workflow.id,
    model: MODEL,
    repository: `${input.owner}/${input.repo}`,
    issueNumber: input.issueNumber,
    runId: input.runId
  });

  const result = await app.runWorkflow(workflow, input, {
    maxSupersteps: 12
  });

  const checkpoint = result.checkpoints[result.checkpoints.length - 1];

  if (checkpoint && result.status !== "succeeded") {
    fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });

    fs.writeFileSync(
      STATE_FILE,
      JSON.stringify({
        runId: result.id,
        input,
        checkpoint,
        previousSteps: result.steps,
        previousCheckpoints: result.checkpoints
      }, null, 2)
    );

    logMessage("CHECKPOINT", "Saved native Omega graph checkpoint", {
      runId: result.id,
      phase: checkpoint.phase,
      completedNodes: checkpoint.completedNodeIds
    });
  }

  console.log(JSON.stringify({
    status: result.status,
    output: result.output,
    steps: result.steps.map(step => ({
      nodeId: step.nodeId,
      status: step.status
    })),
    checkpointCount: result.checkpoints.length
  }, null, 2));

  if (result.status === "failed") process.exitCode = 1;
}

main().catch(error => {
  logMessage("ERROR", "Native Omega workflow crashed", {
    message: error instanceof Error ? error.message : String(error)
  });
  process.exitCode = 1;
});
