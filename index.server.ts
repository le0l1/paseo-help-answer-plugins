import type { PluginServerContext } from "@getpaseo/plugin/server";
import { SuggestionGenerator } from "./server/generator";
import { wasSubmitted } from "./server/context";
import { preferences, readSuggestions, generateSuggestions, confirmSubmission, generationSettingsKey } from "./shared/contracts";
import { GenerationError } from "./shared/errors";
import { MobileReplies } from "./server/mobile";
import { sendSuggestedReply } from "./shared/mobile";

export default function contribute(server: PluginServerContext) {
  const settings = server.registerSettings(preferences);
  const readSettings = async () => {
    const current = await settings.read();
    if (current.status !== "ready") throw new GenerationError("settings", "回复建议的设置无效，请在插件设置中恢复默认值。");
    return current.values;
  };
  const mobile = new MobileReplies(readSettings);
  let generationKey: string | undefined;
  const generator = new SuggestionGenerator({
    async settings() {
      const current = await settings.read();
      if (current.status !== "ready") throw new GenerationError("settings", "回复建议的设置无效，请在插件设置中恢复默认值。");
      generationKey ??= generationSettingsKey(current.values);
      return current.values;
    },
    log(message) { console.log("[help-answer] " + message); },
  });
  const stopSettings = settings.subscribe((current) => {
    const nextKey = current.status === "ready" ? generationSettingsKey(current.values) : "invalid";
    if (generationKey !== undefined && generationKey !== nextKey) generator.reset();
    generationKey = nextKey;
  });
  server.handle(readSuggestions, ({ agentId }) => generator.read(agentId));
  server.handle(generateSuggestions, async ({ agentId, force }, { paseo }) => {
    const batch = await generator.generate(paseo, agentId, force);
    if (generator.read(agentId) === batch) await mobile.show(paseo, batch);
    return batch;
  });
  server.handle(sendSuggestedReply, (input, { paseo }) => mobile.send(paseo, input));
  server.handle(confirmSubmission, async ({ agentId, anchor, text }, { paseo }) =>
    ({ accepted: await wasSubmitted(paseo, agentId, anchor, text) }));
  server.on("agent.turn_started", async ({ agent }, { paseo }) => {
    if (!generator.isGenerator(agent)) {
      generator.invalidate(agent.id);
      await mobile.invalidate(paseo, agent.id);
    }
  });
  server.on("agent.turn_ended", async ({ agent, outcome }, { paseo }) => {
    if (outcome.kind !== "completed" || generator.isGenerator(agent)) return;
    const current = await settings.read();
    if (current.status === "ready" && current.values.automatic) {
      const batch = await generator.generate(paseo, agent.id);
      if (generator.read(agent.id) === batch) await mobile.show(paseo, batch);
    }
  });
  server.on("agent.archived", async ({ agent }, { paseo }) => {
    generator.invalidate(agent.id);
    await mobile.invalidate(paseo, agent.id);
  });
  return async () => { stopSettings(); await generator.dispose(); await mobile.dispose(); };
}
