// Isolated local-daemon verification. Uses only synthetic conversation text.
import assert from "node:assert/strict";
import { readFile, mkdtemp, rm, writeFile, mkdir } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { DaemonClient } from "../node_modules/@getpaseo/client/dist/daemon-client.js";
import { createPaseoApi } from "@getpaseo/client";

const model = process.env.HELP_ANSWER_LIVE_MODEL || "pi/openai/gpt-5.4-mini";
const driver = new DaemonClient({ url: "ws://127.0.0.1:6767/ws", clientId: "reply-mobile-verification",
  clientType: "cli", connectTimeoutMs: 8000,
  localCredential: async () => (await readFile(join(homedir(), ".paseo/local-credential"), "utf8")).trim() });
let api, workspace, agent, directory;
try {
  await driver.connect(); api = createPaseoApi(driver);
  directory = await mkdtemp(join(tmpdir(), "reply-mobile-live-"));
  workspace = await api.workspaces.create({ source: { kind: "directory", path: directory }, title: "Mobile reply plugin verification" });
  agent = await workspace.agents.create({ config: { provider: model, thinkingOptionId: "low", mcpServers: {} },
    title: "Mobile reply plugin verification", labels: { "help-answer.test": "mobile" },
    prompt: "This is an isolated plugin UI test. Do not use tools or inspect files. Reply only in Chinese: 可以先实现移动端的建议卡片，再验证编辑和发送。你想先做哪一步？" });
  const seed = await agent.waitForFinish(60_000);
  assert.equal(seed.status, "idle", seed.error || "Seed turn did not finish");
  console.log(JSON.stringify({ stage: "seed-complete", agentId: agent.id }));
  const batch = await driver.invokePluginRpc("help-answer", "suggestions.generate", { agentId: agent.id, force: false });
  assert.equal(batch.phase, "ready", batch.error || "Suggestions did not finish");
  assert.equal(batch.model, model);
  assert.equal(batch.suggestions.length, 2);
  const page = await agent.timeline.refetch({ direction: "tail", limit: 100, projection: "projected" });
  assert(page.entries.some(({ item }) => item.type === "plugin" && item.kind === "reply-suggestions-mobile" && item.data.sourceKey === batch.sourceKey), "No native timeline card");
  const text = "先验证手机上的编辑和发送。这是测试，请不要使用工具，只回复收到。";
  const input = { agentId: agent.id, sourceKey: batch.sourceKey, text };
  const receipt = await driver.invokePluginRpc("help-answer", "suggestions.send", input);
  assert.equal(receipt.status, "sent");
  const duplicate = await driver.invokePluginRpc("help-answer", "suggestions.send", input);
  assert.equal(duplicate.status, "sent");
  const after = await agent.timeline.refetch({ direction: "tail", limit: 100, projection: "projected" });
  assert.equal(after.entries.filter(({ item }) => item.type === "user_message" && item.text === text).length, 1);
  const report = { passed: true, model, nativeTimelineCard: true, editedMessageSent: true,
    duplicatePrevented: true, suggestions: batch.suggestions };
  await mkdir("artifacts", { recursive: true });
  await writeFile("artifacts/live-mobile.json", JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify(report));
} finally {
  if (agent) await agent.archive().catch(() => undefined);
  if (workspace) await workspace.archive().catch(() => undefined);
  await api?.dispose(); await driver.close();
  if (directory) await rm(directory, { recursive: true, force: true });
}
