interface Draft { suggestionId: string; text: string }
const drafts = new Map<string, Draft>();

// Keep edits while native timeline virtualization unmounts a card. Memory only, per device.
export function draftKey(hostId: string, agentId: string, sourceKey: string): string {
  return JSON.stringify([hostId, agentId, sourceKey]);
}
export function readMobileDraft(key: string): Draft {
  return drafts.get(key) ?? { suggestionId: "", text: "" };
}
export function writeMobileDraft(key: string, draft: Draft): Draft {
  drafts.delete(key); drafts.set(key, draft);
  while (drafts.size > 100) drafts.delete(drafts.keys().next().value!);
  return draft;
}
export function chooseMobileDraft(key: string, suggestion: { id: string; text: string }): Draft {
  const previous = drafts.get(key);
  return previous?.suggestionId === suggestion.id ? previous
    : writeMobileDraft(key, { suggestionId: suggestion.id, text: suggestion.text });
}
export function clearMobileDraft(key: string): void { drafts.delete(key); }
