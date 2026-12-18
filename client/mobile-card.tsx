import { useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useAgent, useRpc, useSettings, type PluginTimelineItemProps } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import { preferences } from "../shared/contracts";
import { sendSuggestedReply, type MobileBatch } from "../shared/mobile";
import { useReplyTranslation } from "./i18n";
import { generationErrorText } from "./messages";

export function MobileReplyCard({ agentId, item, theme, layout }: PluginTimelineItemProps<MobileBatch>) {
  const batch = item.data;
  const settings = useSettings(preferences);
  const { locale, t } = useReplyTranslation(settings.status === "ready" ? settings.values.uiLanguage : "auto");
  const agent = useAgent(agentId, (agent) => ({ status: agent.status }));
  const send = useRpc(sendSuggestedReply);
  const sending = useRef(false);
  const [collapsed, setCollapsed] = useState(false);
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [delivery, setDelivery] = useState<"sent" | "uncertain" | "stale" | null>(null);
  const busy = !agent || (agent.status !== "idle" && agent.status !== "closed");
  const locked = batch.delivery !== "open" || busy || pending !== null || delivery !== null;
  // Apply current preferences to cached timeline rows as well as new suggestions.
  const suggestions = settings.status === "ready" ? batch.suggestions.slice(0, settings.values.count) : [];
  const muted = { color: theme.colors.foregroundMuted, fontSize: 12, lineHeight: 18 };

  async function submit(text: string) {
    // Lock before the first await, including taps before React has rerendered.
    if (sending.current || locked) return;
    sending.current = true;
    setPending(text);
    setNotice("");
    let terminal = false;
    try {
      const result = await send({ agentId, sourceKey: batch.sourceKey, text });
      if (result.status === "busy") setNotice(t("agentBusy"));
      else {
        terminal = true;
        setDelivery(result.status);
      }
    } catch {
      setNotice(t("directSendFailed"));
    } finally {
      if (!terminal) sending.current = false;
      setPending(null);
    }
  }

  const sent = delivery === "sent" || batch.delivery === "sent";
  if (sent || delivery === "stale" || batch.delivery === "expired") {
    return <Text style={{ ...muted, marginBottom: 16 }}>{t(sent ? "replySent" : "expiredSuggestions")}</Text>;
  }
  return <View accessibilityLanguage={locale} style={{ gap: 6, marginBottom: 16 }}>
    <Pressable accessibilityRole="button" accessibilityLabel={t(collapsed ? "expandSuggestions" : "dismissSuggestions")}
      accessibilityState={{ expanded: !collapsed }} onPress={() => setCollapsed((value) => !value)} hitSlop={6}
      style={{ minHeight: 32, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
      <Text style={muted}>{t("youCanReply")}{collapsed ? ` · ${suggestions.length}` : ""}</Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        {collapsed && <Text style={muted}>{t("expandSuggestions")}</Text>}
        <Icon name={collapsed ? "ChevronDown" : "ChevronUp"} size={14} color={theme.colors.foregroundMuted} />
      </View>
    </Pressable>
    {!collapsed && <>
      {batch.phase === "error" && <Text selectable style={muted}>{generationErrorText(batch, locale)}</Text>}
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", gap: 8 }}>
        {suggestions.map((suggestion) => <Pressable key={suggestion.id} accessibilityRole="button"
          accessibilityLabel={suggestion.text} accessibilityHint={t("mobileReplyHint")}
          accessibilityState={{ disabled: locked, busy: pending === suggestion.text }} disabled={locked}
          onPress={() => void submit(suggestion.text)}
          style={{ minHeight: layout.compact ? 44 : 32, maxWidth: "100%", flexShrink: 1,
            justifyContent: "center", paddingHorizontal: 10, paddingVertical: layout.compact ? 10 : 6,
            borderRadius: 8, borderWidth: 1, borderColor: theme.colors.border,
            backgroundColor: theme.colors.surface1, opacity: locked ? 0.5 : 1 }}>
          <Text style={{ color: theme.colors.foreground, fontSize: 13, lineHeight: 20, flexShrink: 1 }}>
            {suggestion.text}
          </Text>
        </Pressable>)}
      </View>
      {pending !== null && <Text style={muted}>{t("sending")}</Text>}
      {(delivery === "uncertain" || batch.delivery === "uncertain") && <Text style={muted}>{t("errorUnconfirmed")}</Text>}
      {busy && <Text style={muted}>{t("agentBusy")}</Text>}
      {!!notice && <Text selectable style={muted}>{notice}</Text>}
    </>}
  </View>;
}
