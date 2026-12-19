import { createProviderFromModel, OmegaRuntime, ProviderRegistry, SkillRegistry, ToolRegistry, type AgentSpec } from "@future-agi/omega-core";
import agentJson from "./omega.agent.json" with { type: "json" };
import { mysteryClubTools } from "./tools.js";
import { scaffoldSkills } from "./skills.js";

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

const output = await runtime.run(agent, {
  input: "hello from mystery-club",
  sessionId: "init-session",
  userId: "local-user",
  workspaceId: "local-workspace"
});

console.log(output.content);
console.error("Next: omega dev opens Studio, where you can run this agent and see each step.");
