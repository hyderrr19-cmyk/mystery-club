import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const readJson = (file) => JSON.parse(readFileSync(new URL("../" + file, import.meta.url), "utf8"));
const agent = readJson("omega.agent.json");
const capabilities = readJson("omega.capabilities.json");
const workflow = readJson("omega.workflow.json");
const declaredTools = new Set(capabilities.tools.map((item) => item.name));
const implementedTools = new Set(
  [...readFileSync(new URL("../tools.ts", import.meta.url), "utf8").matchAll(/tool\(\s*\{\s*name:\s*["']([^"']+)["']/gs)]
    .map((match) => match[1])
);

test("every lead-agent tool is declared and implemented", () => {
  for (const name of agent.tools) {
    assert.ok(declaredTools.has(name), `Missing capability: ${name}`);
    assert.ok(implementedTools.has(name), `Missing tools.ts implementation: ${name}`);
  }
});

test("every capability has exactly one implementation", () => {
  assert.deepEqual([...implementedTools].sort(), [...declaredTools].sort());
});

test("every workflow agent tool is declared and implemented", () => {
  for (const node of workflow.nodes.filter((item) => item.kind === "agent")) {
    for (const name of node.config?.agent?.tools ?? []) {
      assert.ok(declaredTools.has(name), `Workflow node ${node.id} uses undeclared tool ${name}`);
      assert.ok(implementedTools.has(name), `Workflow node ${node.id} uses unimplemented tool ${name}`);
    }
  }
});

test("every workflow agent is registered as a lead-agent handoff", () => {
  const handoffs = new Set(agent.handoffs);
  for (const node of workflow.nodes.filter((item) => item.kind === "agent")) {
    assert.ok(handoffs.has(node.config.agent.id), `Missing handoff: ${node.config.agent.id}`);
  }
});

test("workflow node IDs are unique and edges reference existing nodes", () => {
  const ids = workflow.nodes.map((node) => node.id);
  assert.equal(new Set(ids).size, ids.length, "Duplicate workflow node ID");
  const knownIds = new Set(ids);
  for (const edge of workflow.edges) {
    assert.ok(knownIds.has(edge.source), `Unknown source node: ${edge.source}`);
    assert.ok(knownIds.has(edge.target), `Unknown target node: ${edge.target}`);
  }
});

test("quality review and report generation are separate from ticket creation", () => {
  const reviewer = workflow.nodes.find((node) => node.id === "quality_reviewer");
  const report = workflow.nodes.find((node) => node.id === "report");
  assert.deepEqual(reviewer.config.agent.tools, ["quality_review"]);
  assert.deepEqual(report.config.agent.tools, ["generate_issue_report"]);
});

test("final output follows a required approval checkpoint", () => {
  const approval = workflow.nodes.find((node) => node.id === "approval");
  const finalNode = workflow.nodes.find((node) => node.id === "final");
  assert.equal(approval.config.required, true);
  assert.equal(finalNode.config.inputFrom, "nodes.approval");
  assert.ok(workflow.edges.some((edge) => edge.source === "approval" && edge.target === "final"));
});
