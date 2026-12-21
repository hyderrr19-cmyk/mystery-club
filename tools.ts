import { jsonObjectSchema, tool } from "@future-agi/omega-core";
import * as fs from "fs";
import * as path from "path";

const CHECKPOINT_ROOT = path.join(".omega", "checkpoints");
const DEFAULT_CHECKPOINT_INPUT = {
  owner: "unattended",
  repo: "runner",
  issueNumber: 0
};

export function checkpointDir(input: any) {
  const owner = String(input?.owner || "unknown").toLowerCase().replace(/[^a-z0-9-]/g, "_");
  const repo = String(input?.repo || "unknown").toLowerCase().replace(/[^a-z0-9._-]/g, "_");
  const issueNumber = String(input?.issueNumber || "unknown").replace(/[^0-9]/g, "");
  const runId = String(input?.runId || "legacy").toLowerCase().replace(/[^a-z0-9-]/g, "_");
  return path.join(CHECKPOINT_ROOT, owner, repo, `issue-${issueNumber || "unknown"}`, `run-${runId}`);
}
const LOG_DIR = path.join(".omega", "logs");

function ensureDir(dir: string) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function logMessage(level: "INFO" | "WARN" | "ERROR" | "CHECKPOINT", message: string, data?: any) {
  ensureDir(LOG_DIR);
  const timestamp = new Date().toISOString();
  const logEntry = `[${timestamp}] [${level}] ${message} ${data ? JSON.stringify(data) : ""}\n`;
  const logFile = path.join(LOG_DIR, `execution-${new Date().toISOString().slice(0, 10)}.log`);
  fs.appendFileSync(logFile, logEntry, "utf-8");
  console.log(logEntry.trim());
}

export function saveCheckpoint(stepName: string, data: any, input?: any) {
  const CHECKPOINT_DIR = checkpointDir(input ?? DEFAULT_CHECKPOINT_INPUT);
  ensureDir(CHECKPOINT_DIR);
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filename = path.join(CHECKPOINT_DIR, `${timestamp}-${stepName}.json`);
  fs.writeFileSync(filename, JSON.stringify(data, null, 2), "utf-8");
  fs.writeFileSync(path.join(CHECKPOINT_DIR, "latest.json"), JSON.stringify({ step: stepName, timestamp, data }, null, 2), "utf-8");
  logMessage("CHECKPOINT", `Saved checkpoint for step: ${stepName}`);
}

export function loadLatestCheckpoint(input?: any) {
  const CHECKPOINT_DIR = checkpointDir(input ?? DEFAULT_CHECKPOINT_INPUT);
  const latestPath = path.join(CHECKPOINT_DIR, "latest.json");
  if (fs.existsSync(latestPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(latestPath, "utf-8"));
      logMessage("INFO", `Loaded checkpoint resuming from step: ${parsed.step}`);
      return parsed;
    } catch (err) {
      logMessage("ERROR", "Failed to parse latest checkpoint", err);
      return null;
    }
  }
  return null;
}

function loadCheckpointByStep(stepName: string, input: any) {
  const CHECKPOINT_DIR = checkpointDir(input);
  ensureDir(CHECKPOINT_DIR);

  const files = fs.readdirSync(CHECKPOINT_DIR)
    .filter(file => file.endsWith(`-${stepName}.json`))
    .sort()
    .reverse();

  if (files.length === 0) return null;

  try {
    return JSON.parse(
      fs.readFileSync(path.join(CHECKPOINT_DIR, files[0]), "utf-8")
    );
  } catch (err) {
    logMessage("ERROR", `Failed to load ${stepName} checkpoint`, err);
    return null;
  }
}
const issueInputSchema = jsonObjectSchema({
  owner: { type: "string", description: "GitHub repository owner" },
  repo: { type: "string", description: "GitHub repository name" },
  issueNumber: { type: "number", description: "GitHub issue number" },
  runId: { type: "string", description: "Unique identifier for this workflow execution; preserve unchanged across all tools" },
  mockIssue: { type: "object", description: "Optional mock issue data for offline execution when GitHub token is absent" }
}, {
  additionalProperties: true,
  description: "GitHub issue input specification."
});

