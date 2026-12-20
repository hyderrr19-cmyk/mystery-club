import * as fs from "node:fs";
import * as path from "node:path";
import { randomUUID } from "node:crypto";
import {
  mysteryClubTools,
  logMessage,
  saveCheckpoint
} from "../tools.js";

const OWNER = process.env.GITHUB_OWNER || "mystery-club";
const REPO = process.env.GITHUB_REPO || "github-issue-detective";
const TOKEN = process.env.GITHUB_TOKEN;
const DURATION_HOURS = Number(process.env.UNATTENDED_HOURS || "6");
const INTERVAL_MINUTES = Number(process.env.UNATTENDED_INTERVAL_MINUTES || "5");

const STATE_DIR = ".omega";
const STATE_FILE = path.join(STATE_DIR, "unattended-state.json");

type RunnerState = {
  cycle: number;
  processed: Record<string, string>;
};

function loadState(): RunnerState {
  fs.mkdirSync(STATE_DIR, { recursive: true });

  if (!fs.existsSync(STATE_FILE)) {
    return { cycle: 0, processed: {} };
  }

  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, "utf-8"));
  } catch {
    logMessage("WARN", "Could not read unattended state. Starting a fresh state.");
    return { cycle: 0, processed: {} };
  }
}

function saveState(state: RunnerState) {
  fs.mkdirSync(STATE_DIR, { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), "utf-8");
}

async function runTool(name: string, input: any) {
  const selected = mysteryClubTools.find((item: any) => item.name === name);

  if (!selected) {
    throw new Error(`Tool not found: ${name}`);
  }

  const result = await selected.execute(input, {} as any);

  if (result?.status === "error") {
    throw new Error(`${name} failed: ${"error" in result ? result.error : "Unknown error"}`);
  }

  return result;
}

async function fetchOpenIssues() {
  const issues: any[] = [];

  for (let page = 1; page <= 10; page++) {
    const url =
      `https://api.github.com/repos/${OWNER}/${REPO}/issues` +
      `?state=open&per_page=100&page=${page}`;

    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${TOKEN}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "MysteryClub-IssueDetective"
      }
    });

    if (!response.ok) {
      throw new Error(`GitHub polling failed: ${response.status} ${response.statusText}`);
    }

    const batch = await response.json() as any[];
    issues.push(...batch.filter(issue => !issue.pull_request));

    if (batch.length < 100) break;
  }

  return issues;
}

async function investigateIssue(issue: any) {
  const input = {
    owner: OWNER,
    repo: REPO,
    issueNumber: issue.number,
    runId: randomUUID()
  };

  logMessage("INFO", `Investigating GitHub issue #${issue.number}: ${issue.title}`);

  await runTool("fetch_github_issue", input);
  await runTool("search_duplicate_issues", input);
  await runTool("categorize_issue", input);
  await runTool("generate_issue_report", input);

  const review = await runTool("quality_review", input);

  if (review.status !== "passed") {
    throw new Error(`Quality review failed for issue #${issue.number}`);
  }

  logMessage("INFO", `Issue #${issue.number} completed quality review.`);
}

async function runUnattendedHarness() {
  let failedCycles = 0;
  if (!TOKEN) {
    throw new Error("GITHUB_TOKEN is required for live unattended execution.");
  }

  if (!Number.isFinite(DURATION_HOURS) || DURATION_HOURS <= 0 ||
      !Number.isFinite(INTERVAL_MINUTES) || INTERVAL_MINUTES <= 0) {
    throw new Error("Duration and polling interval must be positive numbers.");
  }

  const durationMs = DURATION_HOURS * 60 * 60 * 1000;
  const intervalMs = INTERVAL_MINUTES * 60 * 1000;
  const startTime = Date.now();
  const state = loadState();

  logMessage(
    "INFO",
    `Starting unattended execution for ${DURATION_HOURS} hours. Repository: ${OWNER}/${REPO}`
  );
  logMessage("INFO", `Resuming from cycle ${state.cycle + 1}.`);

  while (Date.now() - startTime < durationMs) {
    state.cycle++;
    logMessage("INFO", `--- Unattended Cycle ${state.cycle} ---`);
    saveState(state);

    try {
      const issues = await fetchOpenIssues();
      let processedThisCycle = 0;

      for (const issue of issues) {
        if (Date.now() - startTime >= durationMs) break;

        const previousUpdate = state.processed[String(issue.number)];
        if (previousUpdate && new Date(issue.updated_at) <= new Date(previousUpdate)) {
          continue;
        }

        await investigateIssue(issue);

        state.processed[String(issue.number)] = issue.updated_at;
        saveState(state);
        processedThisCycle++;
      }

      logMessage("INFO", `Cycle ${state.cycle} completed. Investigated ${processedThisCycle} updated issues.`);

      saveCheckpoint(`unattended_cycle_${state.cycle}`, {
        cycle: state.cycle,
        processedThisCycle,
        totalTrackedIssues: Object.keys(state.processed).length,
        timestamp: new Date().toISOString()
      }, { owner: OWNER, repo: REPO, issueNumber: 0, runId: `unattended-cycle-${state.cycle}` });
    } catch (error: any) {
  failedCycles++;
  logMessage("ERROR", `Cycle ${state.cycle} failed: ${error.message}`);
  saveState(state);
}

      const remainingMs = durationMs - (Date.now() - startTime);

if (remainingMs > 0) {
  await new Promise(resolve =>
    setTimeout(resolve, Math.min(intervalMs, remainingMs))
  );
}
}
  logMessage("INFO", "Unattended execution duration completed.");
if (failedCycles > 0) {
  throw new Error(`${failedCycles} unattended cycle(s) failed.`);
}
}

runUnattendedHarness().catch(error => {
  logMessage("ERROR", "Unattended runner stopped", error);
  process.exit(1);
});
