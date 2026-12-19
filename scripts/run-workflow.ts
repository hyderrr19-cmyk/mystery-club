import { createProviderFromModel, OmegaRuntime, ProviderRegistry, SkillRegistry, ToolRegistry, type AgentSpec } from "@future-agi/omega-core";
import agentJson from "../omega.agent.json" with { type: "json" };
import { mysteryClubTools, loadLatestCheckpoint, saveCheckpoint, logMessage } from "../tools.js";
import { scaffoldSkills } from "../skills.js";

async function runRealWorkflow() {
  logMessage("INFO", "Initializing Mystery Club GitHub Issue Detective Agent Runtime with Gemini Provider");
  
  const agent = agentJson as AgentSpec;
  const modelSpec = agent.model || "google:gemini-3.5-flash-lite";
  const providers = new ProviderRegistry().register(createProviderFromModel(modelSpec));
  const tools = new ToolRegistry();
  for (const tool of mysteryClubTools) {
    tools.register(tool);
  }

  const skills = new SkillRegistry();
  for (const skill of scaffoldSkills) {
    skills.register(skill);
  }

  const runtime = new OmegaRuntime({ providers, tools, skills });

  // Checkpoint recovery check
  const existingCheckpoint = loadLatestCheckpoint();
  if (existingCheckpoint) {
    logMessage("INFO", `Resuming execution from last completed checkpoint: ${existingCheckpoint.step} (${existingCheckpoint.timestamp})`);
  }

  logMessage("INFO", "Executing Omega runtime workflow...");
  const output = await runtime.run(agent, {
    input: "Investigate latest GitHub issue for Mystery Club",
    sessionId: "mystery-club-session-" + Date.now(),
    userId: "local-user",
    workspaceId: "local-workspace"
  });

  logMessage("INFO", "Workflow execution completed.", { content: output.content });
  console.log("\n=== Workflow Output ===");
  console.log(output.content);
}

runRealWorkflow().catch(err => {
  logMessage("ERROR", "Workflow runtime failed", err);
  process.exit(1);
});
