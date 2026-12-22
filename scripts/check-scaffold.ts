import { existsSync, readFileSync } from "node:fs";

type JsonRecord = Record<string, any>;

function readJson(file: string): JsonRecord {
  return JSON.parse(readFileSync(file, "utf8")) as JsonRecord;
}

const failures: string[] = [];
const warnings: string[] = [];
const agent = readJson("omega.agent.json");
const workflow = readJson("omega.workflow.json");
const capabilities = readJson("omega.capabilities.json");
const toolsSource = readFileSync("tools.ts", "utf8");

// Do not treat the descriptive scaffoldStatus field in capability results as a stub marker.
for (const [file, markers] of [
  ["tools.ts", ["replaceBeforeProduction: true", "omega-init-scaffold"]],
  ["omega.capabilities.json", ["replaceBeforeProduction: true", "omega-init-scaffold"]]
] as const) {
  if (!existsSync(file)) {
    failures.push(`Required project file is missing: ${file}`);
    continue;
  }
  const content = readFileSync(file, "utf8");
  for (const marker of markers) {
    if (content.includes(marker)) failures.push(`Generated scaffold marker remains in ${file}: ${marker}`);
  }
}

const declaredTools = new Set<string>(
  (capabilities.tools ?? []).map((item: { name: string }) => item.name)
);
const implementedTools = new Set<string>(
  [...toolsSource.matchAll(/tool\(\s*\{\s*name:\s*["']([^"']+)["']/gs)].map((match) => match[1])
);

for (const name of agent.tools ?? []) {
  if (!declaredTools.has(name)) failures.push(`Lead agent references undeclared capability: ${name}`);
  if (!implementedTools.has(name)) failures.push(`Lead agent references tool without an implementation: ${name}`);
}
for (const name of declaredTools) {
  if (!implementedTools.has(name)) failures.push(`Capability has no matching tools.ts implementation: ${name}`);
}
for (const name of implementedTools) {
  if (!declaredTools.has(name)) failures.push(`tools.ts implementation is missing from omega.capabilities.json: ${name}`);
}

const nodeIds = (workflow.nodes ?? []).map((node: { id: string }) => node.id);
if (new Set(nodeIds).size !== nodeIds.length) failures.push("Workflow contains duplicate node IDs.");

const handoffs = new Set<string>(agent.handoffs ?? []);
for (const node of (workflow.nodes ?? []).filter((item: JsonRecord) => item.kind === "agent")) {
  const agentConfig = node.config?.agent ?? {};
  if (!handoffs.has(agentConfig.id)) {
    failures.push(`Workflow agent ${node.id} (${agentConfig.id}) is missing from lead-agent handoffs.`);
  }
  for (const name of agentConfig.tools ?? []) {
    if (!declaredTools.has(name) || !implementedTools.has(name)) {
      failures.push(`Workflow agent ${node.id} references unavailable tool: ${name}`);
    }
  }
}

const edgeIds = new Set<string>();
for (const edge of workflow.edges ?? []) {
  if (edgeIds.has(edge.id)) failures.push(`Workflow contains duplicate edge ID: ${edge.id}`);
  edgeIds.add(edge.id);
  if (!nodeIds.includes(edge.source) || !nodeIds.includes(edge.target)) {
    failures.push(`Workflow edge ${edge.id} references a missing node.`);
  }
}

const approval = workflow.nodes?.find((node: JsonRecord) => node.id === "approval");
const finalNode = workflow.nodes?.find((node: JsonRecord) => node.id === "final");
const approvalEdge = workflow.edges?.some((edge: JsonRecord) =>
  edge.source === "approval" && edge.target === "final"
);
if (!approval?.config?.required || finalNode?.config?.inputFrom !== "nodes.approval" || !approvalEdge) {
  failures.push("Final workflow output must be gated by the required human approval checkpoint.");
}

// Framework files are generated snapshots. Check that every manifest reference exists and parses.
const frameworkManifestPath = ".omega/framework/mystery-club/omega.framework.json";
if (existsSync(frameworkManifestPath)) {
  const manifest = readJson(frameworkManifestPath);
  for (const artifact of manifest.files ?? []) {
    if (!existsSync(artifact.path)) {
      failures.push(`Framework manifest references a missing artifact: ${artifact.path}`);
      continue;
    }
    try {
      readJson(artifact.path);
    } catch {
      failures.push(`Framework artifact is not valid JSON: ${artifact.path}`);
    }
  }

  const generatedAgentPath = ".omega/framework/mystery-club/agents/mystery-club.json";
  const generatedWorkflowPath = ".omega/framework/mystery-club/workflows/mystery-club-workflow.json";
  if (existsSync(generatedAgentPath) && readJson(generatedAgentPath).model !== agent.model) {
    warnings.push("Generated .omega framework agent snapshot uses a different model from omega.agent.json; regenerate the framework bundle before publishing it.");
  }
  if (existsSync(generatedWorkflowPath)) {
    const generatedWorkflow = readJson(generatedWorkflowPath);
    const canonicalAgentIds = (workflow.nodes ?? [])
      .filter((node: JsonRecord) => node.kind === "agent")
      .map((node: JsonRecord) => node.config?.agent?.id)
      .sort();
    const generatedAgentIds = (generatedWorkflow.nodes ?? [])
      .filter((node: JsonRecord) => node.kind === "agent")
      .map((node: JsonRecord) => node.config?.agent?.id)
      .sort();
    if (JSON.stringify(canonicalAgentIds) !== JSON.stringify(generatedAgentIds)) {
      warnings.push("Generated .omega framework workflow snapshot does not match the canonical Omega workflow; regenerate it before publishing the framework bundle.");
    }
  }
}

for (const warning of warnings) console.warn(`WARN: ${warning}`);
if (failures.length > 0) {
  console.error("Project consistency checks failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log("Project tools, capabilities, agent handoffs, workflow approval path, and framework references are consistent.");
}
