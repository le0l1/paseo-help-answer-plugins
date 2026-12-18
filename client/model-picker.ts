export const AUTO_PROVIDER = "__auto__";
export const DEFAULT_MODEL = "__default__";

export interface ProviderModelEntry {
  readonly id: string;
  readonly label?: string;
  readonly isDefault?: boolean;
  readonly isSelectable?: boolean;
  readonly aliases?: readonly string[];
}

export interface ProviderOptionEntry {
  readonly provider: string;
  readonly label?: string;
  readonly enabled: boolean;
  readonly models?: readonly ProviderModelEntry[];
}

export interface SelectOption {
  readonly label: string;
  readonly value: string;
}

export interface ParsedModelOverride {
  readonly provider: string;
  readonly model: string;
}

export interface ProviderOptionLabels {
  readonly followMetadata: string;
  readonly unavailable: (name: string) => string;
  readonly loading: (name: string) => string;
}

export interface ModelOptionLabels {
  readonly defaultModel: string;
  readonly defaultModelNamed: (name: string) => string;
  readonly unavailable: (name: string) => string;
  readonly loading: (name: string) => string;
}

export function parseModelOverride(value: string): ParsedModelOverride {
  const trimmed = value.trim();
  if (!trimmed) return { provider: AUTO_PROVIDER, model: DEFAULT_MODEL };
  const slash = trimmed.indexOf("/");
  if (slash === -1) return { provider: trimmed, model: DEFAULT_MODEL };
  const provider = trimmed.slice(0, slash).trim();
  if (!provider) return { provider: AUTO_PROVIDER, model: DEFAULT_MODEL };
  return { provider, model: trimmed.slice(slash + 1).trim() };
}

export function formatModelOverride(provider: string, model: string): string {
  const cleanProvider = provider.trim();
  if (!cleanProvider || cleanProvider === AUTO_PROVIDER) return "";
  const cleanModel = model.trim();
  return cleanModel && cleanModel !== DEFAULT_MODEL ? `${cleanProvider}/${cleanModel}` : cleanProvider;
}

export function buildProviderOptions(
  entries: readonly ProviderOptionEntry[],
  currentProvider: string,
  labels: ProviderOptionLabels,
  loading: boolean,
): SelectOption[] {
  const options: SelectOption[] = [{ label: labels.followMetadata, value: AUTO_PROVIDER }];
  const seen = new Set<string>();
  for (const entry of entries) {
    if (!entry.enabled || !entry.provider || seen.has(entry.provider)) continue;
    seen.add(entry.provider);
    options.push({
      label: entry.label?.trim() || entry.provider,
      value: entry.provider,
    });
  }
  const cleanCurrent = currentProvider.trim();
  if (cleanCurrent && cleanCurrent !== AUTO_PROVIDER && !seen.has(cleanCurrent)) {
    const known = entries.find((entry) => entry.provider === cleanCurrent);
    const displayName = known?.label?.trim() || cleanCurrent;
    options.push({
      label: loading && entries.length === 0 ? labels.loading(displayName) : labels.unavailable(displayName),
      value: cleanCurrent,
    });
  }
  return options;
}

export function resolveSelectableModels(
  models: readonly ProviderModelEntry[] | undefined,
  currentModel: string,
): ProviderModelEntry[] {
  if (!models?.length) return [];
  const seen = new Set<string>();
  const result: ProviderModelEntry[] = [];
  for (const model of models) {
    if (!model.id || seen.has(model.id)) continue;
    const isCurrent = currentModel !== "" && currentModel !== DEFAULT_MODEL &&
      (model.id === currentModel || model.label === currentModel || model.aliases?.includes(currentModel));
    if (model.isSelectable === false && !isCurrent) continue;
    seen.add(model.id);
    result.push(model);
  }
  return result;
}

export function matchModelId(models: readonly ProviderModelEntry[], rawModel: string): string {
  const clean = rawModel.trim();
  if (!clean || clean === DEFAULT_MODEL) return DEFAULT_MODEL;
  const matched = models.find(
    (item) => item.id === clean || item.label === clean || item.aliases?.includes(clean),
  );
  return matched ? matched.id : clean;
}

