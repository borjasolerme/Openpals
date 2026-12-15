import { useEffect, useState } from "react";
import type { NudgesState } from "../../shared/nudges";
import { nudgesEnabled } from "@/lib/feature-flags";
import { t } from "@/lib/i18n";
import { api, useStore, type ConfigStatus } from "@/state/store";
import { BotAvatar } from "./Avatar";
import { SettingRow, Switch } from "./SettingsPrimitives";

export function NudgesRow() {
  const { state, dispatch } = useStore();
  const on = nudgesEnabled(state.config);
  const [offBots, setOffBots] = useState<string[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    api<NudgesState>("/api/nudges").then((next) => { if (alive) setOffBots(next.offBots); }, () => {});
    return () => { alive = false; };
  }, []);

  const save = async (task: () => Promise<void>) => {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      await task();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("settings.nudges.error"));
    } finally {
      setSaving(false);
    }
  };
  const toggle = () => save(async () => {
    const config: ConfigStatus = await api("/api/config", { method: "PATCH", body: JSON.stringify({ features: { nudges: !on } }) });
    dispatch({ type: "configStatus", config });
  });
  const toggleBot = (botId: string, botOn: boolean) => save(async () => {
    const next = await api<NudgesState>(`/api/nudges/bots/${encodeURIComponent(botId)}`, { method: "POST", body: JSON.stringify({ on: botOn }) });
    setOffBots(next.offBots);
  });

  return (
    <SettingRow title={t("settings.nudges.title")} subtitle={t("settings.nudges.subtitle")} message={error ? <span role="alert" className="text-danger">{error}</span> : undefined}>
      <div className="flex flex-col items-end gap-2">
        <Switch checked={on} disabled={saving} aria-label={t("settings.nudges.title")} onClick={toggle} />
        {on && offBots && state.bots.length > 1 && (
          <ul className="flex flex-col items-end gap-1.5">
            {state.bots.map((bot) => {
              const botOn = !offBots.includes(bot.id);
              return (
                <li key={bot.id} className="flex items-center gap-2 text-sm text-ink-secondary">
                  <BotAvatar bot={bot} size={18} animated={false} label="" />
                  <span className="max-w-40 truncate">{bot.name}</span>
                  <Switch checked={botOn} disabled={saving} aria-label={t("settings.nudges.botAria", { name: bot.name })} onClick={() => toggleBot(bot.id, !botOn)} />
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </SettingRow>
  );
}
