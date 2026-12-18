import { useEffect, useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { usePaseo, useSettings, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import { SettingsSection, SettingsCard, SettingsSwitch, SettingsSelect, SettingsInput, SettingsAction } from "@getpaseo/plugin/client/ui";
import { preferences, type Preferences } from "../shared/contracts";
import { DEFAULT_PROMPT_TEMPLATE, DEFAULT_SYSTEM_PROMPT } from "../shared/prompt";
import { useReplyTranslation } from "./i18n";
import {
  AUTO_PROVIDER,
  DEFAULT_MODEL,
  buildModelOptions,
  buildProviderOptions,
  formatModelOverride,
  parseModelOverride,
  type ProviderModelEntry,
  type ProviderOptionEntry,
} from "./model-picker";
import { ScrollableSelect } from "./scrollable-select";

export function ReplySettings({ theme, layout }: PluginSurfaceProps) {
  const paseo = usePaseo();
  const settings = useSettings(preferences);
  const [draft, setDraft] = useState<Preferences | null>(null);
  const [revision, setRevision] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const [providerEntries, setProviderEntries] = useState<readonly ProviderOptionEntry[]>([]);
  const [providersLoading, setProvidersLoading] = useState(true);
  const [providersError, setProvidersError] = useState<string | null>(null);
  const [modelsByProvider, setModelsByProvider] = useState<Record<string, readonly ProviderModelEntry[]>>({});
  const [modelsLoadingProvider, setModelsLoadingProvider] = useState<string | null>(null);
  const [modelsErrorByProvider, setModelsErrorByProvider] = useState<Record<string, string | null>>({});
  const { locale, t } = useReplyTranslation(draft?.uiLanguage ?? (settings.status === "ready" ? settings.values.uiLanguage : "auto"));

  useEffect(() => {
    if (settings.status === "ready" && !dirty) {
      setDraft(settings.values); setRevision(settings.revision);
    }
  }, [settings.status, settings.status === "ready" ? settings.revision : null, dirty]);

  useEffect(() => {
    let canceled = false;
    const loadSnapshot = async (initialLoad: boolean) => {
      if (initialLoad) setProvidersLoading(true);
      let loadedEntries: readonly ProviderOptionEntry[] | null = null;
      try {
        const snapshot = await paseo.providers.snapshot();
        if (canceled) return;
        loadedEntries = snapshot.entries;
        setProviderEntries(snapshot.entries);
        setProvidersError(null);
      } catch {
        // Fall through to waitForReady below.
      }
      if (initialLoad && typeof paseo.providers.waitForReady === "function") {
        try {
          const ready = await paseo.providers.waitForReady({ timeoutMs: 8000 });
          if (canceled) return;
          loadedEntries = ready.entries;
          setProviderEntries(ready.entries);
          setProvidersError(null);
        } catch {
          if (canceled) return;
          if (!loadedEntries) setProvidersError("load_failed");
        }
      } else if (!loadedEntries) {
        setProvidersError("load_failed");
      }
      if (!canceled) setProvidersLoading(false);
    };
    void loadSnapshot(true);
    const unsubscribe = typeof paseo.providers.subscribe === "function"
      ? paseo.providers.subscribe(() => {
          void loadSnapshot(false);
        })
      : undefined;
    return () => {
      canceled = true;
      unsubscribe?.();
    };
  }, [paseo]);

  const parsedOverride = useMemo(
    () => parseModelOverride(draft?.modelOverride ?? ""),
    [draft?.modelOverride],
  );
  const selectedProvider = parsedOverride.provider;
  const hasExplicitProvider = selectedProvider !== AUTO_PROVIDER;
  const selectedProviderEntry = useMemo(
    () => (hasExplicitProvider ? providerEntries.find((entry) => entry.provider === selectedProvider) : undefined),
    [providerEntries, selectedProvider, hasExplicitProvider],
  );
  const selectedProviderDisabled = Boolean(selectedProviderEntry && !selectedProviderEntry.enabled);

  useEffect(() => {
    if (!hasExplicitProvider || selectedProviderDisabled) {
      setModelsLoadingProvider(null);
      return;
    }
    if (typeof paseo.providers.listModels !== "function") {
      setModelsLoadingProvider(null);
      return;
    }
    let canceled = false;
    setModelsLoadingProvider(selectedProvider);
    void paseo.providers.listModels(selectedProvider).then(
      (result) => {
        if (canceled) return;
        if (result.models) {
          setModelsByProvider((current) => ({ ...current, [selectedProvider]: result.models! }));
        }
        setModelsErrorByProvider((current) => ({ ...current, [selectedProvider]: result.error ?? null }));
      },
      () => {
        if (canceled) return;
        setModelsErrorByProvider((current) => ({ ...current, [selectedProvider]: "load_failed" }));
      },
    ).finally(() => {
      if (!canceled) {
        setModelsLoadingProvider((current) => (current === selectedProvider ? null : current));
      }
    });
    return () => {
      canceled = true;
    };
  }, [paseo, selectedProvider, hasExplicitProvider, selectedProviderDisabled]);

  const providerOptions = useMemo(
    () => buildProviderOptions(providerEntries, selectedProvider, {
      followMetadata: t("followMetadata"),
      unavailable: (value) => t("savedOptionUnavailable", { value }),
      loading: (value) => t("savedOptionLoading", { value }),
    }, providersLoading),
    [providerEntries, selectedProvider, providersLoading, locale],
  );

  const selectedProviderModels = hasExplicitProvider
    ? (modelsByProvider[selectedProvider] ?? selectedProviderEntry?.models)
    : undefined;
  const loadingSelectedModels = hasExplicitProvider && (
    modelsLoadingProvider === selectedProvider || (providersLoading && !selectedProviderModels?.length)
  );
  const modelChoice = useMemo(
    () => buildModelOptions(selectedProviderModels, parsedOverride.model, {
      defaultModel: t("providerDefaultModel"),
      defaultModelNamed: (model) => t("providerDefaultModelNamed", { model }),
      unavailable: (value) => t("savedOptionUnavailable", { value }),
      loading: (value) => t("savedOptionLoading", { value }),
    }, loadingSelectedModels),
    [selectedProviderModels, parsedOverride.model, loadingSelectedModels, locale],
  );

  const change = <Key extends keyof Preferences>(key: Key, value: Preferences[Key]) => {
    setDraft((current) => current ? { ...current, [key]: value } : current);
    setDirty(true); setSaved(false);
  };
  const muted = { color: theme.colors.foregroundMuted, fontSize: 13 };
  if (settings.status === "invalid") return <View style={{ gap: 12 }}>
    <Text style={muted}>{t("invalidSettings")}</Text>
    <SettingsAction label={t("resetSettings")} actionLabel={t("reset")} onPress={() => void settings.reset()} />
  </View>;
  if (!draft) return <Text style={muted}>{t(settings.status === "error" ? "disconnectedSettings" : "loadingSettings")}</Text>;

  const providerHint = providersLoading && providerEntries.length === 0
    ? t("loadingProviders")
    : t("modelProviderHint");
  const providerError = providersError
    ? t("providerLoadFailed")
    : selectedProviderDisabled
      ? t("providerDisabledHint")
      : null;

  const rawModelError = hasExplicitProvider ? modelsErrorByProvider[selectedProvider] : null;
  const modelError = rawModelError && modelChoice.selectableCount === 0
    ? (rawModelError === "load_failed" ? t("modelLoadFailed") : rawModelError)
    : null;
  const modelHint = loadingSelectedModels && modelChoice.selectableCount === 0
    ? t("loadingModels")
    : !loadingSelectedModels && !modelError && !selectedProviderDisabled && modelChoice.selectableCount === 0
      ? t("noModelsAvailable")
      : parsedOverride.model !== DEFAULT_MODEL
        ? t("selectedModelHint", { value: draft.modelOverride })
        : t("modelChoiceHint");

  return <View accessibilityLanguage={locale} style={{ gap: 24 }}>
    <Text style={muted}>{t("settingsIntro")}</Text>
    <SettingsSection title={t("appearance")}>
      <SettingsCard>
        <SettingsSelect label={t("uiLanguage")} hint={t("uiLanguageHint")} value={draft.uiLanguage}
          options={[{ label: t("followPaseo"), value: "auto" }, { label: t("chinese"), value: "zh-CN" }, { label: t("english"), value: "en" }]}
          onValueChange={(value) => change("uiLanguage", value)} />
      </SettingsCard>
    </SettingsSection>
    <SettingsSection title={t("title")}>
      <SettingsCard>
        <SettingsSwitch label={t("automatic")} hint={t("automaticHint")}
          value={draft.automatic} onValueChange={(value) => change("automatic", value)} />
        <SettingsSelect label={t("count")} value={String(draft.count)}
          options={[2, 3, 4, 5].map((count) => ({ label: t("countOption", { count }), value: String(count) }))}
          onValueChange={(value) => change("count", Number(value))} />
        <SettingsSelect label={t("replyLanguage")} value={draft.language}
          options={[{ label: t("followConversation"), value: "auto" }, { label: t("simplifiedChinese"), value: "zh-CN" }, { label: t("english"), value: "en" }]}
          onValueChange={(value) => change("language", value)} />
      </SettingsCard>
    </SettingsSection>
    <SettingsSection title={t("model")} info={t("modelInfo")}>
      <SettingsCard>
        <ScrollableSelect
          label={t("modelProvider")}
          hint={providerHint}
          error={providerError}
          value={selectedProvider}
          options={providerOptions}
          theme={theme}
          compact={layout.compact}
          onValueChange={(nextProvider) => {
            if (nextProvider === selectedProvider) return;
            change("modelOverride", formatModelOverride(nextProvider, DEFAULT_MODEL));
          }}
        />
        {hasExplicitProvider && (
          <ScrollableSelect
            label={t("modelChoice")}
            hint={modelHint}
            error={modelError}
            value={modelChoice.value}
            options={modelChoice.options}
            disabled={selectedProviderDisabled}
            theme={theme}
            compact={layout.compact}
            onValueChange={(nextModel) => {
              change("modelOverride", formatModelOverride(selectedProvider, nextModel));
            }}
          />
        )}
        <SettingsInput key={"instructions-" + revision} label={t("instructions")}
          hint={t("instructionsHint")} initialValue={draft.instructions}
          onChangeText={(value) => change("instructions", value)} />
      </SettingsCard>
    </SettingsSection>
    <SettingsSection title={t("defaultPrompt")} info={t("defaultPromptInfo")}>
      <ScrollView style={{ maxHeight: 300, borderRadius: 8, borderWidth: 1, borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface1 }} contentContainerStyle={{ padding: 14 }} nestedScrollEnabled>
        <Text selectable testID="help-answer-default-prompt" accessibilityLanguage="en"
          style={{ color: theme.colors.foreground, fontFamily: "monospace", fontSize: 12, lineHeight: 19 }}>
          {"SYSTEM\n" + DEFAULT_SYSTEM_PROMPT + "\n\nUSER\n" + DEFAULT_PROMPT_TEMPLATE}
        </Text>
      </ScrollView>
    </SettingsSection>
    <SettingsSection title={t("context")}>
      <SettingsCard>
        <SettingsSelect label={t("history")} value={String(draft.historyTurns)}
          options={[1, 2, 4, 6, 8, 10].map((count) => ({ label: t(count === 1 ? "turn" : "turns", { count }), value: String(count) }))}
          onValueChange={(value) => change("historyTurns", Number(value))} />
        <SettingsSelect label={t("timeout")} value={String(draft.timeoutSeconds)}
          options={[10, 15, 20, 25].map((count) => ({ label: t("seconds", { count }), value: String(count) }))}
          onValueChange={(value) => change("timeoutSeconds", Number(value))} />
      </SettingsCard>
    </SettingsSection>
    <SettingsCard>
      <SettingsAction label={t(settings.saving ? "saving" : saved ? "saved" : "saveSettings")}
        actionLabel={t("save")} disabled={!dirty || settings.saving} onPress={() => void (async () => {
          if (await settings.save(draft, revision)) { setDirty(false); setSaved(true); }
        })()} />
      <SettingsAction label={t("resetSettings")} actionLabel={t("reset")} disabled={settings.saving}
        onPress={() => void (async () => { if (await settings.reset()) { setDirty(false); setSaved(false); } })()} />
    </SettingsCard>
    {settings.saveError && <Text accessibilityRole="alert" style={{ color: theme.colors.statusDanger }}>
      {settings.saveError}{" "}{t("saveErrorHint")}
    </Text>}
  </View>;
}
