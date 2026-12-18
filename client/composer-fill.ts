interface Fiber {
  return?: Fiber | null;
  child?: Fiber | null;
  sibling?: Fiber | null;
  ref?: unknown;
  memoizedProps?: Record<string, unknown> | null;
  alternate?: { memoizedProps?: Record<string, unknown> | null } | null;
}
interface ComposerHandle {
  getText(): string;
  getInputSnapshot(): unknown;
  replaceText(text: string, selection?: { start: number; end: number }): void;
  focus(): void;
}
export interface ComposerTarget { serverId: string; agentId: string }

function fiberOf(anchor: unknown): Fiber | null {
  if (!anchor || typeof anchor !== "object") return null;
  const value = anchor as Record<string, unknown>;
  // Modern Fabric ReactNativeElement uses TWO leading underscores. Older
  // Fabric host components and React DOM expose the other handles below.
  // No browser globals are accessed on native clients.
  const fiber = value.__internalInstanceHandle ?? value._internalInstanceHandle ?? value._internalInstanceHandleDEV ?? value._reactInternals ??
    value[Object.keys(value).find((key) => key.startsWith("__reactFiber$")) ?? ""];
  return fiber && typeof fiber === "object" ? fiber as Fiber : null;
}
function handleOf(ref: unknown): ComposerHandle | null {
  if (!ref || typeof ref !== "object") return null;
  const value = (ref as { current?: Partial<ComposerHandle> }).current;
  return value && typeof value.getText === "function" && typeof value.getInputSnapshot === "function" &&
    typeof value.replaceText === "function" && typeof value.focus === "function" ? value as ComposerHandle : null;
}
function scope(props: Record<string, unknown> | null | undefined, target: ComposerTarget): boolean | null {
  if (typeof props?.agentId !== "string" || typeof props.serverId !== "string") return null;
  return props.agentId === target.agentId && props.serverId === target.serverId;
}
function findHandles(root: Fiber, target: ComposerTarget): ComposerHandle[] | null {
  const found = new Set<ComposerHandle>();
  const visited = new Set<Fiber>();
  const stack: Array<{ fiber: Fiber; owned: boolean }> = [{ fiber: root, owned: false }];
  while (stack.length) {
    if (visited.size > 12_000) return null;
    const { fiber, owned } = stack.pop()!;
    if (visited.has(fiber)) continue;
    visited.add(fiber);
    const match = scope(fiber.memoizedProps, target);
    if (match === false || scope(fiber.alternate?.memoizedProps, target) === false) continue;
    const isOwned = match ?? owned;
    if (isOwned) {
      const handle = handleOf(fiber.ref) ?? handleOf(fiber.memoizedProps?.ref);
      if (handle) found.add(handle);
      if (found.size > 1) return null; // Two panes for the same agent: never guess.
    }
    const siblings = new Set<Fiber>();
    for (let child = fiber.child; child && !siblings.has(child); child = child.sibling) {
      siblings.add(child);
      if (visited.has(child)) break;
      stack.push({ fiber: child, owned: isOwned });
    }
  }
  return [...found];
}

export function appendToDraft(draft: string, suggestion: string): string {
  const text = suggestion.trim();
  if (!text || draft.trim() === text || draft.trimEnd().endsWith("\n\n" + text)) return draft;
  return draft.trim() ? draft.trimEnd() + "\n\n" + text : text;
}

/** Best-effort private UI adapter. Incompatible/ambiguous hosts leave the draft untouched. */
export function fillCurrentComposer(anchor: unknown, target: ComposerTarget, suggestion: string): boolean {
  if (!suggestion.trim()) return false;
  try {
    let fiber = fiberOf(anchor);
    const ancestors = new Set<Fiber>();
    for (let depth = 0; fiber && depth < 100 && !ancestors.has(fiber); depth++, fiber = fiber.return ?? null) {
      ancestors.add(fiber);
      if (scope(fiber.memoizedProps, target) === false) return false;
      const handles = findHandles(fiber, target);
      if (handles === null) return false;
      if (!handles.length) continue;
      const handle = handles[0];
      const draft = handle.getText();
      if (typeof draft !== "string" || draft.trimStart().startsWith("/")) return false;
      const next = appendToDraft(draft, suggestion);
      if (next !== draft) handle.replaceText(next, { start: next.length, end: next.length });
      if (handle.getText() !== next) return false;
      handle.focus();
      return true;
    }
  } catch { /* The official client still owns its draft; copy is the fallback. */ }
  return false;
}
