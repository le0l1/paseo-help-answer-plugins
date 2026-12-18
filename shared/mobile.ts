import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
import { batchSchema } from "./contracts";

export const REPLY_CARD_KIND = "reply-suggestions-mobile";
export const mobileBatchSchema = batchSchema.extend({
  delivery: z.enum(["open", "sending", "sent", "uncertain", "expired"]).default("open"),
});
export type MobileBatch = z.output<typeof mobileBatchSchema>;
export const sendSuggestedReply = defineRpc({
  name: "suggestions.send",
  input: z.object({
    agentId: z.string().min(1),
    sourceKey: z.string().min(1),
    text: z.string().trim().min(1).max(5000),
  }),
  output: z.object({ status: z.enum(["sent", "busy", "stale", "uncertain"]) }),
});
