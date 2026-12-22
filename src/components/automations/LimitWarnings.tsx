import { useState } from "react";
import { Gauge } from "lucide-react";

import { t } from "@/lib/i18n";
import { dueBeforeReset, limitLine, nearLimitEngines, useEngineLimits, type EngineLimit } from "@/lib/limit-resets";
import type { Routine } from "@/lib/routines";
import { api, useStore } from "@/state/store";
import { Banner } from "../ui/Banner";
import { Button } from "../ui/Button";
import { ErrorLine } from "../ui/ErrorLine";

/** Each engine near its limit, with the automations due before it resets and one button that moves just their next
 * run to after the reset. */
export function LimitWarnings({ botFilter = "all" }: { botFilter?: string }) {
  const { state, dispatch } = useStore();
  const engines = nearLimitEngines(useEngineLimits());
  const [busy, setBusy] = useState<string | null>(null);
  const [moved, setMoved] = useState<string | null>(null);
  const [error, setError] = useState("");
  if (!engines.length) return null;
  const botEngine = (botId: string) => state.bots.find((bot) => bot.id === botId)?.modelSelection?.instanceId;
  const routines = state.routines.filter((routine) => botFilter === "all" || routine.botId === botFilter);
  const move = async (limit: EngineLimit, due: Routine[]) => {
    setBusy(limit.engine);
    setError("");
    try {
      for (const routine of due) {
        const response = await api<{ routine: Routine }>("/api/limit-resets/after-reset", { method: "POST", body: JSON.stringify({ routineId: routine.id, engine: limit.engine }) });
        dispatch({ type: "routinePatched", routine: response.routine });
      }
      setMoved(limit.engine);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(null);
    }
  };
  return (
    <section aria-label={t("limits.title")} className="mb-4 space-y-2">
      {engines.map((limit) => {
        const due = dueBeforeReset(routines, botEngine, limit);
        return (
          <div key={limit.engine} data-limit-warning={limit.engine}>
            <Banner
              tone={limit.blocked ? "danger" : "neutral"}
              icon={Gauge}
              title={<span className="tabular-nums">{limitLine(limit)}</span>}
              body={due.length > 0 ? t(due.length === 1 ? "limits.dueOne" : "limits.dueMany", { count: due.length }) : moved === limit.engine && t("limits.moved")}
              actions={due.length > 0 && <Button size="sm" disabled={busy === limit.engine} onClick={() => void move(limit, due)}>{t("limits.moveAfterReset")}</Button>}
            />
          </div>
        );
      })}
      {error && <ErrorLine>{error}</ErrorLine>}
    </section>
  );
}
