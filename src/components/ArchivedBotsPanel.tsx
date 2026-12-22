import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";

import { t } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { api, openBot, useStore } from "@/state/store";
import type { Bot } from "@/state/store-types";

import { BotAvatar } from "./Avatar";
import { ConfirmDialog } from "./ConfirmDialog";
import { Button } from "./ui/Button";
import { Dialog, DialogBody, DialogHeader, DialogPanel } from "./ui/Dialog";

export type BotConfirmKind = "archive" | "delete";

export function botConfirmCopy(kind: BotConfirmKind, name: string) {
  return kind === "archive"
    ? {
        title: t("sidebar.confirm.archiveTitle", { name }),
        body: t("sidebar.confirm.archiveBody", { name }),
        confirmLabel: t("sidebar.bot.archive"),
        tone: "neutral" as const,
      }
    : {
        title: t("sidebar.confirm.deleteTitle", { name }),
        body: t("sidebar.confirm.deleteBody", { name }),
        confirmLabel: t("common.delete"),
        tone: "danger" as const,
      };
}

/** The dialog that asks before a bot is archived or deleted. */
export function botConfirmProps(confirm: { kind: BotConfirmKind; bot: Bot } | null, act: {
  archive: (bot: Bot) => void;
  remove: (bot: Bot) => void;
}) {
  return {
    open: confirm !== null,
    ...(confirm ? botConfirmCopy(confirm.kind, confirm.bot.name) : botConfirmCopy("archive", "")),
    onConfirm: () => {
      if (!confirm) return;
      if (confirm.kind === "archive") act.archive(confirm.bot);
      else act.remove(confirm.bot);
    },
  };
}

export function archivedDeleteAllCopy() {
  return {
    title: t("sidebar.archived.deleteAllTitle"),
    body: t("sidebar.archived.deleteAllBody"),
    confirmLabel: t("sidebar.archived.deleteAll"),
    tone: "danger" as const,
  };
}

export function ArchivedBotRow({
  bot,
  restoring,
  deleting,
  disabled,
  onRestore,
  onDelete,
}: {
  bot: Bot;
  restoring: boolean;
  deleting: boolean;
  disabled: boolean;
  onRestore: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex min-h-20.5 items-center gap-3 border-b border-hairline/35 px-1 py-3">
      <BotAvatar bot={bot} state="happy" size={42} animated={false} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-lg font-medium text-ink">{bot.name}</div>
        <div className="mt-0.5 truncate text-base text-ink-secondary">{bot.title || t("sidebar.archived.botFallback")}</div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <Button onClick={onRestore} disabled={disabled || deleting} pending={restoring}>
          {t("sidebar.archived.restore")}
        </Button>
        <Button
          variant="ghost"
          onClick={onDelete}
          disabled={disabled}
          pending={deleting}
          aria-label={t("sidebar.archived.deleteAria", { name: bot.name })}
          className="text-danger"
        >
          <Trash2 size={13} />
          {t("common.delete")}
        </Button>
      </div>
    </div>
  );
}

export function ArchivedBotsPanel({
  bots,
  onClose,
}: {
  bots: Bot[];
  onClose: () => void;
}) {
  const { state, dispatch } = useStore();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [restoringAll, setRestoringAll] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Bot | "all" | null>(null);
  const [error, setError] = useState("");
  const deleting = bots.some((bot) => Boolean(state.deletingBots[bot.id]));
  const busy = restoringAll || Boolean(busyId) || deleting;
  const locked = busy || Boolean(pendingDelete);

  useEffect(() => {
    if (bots.length === 0) onClose();
  }, [bots.length, onClose]);

  const restore = async (bot: Bot) => {
    setBusyId(bot.id);
    setError("");
    try {
      const response = await api(`/api/bots/${bot.id}`, {
        method: "PATCH",
        body: JSON.stringify({ hidden: false }),
      });
      dispatch({ type: "botPatched", bot: response.bot });
      openBot(dispatch, response.bot);
      toast({ text: t("sidebar.archived.restored", { name: bot.name }) });
      if (bots.length === 1) onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusyId(null);
    }
  };

  const restoreAll = async () => {
    setRestoringAll(true);
    setError("");
    try {
      const responses = await Promise.all(
        bots.map((bot) =>
          api(`/api/bots/${bot.id}`, {
            method: "PATCH",
            body: JSON.stringify({ hidden: false }),
          }),
        ),
      );
      for (const response of responses) dispatch({ type: "botPatched", bot: response.bot });
      const first = responses[0]?.bot;
      if (first) openBot(dispatch, first);
      toast({
        text: bots.length === 1
          ? t("sidebar.archived.restoredOne")
          : t("sidebar.archived.restoredMany", { count: bots.length }),
      });
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setRestoringAll(false);
    }
  };

  return (
    <Dialog open onClose={onClose} busy={busy}>
      {(panelRef, close) => <DialogPanel ref={panelRef} size="xl">
        <DialogHeader title={t("sidebar.archived.title")} description={t("sidebar.archived.subtitle")} onClose={close} closeLabel={t("sidebar.archived.close")} closeDisabled={locked} />
        <DialogBody>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="flex-1 text-sm text-ink-tertiary">{t("sidebar.archived.count", { count: bots.length })}</span>
            {bots.length > 1 && <Button onClick={() => void restoreAll()} disabled={locked} pending={restoringAll}>{t("sidebar.archived.restoreAll")}</Button>}
            {bots.length > 0 && <Button variant="ghost" onClick={() => setPendingDelete("all")} disabled={locked} className="text-danger">
              <Trash2 size={13} />
              {t("sidebar.archived.deleteAll")}
            </Button>}
          </div>
          <div className="grid grid-cols-1 gap-x-8 md:grid-cols-2">
            {bots.map((bot) => (
              <ArchivedBotRow
                key={bot.id}
                bot={bot}
                restoring={busyId === bot.id}
                deleting={Boolean(state.deletingBots[bot.id])}
                disabled={locked}
                onRestore={() => void restore(bot)}
                onDelete={() => setPendingDelete(bot)}
              />
            ))}
          </div>
          {error && <div role="alert" className="mt-4 rounded-lg bg-danger/10 px-3 py-2 text-base text-danger">{error}</div>}
        </DialogBody>
      <ConfirmDialog
        open={pendingDelete !== null}
        {...(pendingDelete === "all"
          ? archivedDeleteAllCopy()
          : botConfirmCopy("delete", pendingDelete?.name ?? ""))}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (!pendingDelete) return;
          const target = pendingDelete;
          setPendingDelete(null);
          if (target === "all") {
            for (const bot of bots) dispatch({ type: "deleteBot", botId: bot.id });
            return;
          }
          dispatch({ type: "deleteBot", botId: target.id });
        }}
      />
      </DialogPanel>}
    </Dialog>
  );
}
