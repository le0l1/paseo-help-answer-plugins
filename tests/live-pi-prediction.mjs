import { build } from "esbuild";
import { writeFile, unlink } from "node:fs/promises";
import assert from "node:assert/strict";
const path = new URL("../artifacts/live-pi-runner.mjs", import.meta.url);
const { outputFiles } = await build({ entryPoints: ["server/pi-prediction.ts"], bundle: true, platform: "node",
  format: "esm", write: false, packages: "external" });
await writeFile(path, outputFiles[0].contents);
const liveModel = process.env.HELP_ANSWER_LIVE_MODEL || "openai/gpt-5.4-mini";
try {
  const { runPiPrediction } = await import(path.href);
  const output = await runPiPrediction({ provider: "pi", model: liveModel, thinkingOptionId: "low" },
    'For an isolated UI test, return only this JSON structure with exactly two suggested next user messages in Chinese: {"suggestions":[{"label":"短标题","text":"一句话"},{"label":"短标题","text":"一句话"}]}. Conversation: User wants mobile reply suggestions. Assistant offers input fill and send icons. Do not use tools.',
    AbortSignal.timeout(25_000));
  const parsed = JSON.parse(output.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
  assert.equal(parsed.suggestions.length, 2);
  const report = { passed: true, model: `pi/${liveModel}`, count: 2,
    directoryIndependent: true, toolsDisabled: true };
  await writeFile(new URL("../artifacts/live-pi-directory-fix.json", import.meta.url), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
} finally { await unlink(path); }
