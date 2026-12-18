import { randomUUID } from "node:crypto";
import { type Preferences, type SuggestionBatch } from "../shared/contracts";
import { REPLY_CARD_KIND, type MobileBatch } from "../shared/mobile";
import { readContext, wasSubmitted } from "./context";
import type { PaseoApi } from "./types";

interface Row { id: string; batch: MobileBatch }

/** One daemon-owned card per reply. All clients share its delivery lock. */
export class MobileReplies {
  private rows = new Map<string, Row>();
  private deliveries = new Map<string, "sending" | "sent" | "uncertain">();
  private writes = new Map<string, Promise<unknown>>();
  private revisions = new Map<string, number>();
  private disposed = false;
  constructor(private readonly settings: () => Promise<Preferences>) {}

  private publish(paseo: PaseoApi, agentId: string, row: Row): Promise<unknown> {
    if (this.disposed) return Promise.resolve();
    // Serialize writes so a late "open" update cannot replace "sent" on another client.
    const data = structuredClone(row.batch);
    const write = (this.writes.get(agentId) ?? Promise.resolve()).catch(() => undefined).then(() =>
      paseo.agents.ref(agentId).timeline.append({
        type: "plugin", id: row.id, kind: REPLY_CARD_KIND, version: 1, data,
      }));
    this.writes.set(agentId, write);
    return write;
  }

  async show(paseo: PaseoApi, batch: SuggestionBatch): Promise<void> {
    if (this.disposed || (batch.phase !== "ready" && batch.phase !== "error")) return;
    if (batch.phase === "ready" && !batch.suggestions.length) return;
    const revision = this.revisions.get(batch.agentId) ?? 0;
    const previous = this.rows.get(batch.agentId);
    const same = previous && previous.batch.sourceKey === batch.sourceKey && batch.sourceKey !== "";
    if (previous && !same && previous.batch.delivery === "open") {
      previous.batch = { ...previous.batch, delivery: "expired" };
      await this.publish(paseo, batch.agentId, previous);
    }
    if (this.disposed || revision !== (this.revisions.get(batch.agentId) ?? 0)) return;
    const row: Row = {
      id: same ? previous.id : "replies-" + randomUUID(),
      batch: { ...batch, delivery: this.deliveries.get(batch.agentId + ":" + batch.sourceKey) ?? "open" },
    };
    this.rows.set(batch.agentId, row);
    await this.publish(paseo, batch.agentId, row);
  }

  async invalidate(paseo: PaseoApi, agentId: string): Promise<void> {
    this.revisions.set(agentId, (this.revisions.get(agentId) ?? 0) + 1);
    const row = this.rows.get(agentId);
    if (row?.batch.delivery === "open") {
      row.batch = { ...row.batch, delivery: "expired" };
      await this.publish(paseo, agentId, row);
    }
  }

  async send(paseo: PaseoApi, input: { agentId: string; sourceKey: string; text: string }): Promise<{
    status: "sent" | "busy" | "stale" | "uncertain";
  }> {
    const { agentId, sourceKey, text } = input;
    const key = agentId + ":" + sourceKey;
    const delivery = this.deliveries.get(key);
    if (delivery) return { status: delivery === "sending" ? "busy" : delivery };
    const row = this.rows.get(agentId);
    if (this.disposed || !row || row.batch.sourceKey !== sourceKey ||
        row.batch.delivery !== "open" || row.batch.phase !== "ready" || !row.batch.anchor) return { status: "stale" };
    // Acquire before the first await, including requests from a second phone/client.
    this.deliveries.set(key, "sending");
    let dispatched = false;
    try {
      const handle = paseo.agents.ref(agentId);
      const snapshot = await handle.refresh();
      const agent = snapshot?.agent;
      if (!agent || agent.archivedAt || agent.pendingPermissions.length ||
          (agent.status !== "idle" && agent.status !== "closed")) {
        this.deliveries.delete(key);
        return { status: "busy" };
      }
      const context = await readContext(paseo, agentId, await this.settings());
      if (!context || context.sourceKey !== sourceKey || row.batch.delivery !== "open" || this.disposed) {
        this.deliveries.delete(key);
        return { status: "stale" };
      }
      row.batch = { ...row.batch, delivery: "sending" };
      await this.publish(paseo, agentId, row);
      dispatched = true;
      await handle.send(text, { messageId: "help-answer-" + sourceKey, activeTurnBehavior: "steer" });
      this.deliveries.set(key, "sent");
      row.batch = { ...row.batch, delivery: "sent" };
      await this.publish(paseo, agentId, row).catch(() => undefined);
      return { status: "sent" };
    } catch {
      if (!dispatched) {
        this.deliveries.delete(key);
        row.batch = { ...row.batch, delivery: "open" };
        throw new Error("Reply was not sent. Please try again.");
      }
      // A lost acknowledgement must never silently trigger a second message.
      const accepted = await wasSubmitted(paseo, agentId, row.batch.anchor!, text).catch(() => false);
      const status = accepted ? "sent" : "uncertain";
      this.deliveries.set(key, status);
      row.batch = { ...row.batch, delivery: status };
      await this.publish(paseo, agentId, row).catch(() => undefined);
      return { status };
    }
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    await Promise.allSettled(this.writes.values());
    this.rows.clear(); this.deliveries.clear(); this.writes.clear(); this.revisions.clear();
  }
}
