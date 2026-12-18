import { expect, it, vi } from "vitest";
import { appendToDraft, fillCurrentComposer } from "../client/composer-fill";

function fixture(initial = "") {
  let draft = initial;
  const handle = { getText: () => draft, getInputSnapshot: () => ({}),
    replaceText: vi.fn((text: string) => { draft = text; }), focus: vi.fn() };
  const target = { serverId: "host", agentId: "agent" };
  const composer = { memoizedProps: target, ref: { current: handle } };
  const card: any = {};
  const timeline: any = { memoizedProps: target, child: card, sibling: composer };
  const root: any = { child: timeline };
  card.return = timeline; timeline.return = root;
  return { handle, target, card, timeline, root, composer, read: () => draft };
}

it("fills the native composer without submitting or opening another editor", () => {
  const f = fixture();
  expect(fillCurrentComposer({ _internalInstanceHandle: f.card }, f.target, "先做移动端。")).toBe(true);
  expect(f.read()).toBe("先做移动端。");
  expect(f.handle.focus).toHaveBeenCalledOnce();
});
it("fills from the ReactNativeElement host ref used by modern Fabric clients", () => {
  const f = fixture("手机草稿");
  // ReactNativeElement exposes TWO leading underscores; this is distinct from
  // the older ReactFabricHostComponent's _internalInstanceHandle property.
  const nativeView = { __nativeTag: 17, __internalInstanceHandle: f.card };
  expect(fillCurrentComposer(nativeView, f.target, "完整候选回复")).toBe(true);
  expect(f.read()).toBe("手机草稿\n\n完整候选回复");
  expect(fillCurrentComposer(nativeView, f.target, "完整候选回复")).toBe(true);
  expect(f.handle.replaceText).toHaveBeenCalledTimes(1);
  expect(f.handle.focus).toHaveBeenCalledTimes(2);
});
it("fills a React DOM host view through the same scoped adapter", () => {
  const f = fixture();
  expect(fillCurrentComposer({ __reactFiber$preview: f.card }, f.target, "先做移动端。")).toBe(true);
});
it("preserves existing draft text and does not append the same suggestion twice", () => {
  const f = fixture("已有草稿");
  const anchor = { _internalInstanceHandle: f.card };
  expect(fillCurrentComposer(anchor, f.target, "候选内容")).toBe(true);
  expect(fillCurrentComposer(anchor, f.target, "候选内容")).toBe(true);
  expect(f.read()).toBe("已有草稿\n\n候选内容");
  expect(f.handle.replaceText).toHaveBeenCalledTimes(1);
});
it("never writes to another host or agent", () => {
  const f = fixture("原稿");
  for (const target of [{ serverId: "other", agentId: "agent" }, { serverId: "host", agentId: "other" }]) {
    expect(fillCurrentComposer({ _internalInstanceHandle: f.card }, target, "候选")).toBe(false);
  }
  expect(f.read()).toBe("原稿");
});
it("refuses ambiguous split panes for the same agent", () => {
  const f = fixture("原稿");
  (f.composer as any).sibling = { memoizedProps: f.target, ref: { current: { ...f.handle } } };
  expect(fillCurrentComposer({ _internalInstanceHandle: f.card }, f.target, "候选")).toBe(false);
  expect(f.handle.replaceText).not.toHaveBeenCalled();
});
it("ignores stale alternate ownership and preserves slash-command drafts", () => {
  const f = fixture("/review");
  expect(fillCurrentComposer({ _internalInstanceHandle: f.card }, f.target, "候选")).toBe(false);
  expect(f.handle.replaceText).not.toHaveBeenCalled();
  const second = fixture();
  (second.composer as any).alternate = { memoizedProps: { ...second.target, agentId: "other" } };
  expect(fillCurrentComposer({ _internalInstanceHandle: second.card }, second.target, "候选")).toBe(false);
});
it("leaves unsupported hosts unchanged for the explicit clipboard fallback", () => {
  const f = fixture("原稿");
  expect(fillCurrentComposer({}, f.target, "候选")).toBe(false);
  expect(fillCurrentComposer(null, f.target, "候选")).toBe(false);
  expect(fillCurrentComposer({ _internalInstanceHandle: f.card }, f.target, " ")).toBe(false);
  expect(f.handle.replaceText).not.toHaveBeenCalled();
});
it("bounds malformed cyclic trees rather than hanging the app", () => {
  const f = fixture();
  f.timeline.sibling = f.timeline; f.root.return = f.root;
  expect(fillCurrentComposer({ _internalInstanceHandle: f.card }, f.target, "候选")).toBe(false);
});
it("preserves text when an insertion is already present", () => {
  expect(appendToDraft("候选", "候选")).toBe("候选");
  expect(appendToDraft("  草稿  ", "候选")).toBe("  草稿\n\n候选");
});
