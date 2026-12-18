import type { PropsWithChildren } from "react";
import { View, Text, Pressable, TextInput } from "react-native";
export function Icon({ name, size, color }: { name: string; size: number; color: string }) {
  const paths: Record<string, string> = {
    Send: "M22 2 9 15 M22 2l-7 20-4-9-9-4Z",
    Copy: "M9 9h13v13H9Z M15 5V2H2v13h3",
    ChevronDown: "m6 9 6 6 6-6", ChevronUp: "m6 15 6-6 6 6", LoaderCircle: "M12 2a10 10 0 1 1-7 3",
  };
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}
function PreviewModal({ open, children, title, onOpenChange }: PropsWithChildren<any>) {
  return open ? <View accessibilityRole="dialog" style={{ position: "fixed" as any, left: 0, right: 0,
    bottom: 0, maxHeight: "85%", borderTopLeftRadius: 20, borderTopRightRadius: 20,
    backgroundColor: (globalThis as any).preview.dark ? "#18181b" : "#ffffff",
    boxShadow: "0 0 0 9999px #0006", overflow: "auto", paddingBottom: 28 }}>
    <View style={{ flexDirection: "row", justifyContent: "space-between", padding: 16 }}>
      <Text style={{ color: (globalThis as any).preview.dark ? "#fafafa" : "#18181b", fontSize: 18 }}>{title}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="关闭" onPress={() => onOpenChange(false)}>
        <Text style={{ color: (globalThis as any).preview.dark ? "#fafafa" : "#18181b" }}>关闭</Text>
      </Pressable>
    </View>{children}
  </View> : null;
}
export const Modal = Object.assign(PreviewModal, {
  Content: ({ children, contentContainerStyle }: PropsWithChildren<any>) => <View style={contentContainerStyle}>{children}</View>,
});
export { TextInput };
export async function copyText(text: string) { (globalThis as any).preview.copied = text; }
