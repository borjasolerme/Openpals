import { useEffect, useState } from "react";
import { Gauge } from "lucide-react";

import { t } from "@/lib/i18n";
import { loadLimits, nearLimit, resetTime, useEngineLimits } from "@/lib/limit-resets";
import type { Routine } from "@/lib/routines";
import { failedTurnCause } from "@/lib/failed-turn";
import { api, useStore } from "@/state/store";
import type { Message } from "@/state/store-types";
import { codexUsageLimitReached } from "../../shared/codex-usage-limit";
import { ChatNotice } from "./ChatNotice";
import { Banner } from "./ui/Banner";
import { Button } from "./ui/Button";

/** The stopped turn's "Continue at 3:40 PM when your limit resets": one click sets up a one-time automation in this
 * conversation that picks up where it stopped. Undefined when there is nothing to offer. */
export function useLimitResetContinue(botId: string | undefined, threadId: string | undefined, resetsAt: number | undefined) {
  const { dispatch } = useStore();
  const [state, setState] = useState<"idle" | "working" | "set">("idle");
  if (!botId || !threadId || !resetsAt || resetsAt <= Date.now() || state === "set") return undefined;
  return {
    label: t("chat.limit.continueAt", { time: resetTime(resetsAt) }),
    onClick: () => {
      if (state === "working") return;
      setState("working");
      void api<{ routine?: Routine }>("/api/limit-resets/continue", { method: "POST", body: JSON.stringify({ botId, threadId }) })
        .then((response) => {
          if (response.routine) dispatch({ type: "routinePatched", routine: response.routine });
          setState("set");
        })
        .catch((cause) => {
          setState("idle");
          dispatch({ type: "error", message: cause instanceof Error ? cause.message : String(cause) });
        });
    },
  };
}

const dismissedLimits = new Set<string>();

/** One banner above the message box when the chat's engine is nearly or fully out of usage. Closing it lasts until
 * the limit resets, or until a near limit is reached. */
export function EngineLimitNotice({ engine }: { engine: string | undefined }) {
  const { dispatch } = useStore();
  const limit = useEngineLimits().find((candidate) => candidate.engine === engine);
  const [, setDismissed] = useState(0);
  if (!limit || !nearLimit(limit)) return null;
  const occasion = `${limit.engine}:${limit.blocked}:${limit.resetsAt}`;
  if (dismissedLimits.has(occasion)) return null;
  return (
    <div className="chat-gutter pb-2" data-testid="engine-limit-notice">
      <Banner
        key={occasion}
        tone={limit.blocked ? "danger" : "neutral"}
        icon={Gauge}
        className="mx-auto"
        title={limit.blocked ? t("limits.bannerReached", { engine: limit.name }) : t("limits.bannerUsed", { engine: limit.name, percent: Math.round(limit.usedPercent ?? 0) })}
        body={limit.resetsAt !== null && limit.resetsAt > Date.now() && t("limits.bannerResets", { time: resetTime(limit.resetsAt) })}
        actions={<Button size="sm" title={limit.blocked ? t("limits.blockedHint", { engine: limit.name }) : t("limits.chatHint")} onClick={() => {
          void loadLimits(true);
          dispatch({ type: "toggleAppSettings", open: true, section: "usage" });
        }}>{t("limits.seeUsage")}</Button>}
        onDismiss={() => { dismissedLimits.add(occasion); setDismissed((count) => count + 1); }}
      />
    </div>
  );
}

/** A usage-limit refusal whose reset time has passed stays in the transcript as evidence, collapsed, not as a current
 * blocker: the reset passing does not prove today's quota is available again. Null while the refusal is still current. */
export function usePastLimitNotice(tool: NonNullable<Message["tool"]>, messageAt: number | undefined) {
  const at = tool.limitResetsAt;
  const [clock, setClock] = useState(Date.now);
  useEffect(() => {
    if (typeof at !== "number" || !Number.isFinite(at)) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      const remaining = at - Date.now();
      if (remaining <= 0) {
        setClock(Date.now());
        return;
      }
      timer = setTimeout(arm, Math.min(remaining + 1_000, 2_147_483_647));
    };
    arm();
    return () => { if (timer) clearTimeout(timer); };
  }, [at]);
  if (typeof at !== "number" || !Number.isFinite(at) || typeof messageAt !== "number" || messageAt > at || clock < at) return null;
  const cause = failedTurnCause(tool.name) ?? tool.name;
  if (!codexUsageLimitReached(cause)) return null;
  return (
    <ChatNotice details={cause}>{t("chat.error.pastUsageLimit")}</ChatNotice>
  );
}
