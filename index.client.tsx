import type { PluginClientContext } from "@getpaseo/plugin/client";
import { ReplySettings } from "./client/settings";
import { messages } from "./client/i18n";
import { MobileReplyCard } from "./client/mobile-card";
import { mobileBatchSchema, REPLY_CARD_KIND } from "./shared/mobile";
import { generateSuggestions } from "./shared/contracts";

export default function contribute(client: PluginClientContext) {
  const removeSettings = client.addSettingsScreen({ id: "preferences", title: messages.message("title"), icon: "MessageCircle", Component: ReplySettings });
  const removeRenderer = client.addTimelineRenderer({ kind: REPLY_CARD_KIND, version: 1,
    schema: mobileBatchSchema, Component: MobileReplyCard });
  const removeSlash = client.addSlashCommand({ name: "replies", context: "agent",
    description: messages.message("generateSuggestionsCommand"), argumentHint: "",
    async onSubmit({ agent, rpc }) { await rpc(generateSuggestions, { agentId: agent.id, force: true }); },
  });
  const removeCommand = client.addCommandCenterItem({ id: "show-replies", context: "agent",
    title: messages.message("generateTimelineCommand"), icon: "MessageCircle",
    async onSelect({ agent, rpc }) { await rpc(generateSuggestions, { agentId: agent.id, force: true }); },
  });
  return () => { removeSettings(); removeRenderer(); removeSlash(); removeCommand(); };
}
