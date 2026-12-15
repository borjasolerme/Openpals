import { useState } from "react";

import { automationIdeasEnabled } from "@/lib/feature-flags";
import { openAutomationIdeas, reviewAutomationIdeasNow } from "@/lib/automation-ideas";
import { t } from "@/lib/i18n";
import { api, useStore, type ConfigStatus } from "@/state/store";
import { SettingRow, Switch } from "./SettingsPrimitives";
import { Button } from "./ui/Button";

export function AutomationIdeasRow() {
  const { state, dispatch } = useStore();
  const on = automationIdeasEnabled(state.config);
  const [saving, setSaving] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [message, setMessage] = useState("");

  const toggle = async () => {
    if (saving) return;
    setSaving(true);
    setMessage("");
    try {
      const config: ConfigStatus = await api("/api/config", { method: "PATCH", body: JSON.stringify({ features: { automationIdeas: !on } }) });
      dispatch({ type: "configStatus", config });
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : t("settings.automationIdeas.error"));
    } finally {
      setSaving(false);
    }
  };

  const reviewNow = async () => {
    if (reviewing) return;
    setReviewing(true);
    setMessage(t("settings.automationIdeas.reviewing"));
    try {
      const settled = await reviewAutomationIdeasNow();
      if (settled.ideas.length) {
        setMessage("");
        openAutomationIdeas();
      } else {
        setMessage(t("settings.automationIdeas.nothing"));
      }
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : t("settings.automationIdeas.error"));
    } finally {
      setReviewing(false);
    }
  };

  return (
    <SettingRow title={t("settings.automationIdeas.title")} subtitle={t("settings.automationIdeas.subtitle")} message={message || undefined}>
      <div className="flex items-center gap-3">
        {on && (
          <Button variant="secondary" size="sm" disabled={reviewing} onClick={reviewNow}>
            {t("settings.automationIdeas.reviewNow")}
          </Button>
        )}
        <Switch checked={on} disabled={saving} aria-label={t("settings.automationIdeas.title")} onClick={toggle} />
      </div>
    </SettingRow>
  );
}

