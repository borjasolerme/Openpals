import { useState } from "react";
import { Check, Copy, Download, Loader2, RefreshCw, X } from "lucide-react";

import { t } from "@/lib/i18n";
import { useCopyFeedback } from "@/lib/copy-text";
import { api, useStore } from "@/state/store";
import type { InstanceInfo } from "@/state/store-types";
import { Button } from "./ui/Button";
import { IconButton } from "./ui/IconButton";

const UPDATE_COMMAND = "claude update";

type Phase =
  | { kind: "ask" }
  | { kind: "updating" }
  | { kind: "updated"; version: string }
  | { kind: "manual" }
  | { kind: "failed"; error: string };

export function ClaudeUpdatePrompt({
  instance,
  onRetry,
}: {
  instance: InstanceInfo;
  onRetry?: () => void;
}) {
  const { refreshInstances } = useStore();
  const [phase, setPhase] = useState<Phase>({ kind: "ask" });
  const { state: copyState, copy: copyCommand } = useCopyFeedback(UPDATE_COMMAND);
  const copyLabel = t(copyState === "failed" ? "common.copyFailed" : "chat.claudeUpdate.copy");

  const update = () => {
    if (phase.kind === "updating") return;
    setPhase({ kind: "updating" });
    api<{ version: string }>(`/api/instances/${encodeURIComponent(instance.instanceId)}/claude-update`, {
      method: "POST",
      body: JSON.stringify({}),
    })
      .then(async ({ version }) => {
        setPhase({ kind: "updated", version });
        await Promise.resolve(refreshInstances()).catch(() => {});
      })
      .catch((error: unknown) =>
        setPhase({ kind: "failed", error: error instanceof Error ? error.message : String(error) }),
      );
  };

  const retry = onRetry && (
    <Button onClick={onRetry}>
      <RefreshCw size={12} aria-hidden="true" /> {t("chat.retry")}
    </Button>
  );

  return (
    <div className="mt-2 rounded-lg border border-hairline/30 bg-card/60 px-3 py-2.5 text-base text-ink" role="group" aria-label={t("chat.claudeUpdate.aria")}>
      {phase.kind === "ask" && (
        <>
          <p className="leading-relaxed">{t("chat.claudeUpdate.offer")}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button variant="primary" onClick={update}>
              <Download size={12} aria-hidden="true" /> {t("chat.claudeUpdate.doIt")}
            </Button>
            <Button onClick={() => setPhase({ kind: "manual" })}>
              {t("chat.claudeUpdate.myself")}
            </Button>
          </div>
        </>
      )}
      {phase.kind === "updating" && (
        <p className="flex items-center gap-2 text-ink-secondary" aria-live="polite">
          <Loader2 size={13} className="animate-spin" aria-hidden="true" /> {t("chat.claudeUpdate.updating")}
        </p>
      )}
      {phase.kind === "updated" && (
        <>
          <p className="flex items-center gap-1.5 text-success" aria-live="polite">
            <Check size={13} aria-hidden="true" /> {t("engines.claudeUpdated", { version: phase.version })}
          </p>
          {retry && <div className="mt-2">{retry}</div>}
        </>
      )}
      {(phase.kind === "manual" || phase.kind === "failed") && (
        <>
          {phase.kind === "failed" && <p className="mb-1.5 break-words text-danger">{phase.error}</p>}
          <p className="leading-relaxed text-ink-secondary">{t("chat.claudeUpdate.manual")}</p>
          <div className="mt-1.5 flex items-center gap-1 rounded-md bg-inset/60 px-2 py-1 font-mono text-sm">
            <span className="flex-1 select-all">{UPDATE_COMMAND}</span>
            <IconButton
              size="sm"
              onClick={copyCommand}
              label={copyLabel}
              icon={copyState === "copied" ? <Check size={13} className="text-success" /> : copyState === "failed" ? <X size={13} className="text-danger" /> : <Copy size={13} />}
            />
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {retry}
            {phase.kind === "failed" && (
              <Button onClick={update}>
                {t("chat.claudeUpdate.tryAgain")}
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
