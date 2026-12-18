import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { access } from "node:fs/promises";
import { afterEach, expect, it, vi } from "vitest";
import { runPiPrediction } from "../server/pi-prediction";
import { generationErrorText } from "../client/messages";
import { SuggestionGenerator } from "../server/generator";
import { preferences } from "../shared/contracts";

const { spawnMock } = vi.hoisted(() => ({ spawnMock: vi.fn() }));
vi.mock("node:child_process", () => ({ spawn: spawnMock }));
const selection = { provider: "pi", model: "openai/gpt-5.4-mini", thinkingOptionId: "low" };
const output = JSON.stringify({ suggestions: [{ label: "检查手机", text: "先检查手机上的输入。" }] });
function installProcess({ stderr = "", code = 0, waitForAbort = false } = {}) {
  let child: any;
  spawnMock.mockImplementation((_binary, _args, _options) => {
    child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(),
      kill: vi.fn(() => { queueMicrotask(() => child.emit("close", null)); return true; }) });
    child.stdin.once("finish", () => {
      if (waitForAbort) return;
      child.stdout.write(output); child.stderr.write(stderr);
      queueMicrotask(() => child.emit("close", code));
    });
    return child;
  });
  return () => child;
}
afterEach(() => { vi.clearAllMocks(); });

it("runs Pi from an empty directory with explicit model/auth route and disabled project features", async () => {
  const child = installProcess();
  expect(await runPiPrediction(selection, "Synthetic conversation only", new AbortController().signal)).toBe(output);
  const [binary, args, options] = spawnMock.mock.calls[0];
  expect(binary).toMatch(/\/pi$/);
  expect(args).toEqual(expect.arrayContaining(["--no-session", "--no-tools", "--no-context-files", "--no-mcp", "--no-extensions"]));
  expect(args.slice(args.indexOf("--provider"), args.indexOf("--provider") + 4)).toEqual([
    "--provider", "openai", "--model", "gpt-5.4-mini",
  ]);
  expect(args).not.toContain("Synthetic conversation only");
  expect(options.cwd).toContain("paseo-reply-predict-");
  expect(options.env.PWD).toBe(options.cwd);
  expect(options.shell).toBe(false);
  expect(child().stdin.read().toString()).toBe("Synthetic conversation only");
  await expect(access(options.cwd)).rejects.toThrow();
});
it("cancels the child and removes its temporary directory", async () => {
  const child = installProcess({ waitForAbort: true });
  const controller = new AbortController();
  const pending = runPiPrediction(selection, "Synthetic prompt", controller.signal);
  const rejected = expect(pending).rejects.toThrow("canceled");
  await vi.waitFor(() => expect(spawnMock).toHaveBeenCalledOnce());
  controller.abort();
  await rejected;
  expect(child().kill).toHaveBeenCalledWith("SIGTERM");
  await expect(access(spawnMock.mock.calls[0][2].cwd)).rejects.toThrow();
});
it("classifies directory failures without exposing paths or raw stacks", async () => {
  installProcess({ stderr: "Error: EPERM uv_cwd /private/user/project\nnode:bootstrap", code: 1 });
  await expect(runPiPrediction(selection, "Synthetic prompt", new AbortController().signal)).rejects.toMatchObject({ code: "directory" });
  const message = generationErrorText({ error: "Pi RPC process exited\nError: EPERM uv_cwd\nat /private/user/project", errorCode: null }, "zh-CN");
  expect(message).toContain("启动目录");
  expect(message).not.toContain("/private");
  expect(message).not.toContain("\n");
});
it("does not spawn an aborted request or accept a missing provider/model", async () => {
  const controller = new AbortController(); controller.abort();
  await expect(runPiPrediction(selection, "prompt", controller.signal)).rejects.toThrow("canceled");
  await expect(runPiPrediction({ provider: "pi", model: "invalid" }, "prompt", new AbortController().signal)).rejects.toMatchObject({ code: "invalidModel" });
  expect(spawnMock).not.toHaveBeenCalled();
});
it("generates Pi suggestions without launching helpers in an inaccessible source workspace", async () => {
  const predictPi = vi.fn(async () => output);
  const refWorkspace = vi.fn(() => { throw new Error("Project directory is inaccessible"); });
  const providers = vi.fn(async () => ({ entries: [{ provider: "pi", enabled: true, models: [{ id: selection.model }] }] }));
  const api: any = {
    agents: { ref: () => ({ refresh: async () => ({ agent: {
      id: "source", workspaceId: "project", cwd: "/denied/project", provider: "pi", status: "idle", pendingPermissions: [],
    } }), timeline: { refetch: async () => ({ epoch: "e", hasOlder: false, entries: [
      { seqEnd: 1, item: { type: "user_message", text: "手机需要改进" } },
      { seqEnd: 2, item: { type: "assistant_message", text: "可以先检查输入框。" } },
    ] }) } }) },
    workspaces: { ref: refWorkspace }, config: { get: async () => ({ config: {} }) },
    providers: { waitForReady: providers },
  };
  const service = new SuggestionGenerator({ settings: async () => preferences.schema.parse({ count: 2,
    modelOverride: "pi/" + selection.model }), predictPi });
  try {
    const result = await service.generate(api, "source");
    expect(result.phase).toBe("ready");
    expect(result.suggestions[0].text).toBe("先检查手机上的输入。");
    expect(predictPi).toHaveBeenCalledOnce();
    expect(refWorkspace).not.toHaveBeenCalled();
    expect(providers.mock.calls[0]?.[0]?.cwd).not.toBe("/denied/project");
  } finally { await service.dispose(); }
});
it("resolves provider-only pi selection with tmpdir cwd and uses the default pi model", async () => {
  const predictPi = vi.fn(async () => output);
  const providers = vi.fn(async () => ({
    entries: [{ provider: "pi", enabled: true, models: [{ id: selection.model, isDefault: true }] }],
  }));
  const api: any = {
    agents: { ref: () => ({ refresh: async () => ({ agent: {
      id: "source", workspaceId: "project", cwd: "/denied/project", provider: "codex", status: "idle", pendingPermissions: [],
    } }), timeline: { refetch: async () => ({ epoch: "e", hasOlder: false, entries: [
      { seqEnd: 1, item: { type: "user_message", text: "手机需要改进" } },
      { seqEnd: 2, item: { type: "assistant_message", text: "可以先检查输入框。" } },
    ] }) } }) },
    workspaces: { ref: vi.fn() }, config: { get: async () => ({ config: {} }) },
    providers: { waitForReady: providers },
  };
  const service = new SuggestionGenerator({ settings: async () => preferences.schema.parse({ count: 2, modelOverride: "pi" }), predictPi });
  try {
    const result = await service.generate(api, "source");
    expect(result.phase).toBe("ready");
    expect(result.model).toBe("pi/" + selection.model);
    expect(providers.mock.calls[0]?.[0]?.cwd).not.toBe("/denied/project");
  } finally { await service.dispose(); }
});
