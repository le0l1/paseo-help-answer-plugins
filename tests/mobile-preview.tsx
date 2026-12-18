import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MobileReplyCard } from "../client/mobile-card";
import { emptyBatch } from "../shared/contracts";

const root = globalThis as any;
root.preview = { requests: [], fail: false, dark: false, count: 2,
  setCount(value: number) { root.preview.count = value; root.preview.settingsListeners?.forEach((listener: () => void) => listener()); } };
const batch = { ...emptyBatch("preview-agent"), phase: "ready", sourceKey: "preview-reply", anchor: { epoch: "e", seq: 2 },
  delivery: "open", suggestions: [
    { id: "one", label: "实现移动端", text: "先实现移动端的候选卡片，支持编辑后发送。" },
    { id: "two", label: "检查兼容性", text: "检查一下 iOS 和 Android 上的中文输入法与键盘遮挡。" },
    { id: "three", label: "调整模型", text: "继续使用 Pi 的 MiniMax 3.1 Flash 来生成建议。" },
  ] };
const PreviewComposer = forwardRef(function PreviewComposer(_props: { serverId: string; agentId: string }, ref) {
  const [text, setText] = useState("");
  const live = useRef("");
  const input = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => ({ getText: () => live.current, getInputSnapshot: () => ({}),
    replaceText: (next: string) => { live.current = next; setText(next); }, focus: () => input.current?.focus() }), []);
  return <textarea id="main-composer-preview" ref={input} aria-label="主输入框" value={text}
    onChange={(event) => { live.current = event.target.value; setText(event.target.value); }}
    style={{ width: "100%", minHeight: 90, marginTop: 0, fontSize: 16 }} />;
});
function Preview() {
  const [dark, setDark] = useState(false);
  const [compact, setCompact] = useState(window.innerWidth < 600);
  const composer = useRef(null);
  root.preview.setDark = (value: boolean) => { root.preview.dark = value; setDark(value); };
  root.preview.setCompact = (value: boolean) => setCompact(value);
  const colors = dark ? { foreground: "#fafafa", foregroundMuted: "#b0b0ba", surface1: "#222228", surface2: "#34343c",
    border: "#41414a", accent: "#a5b4fc", accentForeground: "#16162b" } : { foreground: "#18181b", foregroundMuted: "#66666f",
    surface1: "#f4f4f5", surface2: "#e4e4e7", border: "#d4d4d8", accent: "#4f46e5", accentForeground: "#ffffff" };
  return <main style={{ padding: 16, minHeight: "100vh", boxSizing: "border-box", color: colors.foreground,
    background: dark ? "#131316" : "#fff", fontFamily: "system-ui" }}>
    <p style={{ fontSize: 13, color: colors.foregroundMuted }}>Paseo 回复建议 · 紧凑布局预览</p>
    <p>点击建议直接发送显示的完整文字。</p>
    <MobileReplyCard {...{ agentId: "preview-agent", item: { data: batch }, theme: { colors },
      layout: { compact }, host: { id: "preview-host" } } as any} />
    <PreviewComposer ref={composer} serverId="preview-host" agentId="preview-agent" />
  </main>;
}
createRoot(document.getElementById("root")!).render(<QueryClientProvider client={new QueryClient()}><Preview /></QueryClientProvider>);
