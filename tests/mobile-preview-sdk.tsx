import { useSyncExternalStore } from "react";
const root = globalThis as any;
export const defineTranslations = ({ resources }: any) => ({ message: (key: string) => resources["zh-CN"]?.[key] ?? resources.en[key] });
export const useTranslation = () => ({ locale: "zh-CN" });
export function useSettings() {
  const count = useSyncExternalStore((listener) => {
    root.preview.settingsListeners ??= new Set();
    root.preview.settingsListeners.add(listener);
    return () => root.preview.settingsListeners.delete(listener);
  }, () => root.preview.count ?? 2);
  return { status: "ready", values: { uiLanguage: "zh-CN", count } };
}
export function useAgent(_id: string, selector: (agent: any) => any) { return selector({ status: "idle" }); }
export function useRpc(contract: any) {
  return async (input: any) => {
    root.preview.requests.push({ name: contract.name, input });
    if (root.preview.sendDelay) await new Promise((resolve) => setTimeout(resolve, root.preview.sendDelay));
    if (root.preview.fail) throw new Error("模拟网络中断");
    if (contract.name === "suggestions.send") return { status: root.preview.sendStatus ?? "sent" };
    return {};
  };
}
