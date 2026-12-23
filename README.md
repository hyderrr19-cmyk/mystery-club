# Mystery Club — GitHub Issue Detective

Mystery Club is an approval-aware GitHub issue investigation agent. It is designed to help maintainers understand incoming issues, find related reports, prioritize work, and produce reviewable evidence before any external action.

## AI tools used

- **Omega:** Agent orchestration, workflow execution, checkpointing, and human approval gates.
- **Google Gemini (`gemini-3.5-flash-lite`):** Language model used by the agents for investigation and reasoning.
- **Tirion:** AI-assisted development environment used to build the project.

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
- A Google API key for live native workflow execution

Install dependencies and configure the repository:

```bash
npm ci
export GITHUB_TOKEN="your-token"
export GITHUB_OWNER="your-owner"
export GITHUB_REPO="your-repository"
```

Keep real credentials in environment variables or a local `.env` file that is excluded from Git. Never commit tokens or API keys.

## Run locally

Run the local checks and simulation:

```bash
npm run typecheck
npm test
npm run validate
omega workflow validate omega.workflow.json --json
npm run simulate
```

### Run the native Omega workflow

Set the Google API key and the GitHub issue to investigate:

```bash
export GOOGLE_API_KEY="your-google-api-key"
export GITHUB_ISSUE_NUMBER="1"
npm run workflow:native
```

The native workflow executes the investigation graph and pauses at the human approval checkpoint with status `waiting`. This is intentional; it does not create an external ticket.

#### Resume after a process restart

The native runner saves the latest incomplete workflow checkpoint to `.omega/native-workflow-run.json`.

To restore the workflow after restarting the process:

```bash
RUN_MODE=resume npm run workflow:native
```

Omega restores the saved checkpoint, previous steps, and workflow state rather than starting the investigation from the beginning. The human approval checkpoint remains enforced.

The saved checkpoint is local runtime state and should not be committed to the repository.

### Run the unattended polling harness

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
- `scripts/run-native-workflow.ts` — SDK-backed native workflow runner.
- `scripts/unattended-runner.ts` — long-running GitHub polling harness.
- `scripts/simulate-pipeline.ts` — local simulation path.
- `.github/workflows/ci.yml` — typecheck, JSON/config consistency checks, and automated tests.
- `.github/workflows/unattended.yml` — manually triggered unattended run with evidence artifact upload.
- `.github/workflows/sonar.yml` — SonarQube Cloud scan, when its repository secret and variables are configured.

The unattended polling harness invokes the implemented tools directly. It is a separate execution path from the native Omega workflow graph; evidence from one path should not be presented as evidence for the other.

## Current verification and known limitations

-The automated test suite contains 11 passing tests covering checkpoint isolation, tool registration, workflow integrity, and approval-gate enforcement.
- The native Omega workflow completed its investigation stages and paused at the expected human approval checkpoint. Native checkpoint recovery was also tested across a process restart, preserving all six previously completed nodes and the pending approval state.
- Two successful native runs for the same issue produced separate checkpoint directories, confirming run isolation.
- A six-hour unattended execution completed successfully across three segments, with 72 polling cycles and execution evidence uploaded as artifacts (logs, checkpoints, state, and reports).
- The six-hour run processed one real issue. Later polling cycles found no changed issues; cycle count is not the number of issues investigated.--[Six-hour unattended run log](runs/unattended-6h-2026-12-21.md) | [GitHub Actions execution](https://github.com/hyderrr19-cmyk/mystery-club/actions/runs/50814697435).
- SonarQube Cloud's dashboard Quality Gate has passed. The GitHub Actions Sonar workflow skips its scan when `SONAR_TOKEN`, `SONAR_PROJECT_KEY`, or `SONAR_ORGANIZATION` is missing; a successful workflow run alone is not proof that a scan occurred.
- The current `create_ticket` tool is an approval-gated placeholder. It does not connect to a ticket service or create external tickets.
- The issue classifier and duplicate matcher are heuristic and need broader evaluation against varied real issues.

## Safety

The current implementation reads GitHub issues and writes local reports and checkpoints. It does not publish comments, modify issues, or create external tickets. Review proposed classifications and duplicate matches manually, and require explicit human approval before adding any external side effects.
