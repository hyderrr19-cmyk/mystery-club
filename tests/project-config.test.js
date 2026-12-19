import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const readJson = (file) => JSON.parse(readFileSync(new URL("../" + file, import.meta.url), "utf8"));
const agent = readJson("omega.agent.json");
const capabilities = readJson("omega.capabilities.json");
const workflow = readJson("omega.workflow.json");
const declaredTools = new Set(capabilities.tools.map((item) => item.name));

test("every lead-agent tool is declared", () => {
  for (const name of agent.tools) assert.ok(declaredTools.has(name), `Missing capability: ${name}`);
});

test("every workflow agent tool is declared", () => {
  for (const node of workflow.nodes.filter((item) => item.kind === "agent")) {
    for (const name of node.config?.agent?.tools ?? []) {
      assert.ok(declaredTools.has(name), `Workflow node ${node.id} uses undeclared tool ${name}`);
    }
  }
});

test("workflow edges reference existing nodes", () => {
  const ids = new Set(workflow.nodes.map((node) => node.id));
  for (const edge of workflow.edges) {
    assert.ok(ids.has(edge.source), `Unknown source node: ${edge.source}`);
    assert.ok(ids.has(edge.target), `Unknown target node: ${edge.target}`);
  }
});

test("quality review and report generation are separate from ticket creation", () => {
  const reviewer = workflow.nodes.find((node) => node.id === "quality_reviewer");
  const report = workflow.nodes.find((node) => node.id === "report");
  assert.deepEqual(reviewer.config.agent.tools, ["quality_review"]);
  assert.deepEqual(report.config.agent.tools, ["generate_issue_report"]);
});

test("final output follows the approval checkpoint", () => {
  const finalNode = workflow.nodes.find((node) => node.id === "final");
  assert.equal(finalNode.config.inputFrom, "nodes.approval");
});
