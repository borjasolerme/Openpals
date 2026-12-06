import { useRef, useState } from "react";
import { api, useStore, type ConfigStatus } from "@/state/store";
import { t } from "@/lib/i18n";
import { SettingRow } from "./SettingsPrimitives";
import { Select } from "./Select";

export function ThreadConcurrencySettings() {
  const { state, dispatch } = useStore();
  const confirmed = state.config?.threads?.maxConcurrentPerBot ?? 3;
  const [pending, setPending] = useState<number | null>(null);
  const [error, setError] = useState("");
  const saving = useRef(false);
  const save = async (limit: number) => {
    if (saving.current || limit === confirmed) return;
    saving.current = true;
    setPending(limit);
    setError("");
    try {
      const config: ConfigStatus = await api("/api/config", {
        method: "PATCH",
        body: JSON.stringify({ threads: { maxConcurrentPerBot: limit } }),
      });
      dispatch({ type: "configStatus", config });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("settings.threads.error"));
    } finally {
      saving.current = false;
      setPending(null);
    }
  };
  return (
    <SettingRow title={t("settings.threads.title")} subtitle={<span id="thread-concurrency-help">{t("settings.threads.subtitle")}</span>}
      message={error ? <p role="alert" className="text-danger">{error}</p> : pending !== null ? <p role="status" className="text-ink-secondary">{t("settings.threads.saving")}</p> : null}>
      <Select size="sm" className="w-full max-w-60" id="thread-concurrency" value={pending ?? confirmed} disabled={pending !== null}
        aria-label={t("settings.threads.label")}
        aria-describedby="thread-concurrency-help"
        onChange={(event) => void save(Number(event.target.value))}>
        {Array.from({ length: 16 }, (_, i) => i + 1).map((limit) => <option key={limit} value={limit}>{limit}</option>)}
      </Select>
    </SettingRow>
  );
}
