import * as fs from "node:fs";
import * as path from "node:path";
import {
  mysteryClubTools,
  loadLatestCheckpoint,
  logMessage,
  checkpointDir
} from "../tools.js";

const input = {
  owner: "mystery-club",
  repo: "github-issue-detective",
  issueNumber: 101,
  runId: process.env.RUN_ID || "restart-demo-001"
};

async function simulateRealPipeline() {
  logMessage("INFO", `Starting pipeline with runId: ${input.runId}`);

  const latest = loadLatestCheckpoint(input);
  logMessage("INFO", `Latest checkpoint: ${latest?.step || "none"}`);
  logMessage("INFO", `Checkpoint directory: ${checkpointDir(input)}`);

  const steps = [
    "fetch_github_issue",
    "search_duplicate_issues",
    "categorize_issue",
    "generate_issue_report",
    "quality_review"
  ];

  for (const step of steps) {
    const checkpoint = loadLatestCheckpointForStep(step);

    if (checkpoint && ["success", "passed"].includes(checkpoint.status)) {
  logMessage("INFO", `Skipping ${step}: successful checkpoint found.`);
  continue;
}

if (checkpoint) {
  logMessage("WARN", `Retrying ${step}: previous checkpoint was not successful.`);
}

    logMessage("INFO", `Running step: ${step}`);

    const agentTool = mysteryClubTools.find(t => t.name === step);
    if (!agentTool) throw new Error(`Tool not found: ${step}`);

    const result = await agentTool.execute(input, {} as any);

    if (result?.status === "error") {
      throw new Error(`${step} failed: ${JSON.stringify(result)}`);
    }

    logMessage("INFO", `Completed step: ${step}`, result);

    if (step === "search_duplicate_issues" &&
        process.env.STOP_AFTER_DUPLICATES === "true") {
      logMessage("INFO", "Intentional stop after duplicate detection for restart test.");
      return;
    }
  }

  logMessage("INFO", "Pipeline reached the human approval stage.");
}

function loadLatestCheckpointForStep(step: string) {
  const dir = checkpointDir(input);

  if (!fs.existsSync(dir)) return null;

  const files = fs.readdirSync(dir)
    .filter((file: string) => file.endsWith(`-${step}.json`))
    .sort()
    .reverse();

  if (!files.length) return null;

  return JSON.parse(
    fs.readFileSync(path.join(dir, files[0]), "utf-8")
  );
}

simulateRealPipeline().catch(err => {
  console.error("Pipeline simulation failed:", err);
  logMessage("ERROR", "Pipeline simulation failed", {
    message: err instanceof Error ? err.message : String(err),
    stack: err instanceof Error ? err.stack : undefined
  });
  process.exit(1);
});