export function buildModelOptions(
  models: readonly ProviderModelEntry[] | undefined,
  currentModel: string,
  labels: ModelOptionLabels,
  loading: boolean,
): { value: string; options: SelectOption[]; selectableCount: number } {
  const selectable = resolveSelectableModels(models, currentModel.trim());
  const matchedValue = matchModelId(selectable, currentModel);
  const defaultEntry = selectable.find((item) => item.isDefault) ?? selectable[0];
  const defaultLabel = defaultEntry
    ? labels.defaultModelNamed(defaultEntry.label?.trim() || defaultEntry.id)
    : labels.defaultModel;
  const options: SelectOption[] = [{ label: defaultLabel, value: DEFAULT_MODEL }];

  const labelCounts = new Map<string, number>();
  for (const item of selectable) {
    const baseLabel = item.label?.trim() || item.id;
    labelCounts.set(baseLabel, (labelCounts.get(baseLabel) ?? 0) + 1);
  }
  for (const item of selectable) {
    const baseLabel = item.label?.trim() || item.id;
    const label = (labelCounts.get(baseLabel) ?? 0) > 1 && baseLabel !== item.id
      ? `${baseLabel} (${item.id})`
      : baseLabel;
    options.push({ label, value: item.id });
  }
  if (matchedValue !== DEFAULT_MODEL && !selectable.some((item) => item.id === matchedValue)) {
    options.push({
      label: loading && selectable.length === 0 ? labels.loading(matchedValue) : labels.unavailable(matchedValue),
      value: matchedValue,
    });
  }
  return { value: matchedValue, options, selectableCount: selectable.length };
}

const POPOVER_MIN_WIDTH = 220;
const POPOVER_MAX_WIDTH = 380;
const POPOVER_MAX_HEIGHT = 320;
const POPOVER_MIN_HEIGHT = 120;
const POPOVER_GAP = 6;
const WINDOW_MARGIN = 12;

export interface TriggerAnchor {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface PopoverPlacement {
  readonly left: number;
  readonly top?: number;
  readonly bottom?: number;
  readonly minWidth: number;
  readonly maxWidth: number;
  readonly maxHeight: number;
}

export function popoverPlacement(
  anchor: TriggerAnchor,
  measuredWidth: number | null,
  windowWidth: number,
  windowHeight: number,
): PopoverPlacement {
  const maxWidth = Math.min(POPOVER_MAX_WIDTH, Math.max(160, windowWidth - WINDOW_MARGIN * 2));
  const minWidth = Math.min(maxWidth, Math.max(POPOVER_MIN_WIDTH, anchor.width));
  const width = Math.min(maxWidth, Math.max(minWidth, measuredWidth ?? minWidth));
  const idealLeft = anchor.x + anchor.width - width;
  const left = Math.max(WINDOW_MARGIN, Math.min(idealLeft, windowWidth - width - WINDOW_MARGIN));
  const spaceBelow = windowHeight - (anchor.y + anchor.height + POPOVER_GAP) - WINDOW_MARGIN;
  const spaceAbove = anchor.y - POPOVER_GAP - WINDOW_MARGIN;
  const openAbove = spaceBelow < 200 && spaceAbove > spaceBelow;
  const availableHeight = openAbove ? spaceAbove : spaceBelow;
  const maxHeight = Math.max(POPOVER_MIN_HEIGHT, Math.min(POPOVER_MAX_HEIGHT, Math.floor(availableHeight)));
  if (openAbove) {
    const bottom = Math.max(WINDOW_MARGIN, Math.floor(windowHeight - anchor.y + POPOVER_GAP));
    return { left, bottom, minWidth, maxWidth, maxHeight };
  }
  const top = Math.max(WINDOW_MARGIN, Math.floor(anchor.y + anchor.height + POPOVER_GAP));
  return { left, top, minWidth, maxWidth, maxHeight };
}
