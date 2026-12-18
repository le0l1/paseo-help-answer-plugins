import { spawn } from "node:child_process";
import { constants } from "node:fs";
import { access, mkdtemp, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { GenerationError } from "../shared/errors";
import { DEFAULT_SYSTEM_PROMPT } from "../shared/prompt";
import type { ModelSelection } from "./models";

async function piExecutable(): Promise<string> {
  const paths = [join(homedir(), ".local/bin"), join(homedir(), ".pi/agent/bin"),
    ...(process.env.PATH ?? "").split(delimiter), "/opt/homebrew/bin", "/usr/local/bin"];
  for (const directory of paths) {
    if (!directory) continue;
    const binary = join(directory, process.platform === "win32" ? "pi.cmd" : "pi");
    try { await access(binary, constants.X_OK); return binary; } catch { /* Try the next installation. */ }
  }
  throw new GenerationError("failed", "Pi CLI is unavailable on this host.");
}

/** Text-only Pi requests use a clean directory, independent of project permissions. */
export async function runPiPrediction(model: ModelSelection, prompt: string, signal: AbortSignal): Promise<string> {
  if (signal.aborted) throw new GenerationError("failed", "Prediction canceled.");
  const binary = await piExecutable();
  const directory = await mkdtemp(join(tmpdir(), "paseo-reply-predict-"));
  try {
    const id = model.model ?? "";
    const split = id.indexOf("/");
    if (split <= 0 || split === id.length - 1) throw new GenerationError("invalidModel", "Pi model requires provider/model.");
    const args = ["--print", "--mode", "text", "--no-session", "--no-tools", "--no-extensions", "--no-mcp",
      "--no-skills", "--no-prompt-templates", "--no-themes", "--no-context-files", "--no-approve",
      "--provider", id.slice(0, split), "--model", id.slice(split + 1),
      "--thinking", model.thinkingOptionId ?? "low", "--system-prompt", DEFAULT_SYSTEM_PROMPT];
    return await new Promise<string>((resolve, reject) => {
      if (signal.aborted) { reject(new GenerationError("failed", "Prediction canceled.")); return; }
      const child = spawn(binary, args, { cwd: directory, env: { ...process.env, PWD: directory },
        shell: false, stdio: ["pipe", "pipe", "pipe"] });
      let output = "", errors = "", bytes = 0;
      let failure: Error | undefined;
      let killTimer: ReturnType<typeof setTimeout> | undefined;
      const stop = () => {
        if (killTimer) return;
        child.kill("SIGTERM");
        killTimer = setTimeout(() => child.kill("SIGKILL"), 1500);
        killTimer.unref();
      };
      const aborted = () => { failure ??= new GenerationError("failed", "Prediction canceled."); stop(); };
      signal.addEventListener("abort", aborted, { once: true });
      child.stdout.setEncoding("utf8"); child.stderr.setEncoding("utf8");
      child.stdout.on("data", (chunk: string) => {
        bytes += Buffer.byteLength(chunk);
        if (bytes > 128 * 1024) { failure ??= new GenerationError("invalidResponse", "Prediction output is too large."); stop(); }
        else output += chunk;
      });
      child.stderr.on("data", (chunk: string) => { if (errors.length < 8192) errors += chunk.slice(0, 8192 - errors.length); });
      child.stdin.on("error", () => { /* Process close reports launch/input failures. */ });
      child.on("error", (error) => { failure = error; });
      child.on("close", (code) => {
        signal.removeEventListener("abort", aborted);
        if (killTimer) clearTimeout(killTimer);
        if (failure) reject(failure);
        else if (code !== 0) reject(new GenerationError(/uv_cwd|getcwd|process\.cwd/.test(errors) ? "directory" : "failed",
          "Pi prediction could not complete. Please retry."));
        else if (!output.trim()) reject(new GenerationError("emptyResponse", "Pi returned no suggestions."));
        else resolve(output);
      });
      if (signal.aborted) aborted();
      // Piped input keeps conversation text out of process arguments and shell parsing.
      child.stdin.end(prompt);
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
