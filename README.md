# Mystery Club — GitHub Issue Detective

Mystery Club investigates GitHub issues through a repeatable pipeline:

1. Fetch an issue from GitHub.
2. Search the repository for possible duplicates.
3. Classify the issue type and priority.
4. Generate a Markdown investigation report.
5. Run a quality review.
6. Stop at a human approval checkpoint before any optional external action.

## Requirements

- Node.js 20+
- npm
- A GitHub personal access token with read access to the target repository's issues.

Create a local `.env` file or export the variables in your shell. Never commit the token.

```bash
export GITHUB_TOKEN="your-token"
export GITHUB_OWNER="your-owner"
export GITHUB_REPO="your-repository"
npm install
```

## Run locally

```bash
npm run typecheck
npm run validate
omega workflow validate omega.workflow.json --json
npm run simulate
```

Run the unattended GitHub polling harness:

```bash
UNATTENDED_HOURS=6 UNATTENDED_INTERVAL_MINUTES=5 npm run unattended
```

The unattended runner polls open issues, processes issues that have changed since their last successful investigation, writes timestamped logs under `.omega/logs/`, and persists cycle/processed-issue state under `.omega/unattended-state.json`.

For a short smoke test, use a small duration (for example `UNATTENDED_HOURS=0.01`). A short smoke test does **not** prove a six-hour run; complete and inspect a full-duration run before claiming that requirement is met.

## Omega workflow

- `omega.agent.json` defines the lead agent, tool permissions, handoffs, and guardrails.
- `omega.capabilities.json` declares the tools available to Omega validation.
- `omega.workflow.json` defines the ordered investigation and approval graph.
- `tools.ts` contains the local GitHub/API, report, quality-review, and approval-gate implementations.
- `scripts/unattended-runner.ts` is the long-running polling harness.
- `scripts/simulate-pipeline.ts` runs the local pipeline simulation.

Validate the workflow before running it:

```bash
omega workflow validate omega.workflow.json --json
```

The approval checkpoint is a gate, not a ticketing integration. The current `create_ticket` tool deliberately returns `requires_approval` and does not create a ticket. No external ticket service is connected.

## Evidence and limitations

- Investigation reports are written to `reports/`.
- Timestamped execution logs and checkpoints are written under `.omega/`.
- `npm test` currently has no automated test cases; a zero-test result is not a passing test suite.
- The issue classifier and duplicate matcher are heuristic. Treat their output as suggestions for human review, not authoritative decisions.
- The unattended runner and the Omega workflow graph are separate execution paths. The runner currently calls the implemented tools directly; validate and exercise the Omega workflow separately.
- SonarQube Cloud quality-gate integration and a verified six-hour unattended run are still release tasks.

## Safety

The project reads GitHub issues and writes local reports/checkpoints. It does not publish comments, modify issues, or create external tickets. Keep credentials in environment variables and review any proposed external action manually.
