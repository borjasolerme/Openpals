import { useEffect, useState } from "react";
import { Check, Loader2, Sparkles } from "lucide-react";

import { api, useStore, type ConfigStatus } from "@/state/store";
import { normalizeImageGenerationUrl, type AvatarImageProvider } from "../../shared/image-generation";
import { Select } from "./Select";
import { Button } from "./ui/Button";
import { Input, TextArea } from "./ui/Input";
import { t } from "@/lib/i18n";
import { productName } from "@/lib/brand";

const PROVIDERS = {
  openai: { label: "OpenAI", keyLabel: "OpenAI image API key", credential: "openaiImageApiKey" },
  xai: { label: "Grok (xAI)", keyLabel: "Grok API key", credential: "xaiApiKey" },
  custom: { label: "Custom", keyLabel: "Custom image API key", credential: "customImageApiKey" },
} as const;


export function AvatarImageGenerator({
  botLabel,
  disabled,
  generating,
  onGenerate,
  onSavingChange,
}: {
  botLabel: string;
  disabled: boolean;
  generating: boolean;
  onGenerate: (direction: string) => Promise<void>;
  onSavingChange: (saving: boolean) => void;
}) {
  const { state, dispatch } = useStore();
  const imageGen = state.config?.imageGen;
  const savedProvider = imageGen?.provider ?? "openai";
  const [providerDraft, setProviderDraft] = useState<AvatarImageProvider | null>(null);
  const [urlDraft, setUrlDraft] = useState<string | null>(null);
  const [modelDraft, setModelDraft] = useState<string | null>(null);
  const [imageKey, setImageKey] = useState("");
  const [direction, setDirection] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const provider = providerDraft ?? savedProvider;
  const customUrl = urlDraft ?? imageGen?.customUrl ?? "";
  const customModel = modelDraft ?? imageGen?.customModel ?? "";
  const providerInfo = PROVIDERS[provider];
  const busy = disabled || generating || saving;
  const keyConfigured = provider === "custom"
    ? imageGen?.customKeyConfigured === true
    : provider === "xai"
      ? (imageGen?.xaiConfigured ?? state.config?.xai?.configured) === true
      : (imageGen?.openaiConfigured ?? (savedProvider === "openai" && imageGen?.configured)) === true;
  const settingsDirty = provider !== savedProvider || (provider === "custom" && (
    customUrl.trim() !== (imageGen?.customUrl ?? "") ||
    customModel.trim() !== (imageGen?.customModel ?? "")
  ));
  const unsaved = settingsDirty || !!imageKey.trim();
  const configured = provider === savedProvider && imageGen?.configured === true;

  useEffect(() => {
    setImageKey("");
  }, [provider]);

  const setPending = (pending: boolean) => {
    setSaving(pending);
    onSavingChange(pending);
  };

  const saveConfig = async (patch: object) => {
    const status: ConfigStatus = await api("/api/config", {
      method: "PUT",
      body: JSON.stringify(patch),
    });
    dispatch({ type: "configStatus", config: status });
  };

  const saveCredential = async (key: string) => {
    const status: ConfigStatus = window.ogb?.setCredential
      ? await window.ogb.setCredential(providerInfo.credential, key)
      : await api("/api/config", {
          method: "PUT",
          body: JSON.stringify(provider === "xai"
            ? { xai: { key } }
            : { imageGen: provider === "custom" ? { customApiKey: key } : { key } }),
        });
    dispatch({ type: "configStatus", config: status });
    setImageKey("");
  };

  const chooseProvider = async (next: AvatarImageProvider) => {
    if (busy) return;
    setProviderDraft(next);
    setImageKey("");
    setUrlDraft(null);
    setModelDraft(null);
    setError(null);
    if (next === "custom") return;
    setPending(true);
    try {
      await saveConfig({ imageGen: { provider: next } });
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : String(saveError));
    } finally {
      setProviderDraft(null);
      setPending(false);
    }
  };

  const saveConnection = async () => {
    if (busy || (provider === "custom" && (!customUrl.trim() || !customModel.trim()))) return;
    if (provider !== "custom" && !imageKey.trim()) return;
    setPending(true);
    setError(null);
    try {
      // Validate the whole connection before replacing its stored credential.
      const url = provider === "custom" ? normalizeImageGenerationUrl(customUrl.trim()) : "";
      const model = customModel.trim();
      if (provider === "custom" && (model.length > 200 || ["\r", "\n", "\0"].some((character) => model.includes(character)))) {
        throw new Error("Use a model ID of at most 200 characters without control characters");
      }
      if (imageKey.trim()) await saveCredential(imageKey.trim());
      if (provider === "custom") {
        await saveConfig({ imageGen: {
          provider,
          customUrl: url,
          customModel: model,
        } });
        setProviderDraft(null);
        setUrlDraft(null);
        setModelDraft(null);
      }
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : String(saveError));
    } finally {
      setPending(false);
    }
  };

  const removeKey = async () => {
    if (busy) return;
    setPending(true);
    setError(null);
    try {
      await saveCredential("");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : String(saveError));
    } finally {
      setPending(false);
    }
  };

  const connectionForm = (
    <div className="space-y-2.5">
      {provider === "custom" && (
        <>
          <label className="block text-sm text-ink-secondary">
            {t("botIdentity.ai.baseUrl")}
            <Input
              size="lg"
              type="url"
              value={customUrl}
              disabled={busy}
              onChange={(event) => setUrlDraft(event.target.value)}
              placeholder="http://127.0.0.1:4000/v1"
              autoComplete="off"
              className="mt-1"
            />
          </label>
          <label className="block text-sm text-ink-secondary">
            {t("botIdentity.ai.imageModel")}
            <Input
              size="lg"
              value={customModel}
              disabled={busy}
              onChange={(event) => setModelDraft(event.target.value)}
              placeholder="Model ID from your image provider"
              autoComplete="off"
              className="mt-1"
            />
          </label>
          <p className="text-xs leading-relaxed text-ink-secondary">
            OpenAI-compatible Images API. localhost refers to the {productName()} server, including when you open this page remotely.
          </p>
        </>
      )}
      <label className="block text-sm text-ink-secondary">
        {t(provider === "openai" ? "botIdentity.ai.openaiKey" : provider === "xai" ? "botIdentity.ai.xaiKey" : "botIdentity.ai.customKey")}{provider === "custom" ? ` (${t("botIdentity.ai.optional")})` : ""}
        <Input
          size="lg"
          type="password"
          value={imageKey}
          disabled={busy}
          onChange={(event) => setImageKey(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void saveConnection();
            }
          }}
          placeholder={keyConfigured ? t("botIdentity.ai.savedKey") : provider === "custom" ? t("botIdentity.ai.keyless") : t("botIdentity.ai.pasteKey")}
          autoComplete="off"
          className="mt-1"
        />
      </label>
      {provider === "xai" && (
        <p className="text-xs leading-relaxed text-ink-secondary">Shares the Grok API key in Settings. Changing or removing it also affects other Grok features.</p>
      )}
      {provider === "custom" && keyConfigured && (
        <p className="text-xs leading-relaxed text-ink-secondary">The saved custom key will be used. Remove it for a keyless connection.</p>
      )}
      <div className="flex items-center justify-end gap-2">
        {keyConfigured && (
          <button type="button" onClick={() => void removeKey()} disabled={busy} className="mr-auto rounded-md py-1.5 text-sm text-ink-secondary hover:text-danger disabled:opacity-50">
            {t("botIdentity.ai.removeKey")}
          </button>
        )}
        <Button
          size="lg"
          onClick={() => void saveConnection()}
          disabled={busy || (provider === "custom" ? !customUrl.trim() || !customModel.trim() || (!unsaved && configured) : !imageKey.trim())}
        >
          {saving ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
          {provider === "custom" ? t("botIdentity.ai.saveConnection") : t("botIdentity.ai.saveKey")}
        </Button>
      </div>
    </div>
  );

  return (
    <div className="mt-5 border-t border-hairline/40 pt-4">
      <div className="flex items-center gap-2 text-base font-medium text-ink">
        <Sparkles size={14} className="text-accent" /> {t("botIdentity.ai.generateWith")}
      </div>
      <label className="mt-3 block text-sm text-ink-secondary">
        {t("botIdentity.ai.provider")}
        <Select value={provider} onChange={(event) => void chooseProvider(event.target.value as AvatarImageProvider)} disabled={busy || !state.config} className="mt-1 w-full">
          {Object.entries(PROVIDERS).map(([value, info]) => <option key={value} value={value}>{info.label}</option>)}
        </Select>
      </label>
      <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
        {provider === "openai" ? t("botIdentity.ai.openaiHint")
          : provider === "xai" ? t("botIdentity.ai.xaiHint")
            : t("botIdentity.ai.customHint")}
        {" "}{t("botIdentity.ai.shared")}
      </p>

      {configured ? (
        <details key={provider} className="mt-3 rounded-lg border border-hairline/40 px-3 py-2">
          <summary className="cursor-pointer text-sm text-ink-secondary">{t("botIdentity.ai.connectionSettings")}</summary>
          <div className="mt-3">{connectionForm}</div>
        </details>
      ) : <div className="mt-3">{connectionForm}</div>}

      <TextArea
        rows={2}
        value={direction}
        disabled={busy}
        onChange={(event) => setDirection(event.target.value.slice(0, 400))}
        maxLength={400}
        placeholder={t("botIdentity.ai.directionPlaceholder", { name: botLabel })}
        aria-label={t("botIdentity.ai.directionLabel")}
        className="mt-3 min-h-18 resize-none"
      />
      <div className="mt-2 flex items-center justify-between gap-3">
        <span className="text-xs tabular-nums text-ink-secondary">{direction.length}/400</span>
        <Button
          variant="primary"
          onClick={() => {
            if (!busy && configured && !unsaved) {
              setError(null);
              void onGenerate(direction.trim());
            }
          }}
          disabled={busy || !configured || unsaved}
        >
          {generating ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
          {generating ? t("botIdentity.ai.generating") : t("botIdentity.ai.generate")}
        </Button>
      </div>
      {unsaved && <p role="status" className="mt-2 text-xs text-ink-secondary">{t("botIdentity.ai.saveBeforeGenerate")}</p>}
      {error && <div role="alert" className="mt-3 text-sm text-danger">{error}</div>}
    </div>
  );
}
