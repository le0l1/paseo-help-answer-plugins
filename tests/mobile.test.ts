import { describe, expect, it, vi } from "vitest";
import type { PaseoApi } from "@getpaseo/client";
import { MobileReplies } from "../server/mobile";
import { contextFromEntries } from "../server/context";
import { emptyBatch, preferences } from "../shared/contracts";
import { chooseMobileDraft, clearMobileDraft, draftKey, readMobileDraft, writeMobileDraft } from "../client/mobile-drafts";

const settings = preferences.schema.parse({});
function fixture() {
  const entries = [
    { seqEnd: 1, item: { type: "user_message", text: "手机上使用回复建议" } },
    { seqEnd: 2, item: { type: "assistant_message", text: "可以使用候选卡片。" } },
  ];
  const context = contextFromEntries(entries.map(({ seqEnd, item }) => ({ seq: seqEnd, item })), "epoch", 4)!;
  const batch = { ...emptyBatch("a"), phase: "ready" as const, sourceKey: context.sourceKey,
    anchor: context.anchor, suggestions: [{ id: "one", label: "先做移动端", text: "先实现移动端。" }] };
  const target = { status: "idle", archivedAt: null, pendingPermissions: [] as unknown[] };
  const append = vi.fn(async () => ({}));
  const send = vi.fn(async (_text: string, _options?: unknown) => undefined);
  const handle = { refresh: vi.fn(async () => ({ agent: target })), send,
    timeline: { append, refetch: vi.fn(async () => ({ epoch: "epoch", entries, hasOlder: false })) } };
  const api = { agents: { ref: () => handle } } as unknown as PaseoApi;
  const service = new MobileReplies(async () => settings);
  const input = { agentId: "a", sourceKey: context.sourceKey, text: "先实现移动端，再验证键盘。" };
  return { entries, batch, target, append, send, handle, api, service, input };
}

describe("mobile conversation replies", () => {
  it("retains edited drafts across card remounts and keeps hosts/agents isolated", () => {
    const key = draftKey("host-a", "agent-a", "reply-one");
    const suggestion = { id: "one", text: "先实现移动端。" };
    chooseMobileDraft(key, suggestion);
    writeMobileDraft(key, { suggestionId: suggestion.id, text: "先实现移动端，再验证中文输入法。" });
    expect(chooseMobileDraft(key, suggestion).text).toBe("先实现移动端，再验证中文输入法。");
    expect(readMobileDraft(draftKey("host-b", "agent-a", "reply-one")).text).toBe("");
    expect(readMobileDraft(draftKey("host-a", "agent-b", "reply-one")).text).toBe("");
    clearMobileDraft(key);
    expect(readMobileDraft(key).text).toBe("");
  });
  it("does not invalidate its context when a plugin card is appended or updated", () => {
    const f = fixture();
    const after = contextFromEntries([
      ...f.entries.map(({ seqEnd, item }) => ({ seq: seqEnd, item })),
      { seq: 99, item: { type: "plugin", data: { delivery: "open" } } },
    ], "epoch", 4)!;
    expect(after.sourceKey).toBe(f.batch.sourceKey);
    expect(after.anchor.seq).toBe(2);
  });
  it("edits only the explicitly submitted text and shares a send lock across clients", async () => {
    const f = fixture();
    await f.service.show(f.api, f.batch);
    const results = await Promise.all([f.service.send(f.api, f.input), f.service.send(f.api, f.input)]);
    expect(results.map((result) => result.status).sort()).toEqual(["busy", "sent"]);
    expect(f.send).toHaveBeenCalledExactlyOnceWith(f.input.text, {
      messageId: "help-answer-" + f.input.sourceKey, activeTurnBehavior: "steer",
    });
    expect(await f.service.send(f.api, f.input)).toEqual({ status: "sent" });
    expect(f.send).toHaveBeenCalledTimes(1);
    expect(f.append.mock.calls.at(-1)?.[0]).toMatchObject({ data: { delivery: "sent" } });
    await f.service.dispose();
  });
  it("rejects a stale card after another client starts a new conversation turn", async () => {
    const f = fixture();
    await f.service.show(f.api, f.batch);
    f.entries.push({ seqEnd: 3, item: { type: "user_message", text: "另一个设备已经发送了消息" } });
    expect(await f.service.send(f.api, f.input)).toEqual({ status: "stale" });
    expect(f.send).not.toHaveBeenCalled();
    await f.service.dispose();
  });
  it("expires the visible row and refuses it when a new turn starts", async () => {
    const f = fixture();
    await f.service.show(f.api, f.batch);
    const id = f.append.mock.calls.at(-1)?.[0];
    await f.service.invalidate(f.api, "a");
    expect(f.append.mock.calls.at(-1)?.[0]).toMatchObject({ id: (id as any).id, data: { delivery: "expired" } });
    expect(await f.service.send(f.api, f.input)).toEqual({ status: "stale" });
    expect(f.send).not.toHaveBeenCalled();
    await f.service.dispose();
  });
  it("does not interrupt a busy agent or submit while permissions are pending", async () => {
    const f = fixture();
    await f.service.show(f.api, f.batch);
    f.target.status = "running";
    expect(await f.service.send(f.api, f.input)).toEqual({ status: "busy" });
    f.target.status = "idle"; f.target.pendingPermissions = [{}];
    expect(await f.service.send(f.api, f.input)).toEqual({ status: "busy" });
    expect(f.send).not.toHaveBeenCalled();
    f.target.pendingPermissions = [];
    expect(await f.service.send(f.api, f.input)).toEqual({ status: "sent" });
    await f.service.dispose();
  });
  it("keeps a lost acknowledgement uncertain and prevents a duplicate retry", async () => {
    const f = fixture();
    await f.service.show(f.api, f.batch);
    f.send.mockRejectedValueOnce(new Error("Disconnected after dispatch"));
    expect(await f.service.send(f.api, f.input)).toEqual({ status: "uncertain" });
    expect(await f.service.send(f.api, f.input)).toEqual({ status: "uncertain" });
    expect(f.send).toHaveBeenCalledTimes(1);
    expect(f.append.mock.calls.at(-1)?.[0]).toMatchObject({ data: { delivery: "uncertain" } });
    await f.service.dispose();
  });
  it("recognizes a submitted message even when its acknowledgement is lost", async () => {
    const f = fixture();
    await f.service.show(f.api, f.batch);
    f.send.mockImplementationOnce(async (text) => {
      f.entries.push({ seqEnd: 3, item: { type: "user_message", text } });
      throw new Error("Lost response");
    });
    expect(await f.service.send(f.api, f.input)).toEqual({ status: "sent" });
    await f.service.dispose();
  });
  it("does not permit sends from cards retained after a daemon/plugin restart", async () => {
    const f = fixture();
    expect(await f.service.send(f.api, f.input)).toEqual({ status: "stale" });
    expect(f.send).not.toHaveBeenCalled();
    await f.service.dispose();
  });
});
