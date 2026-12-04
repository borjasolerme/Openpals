import { useEffect, useRef, useState } from "react";

import { api, useStore, type ConfigStatus } from "@/state/store";
import { liveDisclosure } from "@/lib/call-mode";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { Button } from "./ui/Button";
import { Input } from "./ui/Input";

export function LiveKeySetup({ onSaved, compact = false }: { onSaved: () => void; compact?: boolean }) {
  const { dispatch } = useStore();
  const [key, setKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const save = async () => {
    const value = key.trim();
    if (!value || saving) return;
    setSaving(true);
    setError(null);
    try {
      const status: ConfigStatus = window.ogb?.setCredential
        ? await window.ogb.setCredential("openaiLiveKey", value)
        : await api("/api/config", { method: "PUT", body: JSON.stringify({ live: { key: value } }) });
      dispatch({ type: "configStatus", config: status });
      // The save may finish after the prompt was dismissed; never turn it into a call the user already cancelled.
      if (!mounted.current) return;
      setKey("");
      onSaved();
    } catch (saveError) {
      if (mounted.current) setError(saveError instanceof Error ? saveError.message : String(saveError));
    } finally {
      if (mounted.current) setSaving(false);
    }
  };
  return (
    <form
      className={cn(
        "flex flex-col gap-2.5 rounded-xl border border-hairline bg-panel p-4 text-left",
        compact ? "w-full" : "w-105 max-w-[90vw]",
      )}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="text-lg font-medium text-ink">{t("call.live.keyTitle")}</div>
      <div className="text-base leading-normal text-ink-secondary">{t("call.live.keyExplain")}</div>
      <div className="text-base leading-normal text-ink-secondary">{liveDisclosure()}</div>
      <Input
        size="lg"
        type="password"
        autoComplete="off"
        spellCheck={false}
        value={key}
        onChange={(event) => setKey(event.target.value)}
        placeholder="sk-…"
        aria-label={t("call.live.keyField")}
      />
      {error && <div className="text-sm text-danger">{error}</div>}
      <Button
        variant="primary"
        size="lg"
        type="submit"
        disabled={!key.trim() || saving}
        className="self-start"
      >
        {saving ? t("call.live.keySaving") : compact ? t("common.save") : t("call.live.keySaveAndCall")}
      </Button>
    </form>
  );
}
