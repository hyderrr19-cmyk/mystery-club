# Mystery Club — GitHub Issue Detective

Mystery Club is an approval-aware GitHub issue investigation agent. It is designed to help maintainers understand incoming issues, find related reports, prioritize work, and produce reviewable evidence before any external action.

## Investigation pipeline

1. Fetch an issue from the GitHub API.
2. Search open repository issues for potential duplicates.
3. Classify the issue type and priority.
4. Generate a Markdown investigation report.
5. Run a quality review over the investigation stages.
6. Stop at a human approval checkpoint before any optional external action.

The classifier and duplicate matcher are heuristic. Their results are suggestions for human review, not authoritative decisions.

## Requirements

- Node.js 22.18 or later
- npm
- A GitHub token with read access to the target repository's issues

Install dependencies and configure the repository:

```bash
npm ci
export GITHUB_TOKEN="your-token"
export GITHUB_OWNER="your-owner"
export GITHUB_REPO="your-repository"
```

Keep real credentials in environment variables or a local `.env` file that is excluded from Git. Never commit tokens.

## Run locally

```bash
npm run typecheck
npm test
npm run validate
omega workflow validate omega.workflow.json --json
npm run simulate
```

Run the implemented unattended polling harness:

```bash
UNATTENDED_HOURS=6 UNATTENDED_INTERVAL_MINUTES=5 npm run unattended
```

The harness polls open issues, processes issues whose `updated_at` value has changed since their last successful investigation, and writes timestamped logs, checkpoints, reports, and resumable cycle state.

A short smoke test can use `UNATTENDED_HOURS=0.01`; it does not demonstrate the six-hour requirement.

## Omega project structure

- `omega.agent.json` — lead-agent specification, tools, handoffs, memory, and guardrails.
- `omega.capabilities.json` — declared tool and skill capabilities.
- `omega.workflow.json` — sequential investigation graph and approval checkpoint.
- `tools.ts` — GitHub API tools, duplicate search, triage, report generation, quality review, and approval placeholder.
- `scripts/unattended-runner.ts` — long-running GitHub polling harness.
- `scripts/simulate-pipeline.ts` — local simulation path.
- `.github/workflows/ci.yml` — typecheck, JSON/config consistency checks, and automated tests.
- `.github/workflows/unattended.yml` — manually triggered unattended run with evidence artifact upload.
- `.github/workflows/sonar.yml` — SonarQube Cloud scan, when its repository secret and variables are configured.

The unattended polling harness invokes the implemented tools directly. It is a separate execution path from the native Omega workflow graph; a successful harness run does not by itself prove that the native Omega workflow has executed end to end.

## Current verification and known limitations

- The automated project-configuration test suite contains five tests.
- A six-hour unattended execution reached its duration-completed log marker and uploaded execution evidence (logs, checkpoints, state, and report). GitHub Actions marked the job cancelled at its six-hour hard timeout, so the workflow job did not finish with a successful conclusion.
- The six-hour run processed one real issue. Later polling cycles found no changed issues; cycle count is not the number of issues investigated.
- SonarQube Cloud's dashboard Quality Gate has passed. The GitHub Actions Sonar workflow skips its scan when `SONAR_TOKEN`, `SONAR_PROJECT_KEY`, or `SONAR_ORGANIZATION` is missing; a successful workflow run alone is not proof that a scan occurred.
- The current `create_ticket` tool is an approval-gated placeholder. It does not connect to a ticket service or create external tickets.
- The issue classifier and duplicate matcher are heuristic and need broader evaluation against varied real issues.
- Native end-to-end execution of `omega.workflow.json` remains to be verified separately from the polling harness.

## Safety

The current implementation reads GitHub issues and writes local reports and checkpoints. It does not publish comments, modify issues, or create external tickets. Review proposed classifications and duplicate matches manually, and require explicit human approval before adding any external side effects.