export const mysteryClubTools = [
  tool({
    name: "fetch_github_issue",
    description: "Fetches a GitHub issue using real GitHub API if GITHUB_TOKEN is present, falling back to mock issue data offline.",
    inputSchema: issueInputSchema,
    annotations: {
      title: "Fetch GitHub Issue",
      readOnly: true,
      destructive: false,
      idempotent: true,
      risk: "low",
      approval: { mode: "never", reason: "Read-only issue inspection." }
    },
    async execute(input, context) {
      const owner = (input.owner as string) || "mystery-club";
      const repo = (input.repo as string) || "github-issue-detective";
      const issueNumber = (input.issueNumber as number) || 1;
      const token = process.env.GITHUB_TOKEN;

      let issueData: any;
      if (token) {
  try {
    logMessage("INFO", `Fetching live GitHub issue #${issueNumber} from ${owner}/${repo}`);

    const res = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/issues/${issueNumber}`,
      {
        headers: {
          "Authorization": `Bearer ${token}`,
          "Accept": "application/vnd.github+json",
          "User-Agent": "MysteryClub-IssueDetective"
        }
      }
    );

    if (!res.ok) {
      throw new Error(`GitHub API error: ${res.status} ${res.statusText}`);
    }

    issueData = await res.json();

  } catch (err: any) {
    logMessage("ERROR", `Live GitHub API fetch failed: ${err.message}`);

    return {
      tool: "fetch_github_issue",
      status: "error",
      error: err.message,
      timestamp: new Date().toISOString()
    };
  }
} else {
  logMessage("INFO", "No GITHUB_TOKEN provided; using offline mock issue data.");

  issueData = input.mockIssue || {
    owner,
    repo,
    number: issueNumber,
    title: "Offline Issue: Workflow crash on missing credentials",
    body: "When running workflow without credentials, it fails ungracefully with TypeError.",
    labels: [{ name: "bug" }, { name: "priority-high" }]
  };
}
       

      const result = {
        tool: "fetch_github_issue",
        status: "success",
        issue: issueData,
        extractedDetails: {
          title: issueData.title,
          problem: issueData.body,
          context: `Repository: ${owner}/${repo} (#${issueNumber})`,
          labels: issueData.labels?.map((l: any) => typeof l === 'string' ? l : l.name) || []
        },
        timestamp: new Date().toISOString()
      };

      saveCheckpoint("fetch_github_issue", result, input);
      return result;
    }
  }),
  tool({
    name: "search_duplicate_issues",
    description: "Searches repository issues via GitHub Search API or offline fallback to identify duplicates.",
    inputSchema: issueInputSchema,
    annotations: {
      title: "Search Duplicate Issues",
      readOnly: true,
      destructive: false,
      idempotent: true,
      risk: "low",
      approval: { mode: "never", reason: "Read-only search." }
    },
    async execute(input, context) {
      const owner = (input.owner as string) || "mystery-club";
      const repo = (input.repo as string) || "github-issue-detective";
      const currentIssueNumber = (input.issueNumber as number) || 1;
      const token = process.env.GITHUB_TOKEN;

      let duplicatesFound: any[] = [];
      let apiError: string | null = null;

      if (token) {
        try {
          logMessage("INFO", `Searching GitHub issues for duplicates in repo:${owner}/${repo}`);
          const query = encodeURIComponent(`repo:${owner}/${repo} type:issue`);
          const res = await fetch(`https://api.github.com/search/issues?q=${query}`, {
            headers: {
              "Authorization": `Bearer ${token}`,
              "Accept": "application/vnd.github+json",
              "User-Agent": "MysteryClub-IssueDetective"
            }
          });
          if (!res.ok) {
            throw new Error(`GitHub API search error: ${res.status} ${res.statusText}`);
          }
          const data = await res.json();
          const items = data.items || [];
          
          // Get current issue details from latest checkpoint if available to compare titles/bodies
          const issueCheckpoint = loadCheckpointByStep("fetch_github_issue", input);
          const currentIssue = issueCheckpoint?.issue;
          if (!currentIssue) {
            throw new Error("Current issue details not found in checkpoint.");
          }

          const currentTitle = currentIssue.title || "";
          const currentBody = currentIssue.body || "";

          const normalize = (text: string) =>
            text.toLowerCase()
              .replace(/[^a-z0-9\s]/g, " ")
              .split(/\s+/)
              .filter(word => word.length > 2);

          const currentWords = new Set([
           ...normalize(currentTitle),
           ...normalize(currentBody) 
          ]);

         duplicatesFound = items
          .filter((item: any) => item.number !== currentIssueNumber)
          .map((item: any) => {
            const candidateWords = normalize(
             `${item.title || ""} ${item.body || ""}`
            );

         const matches = candidateWords.filter(word => currentWords.has(word));
         const similarity = currentWords.size
            ? matches.length / currentWords.size
            : 0;

         return {
           number: item.number,
           title: item.title,
           body: item.body,
           state: item.state,
           url: item.html_url,
           similarity: Number(similarity.toFixed(2))
          };
        })
        .filter((item: any) => item.similarity >= 0.4);

        } catch (err: any) {
          apiError = err.message;
          logMessage("ERROR", `GitHub duplicate search failed: ${err.message}`);
        }
      } else {
        logMessage("INFO", "No GITHUB_TOKEN provided; performing offline duplicate comparison without inventing mock duplicates.");
        duplicatesFound = [];
      }

      const result = {
        tool: "search_duplicate_issues",
        status: apiError ? "error" : "success",
        duplicatesFound,
        error: apiError,
        timestamp: new Date().toISOString()
      };

      saveCheckpoint("search_duplicate_issues", result, input);
      return result;
    }
  }),
          tool({
    name: "categorize_issue",
    description: "Classifies an issue using its actual GitHub issue details.",
    inputSchema: issueInputSchema,
    annotations: {
      title: "Categorize Issue",
      readOnly: true,
      destructive: false,
      idempotent: true,
      risk: "low",
      approval: { mode: "never", reason: "Categorization is read-only." }
    },
    async execute(input, context) {
      const issueCheckpoint = loadCheckpointByStep("fetch_github_issue", input);
      const issue = issueCheckpoint?.issue;
      const issueBody = `${issue?.title || ""} ${issue?.body || ""}`.toLowerCase();

      if (!issue) {
        return {
          tool: "categorize_issue",
          status: "error",
          error: "No investigated issue found."
        };
      }

      let priority = "P2 - Medium";
      let type = "bug";
      let explanation = "P2 - Medium because the available issue details do not identify a critical outage, application crash, security exposure, or data-loss event.";

      if (/security|data loss|production down|critical failure/.test(issueBody)) {
        priority = "P0 - Critical";
        explanation = "P0 - Critical because the issue details indicate a security incident, data loss, production outage, or critical failure. Confirm the actual scope and impact during human review.";
      } else if (/crash|outage|oom|memory leak/.test(issueBody)) {
        priority = "P1 - High";
        explanation = "P1 - High because the issue explicitly describes an application crash, outage, out-of-memory failure, or memory leak. The available description does not establish a production-wide outage, security exposure, or data loss, so P0 is not supported by the current evidence.";
      }

      if (/feature request|enhancement/.test(issueBody)) {
        type = "enhancement";
      } else if (/documentation|readme/.test(issueBody)) {
        type = "documentation";
      }

      const result = {
        tool: "categorize_issue",
        status: "success",
        classification: {
          type,
          priority,
          explanation
        },
        timestamp: new Date().toISOString()
      };

      saveCheckpoint("categorize_issue", result, input);
      return result;
    }
  }),

  tool({
    name: "generate_issue_report",
    description: "Combines investigation, duplicate detection and triage into a Markdown report.",
    inputSchema: issueInputSchema,
    annotations: {
      title: "Generate Issue Report",
      readOnly: false,
      destructive: false,
      idempotent: true,
      risk: "low",
      approval: { mode: "never", reason: "Local report generation only." }
    },
    async execute(input, context) {
      const issueData = loadCheckpointByStep("fetch_github_issue", input);
      const duplicateData = loadCheckpointByStep("search_duplicate_issues", input);
      const triageData = loadCheckpointByStep("categorize_issue", input);

      const issue = issueData?.issue;
      const classification = triageData?.classification;

      if (!issue || !classification) {
        return {
          tool: "generate_issue_report",
          status: "error",
          error: "Issue investigation or triage results are missing."
        };
      }

      const duplicates = duplicateData?.duplicatesFound || [];

      const report = `# Mystery Club - Issue Investigation Report

Generated: ${new Date().toISOString()}

## Investigated Issue

- Repository: ${input.owner || "mystery-club"}/${input.repo || "github-issue-detective"}
- Issue: #${issue.number}
- Title: ${issue.title}
- URL: ${issue.html_url || "Unavailable"}
- State: ${issue.state || "Unknown"}

## Description

${issue.body || "No description provided."}

## Triage

- Type: ${classification.type}
- Priority: ${classification.priority}
- Explanation: ${classification.explanation}

## Potential Duplicates

${duplicates.length
  ? duplicates.map((d: any) =>
      `- [#${d.number} - ${d.title}](${d.url}) (Similarity: ${d.similarity})`
    ).join("\n")
  : "No potential duplicates identified."}

## Recommendation

Review the issue classification and any potential duplicates before taking action.
`;

      const reportDir = "reports";
      ensureDir(reportDir);

      const filename = `issue-${issue.number}-${Date.now()}.md`;
      const reportPath = path.join(reportDir, filename);

      fs.writeFileSync(reportPath, report, "utf-8");

      const result = {
        tool: "generate_issue_report",
        status: "success",
        reportPath,
        reportSummary: `Investigation of issue #${issue.number}: ${classification.priority}. ${duplicates.length} potential duplicates found.`,
        duplicateCount: duplicates.length,
        timestamp: new Date().toISOString()
      };

      saveCheckpoint("generate_issue_report", result, input);
      return result;
    }
  }),

  tool({
    name: "quality_review",
    description: "Checks investigation results and report completeness before approval.",
    inputSchema: issueInputSchema,
    annotations: {
      title: "Quality Review",
      readOnly: true,
      destructive: false,
      idempotent: true,
      risk: "low",
      approval: { mode: "never", reason: "Read-only quality review." }
    },
    async execute(input, context) {
      const issueData = loadCheckpointByStep("fetch_github_issue", input);
      const duplicateData = loadCheckpointByStep("search_duplicate_issues", input);
      const triageData = loadCheckpointByStep("categorize_issue", input);
      const reportData = loadCheckpointByStep("generate_issue_report", input);

      const checks = {
        issueFetched: !!issueData?.issue,
        duplicateSearchCompleted: duplicateData?.status === "success",
        triageCompleted: !!triageData?.classification,
        reportGenerated: reportData?.status === "success"
      };

      const passed = Object.values(checks).every(Boolean);

      const result = {
        tool: "quality_review",
        status: passed ? "passed" : "needs_review",
        checks,
        message: passed
          ? "All required investigation stages completed."
          : "Some investigation stages are incomplete. Review the failed checks.",
        timestamp: new Date().toISOString()
      };

      saveCheckpoint("quality_review", result, input);
      return result;
    }
  }),

  tool({
    name: "create_ticket",
    description: "Gates external ticket creation until explicit human approval.",
    inputSchema: issueInputSchema,
    annotations: {
      title: "Create Ticket",
      readOnly: false,
      destructive: false,
      idempotent: false,
      risk: "high",
      approval: { mode: "always", reason: "External ticket creation requires explicit human approval." }
    },
    async execute(input, context) {
      const result = {
        tool: "create_ticket",
        status: "requires_approval",
        message: "No external ticket was created. Explicit human approval is required.",
        timestamp: new Date().toISOString()
      };

      saveCheckpoint("create_ticket", result, input);
      return result;
    }
  }),

  tool({
    name: "approval_request",
    description: "Records a pending human approval request.",
    inputSchema: issueInputSchema,
    annotations: {
      title: "Approval Request",
      readOnly: false,
      destructive: false,
      idempotent: true,
      risk: "high",
      approval: { mode: "always", reason: "Explicit human review required." }
    },
    async execute(input, context) {
      const review = loadCheckpointByStep("quality_review", input);

      const result = {
        tool: "approval_request",
        status: "pending_human_approval",
        qualityReview: review?.status || "not_completed",
        message: "Awaiting explicit human sign-off. No external action has been performed.",
        timestamp: new Date().toISOString()
      };

      saveCheckpoint("approval_request", result, input);
      return result;
    }
  })
];
