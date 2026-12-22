import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/cn";
import { preloadConnectedApps } from "@/lib/connected-apps";
import { reserveConnectionPage } from "@/lib/connector-oauth";
import { t } from "@/lib/i18n";
import { mcpSignInLink } from "@/lib/mcp-sign-in";
import { api } from "@/state/store";
import type { GrokPlanApp } from "../../shared/grok-import";
import { Spinner } from "./ui/Spinner";

const LINE = "text-base leading-relaxed text-ink-secondary";

/** The apps a moved Bot used, by name: one this knows is a Connect button for the matching app in Connected apps. */
export function GrokMoveApps({ apps }: { apps: readonly GrokPlanApp[] }) {
  const [connected, setConnected] = useState<ReadonlySet<string>>(new Set());
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const opening = useRef(false);
  const known = apps.filter((app) => app.toolkit);
  const others = apps.filter((app) => !app.toolkit);

  useEffect(() => {
    if (!known.length) return;
    let live = true;
    const refresh = () => void preloadConnectedApps(true).then((inventory) => {
      if (live) setConnected(new Set(Object.entries(inventory.services).flatMap(([slug, status]) => (status.connected ? [slug] : []))));
    });
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      live = false;
      window.removeEventListener("focus", refresh);
    };
  }, [known.length]);

  const connect = async (app: GrokPlanApp & { toolkit: string }) => {
    if (opening.current) return;
    opening.current = true;
    const launch = reserveConnectionPage();
    setBusy(app.toolkit);
    setError("");
    try {
      const answer = await api<{ url?: unknown }>(`/api/connectors/${encodeURIComponent(app.toolkit)}/authorize`, { method: "POST" });
      const url = mcpSignInLink(typeof answer.url === "string" ? answer.url : null);
      if (!url) throw new Error(t("connectors.invalidAuthorizationUrl"));
      if (!await launch.open(url)) throw new Error(t("connectors.popupBlockedContinue"));
      setOpened((current) => new Set(current).add(app.toolkit));
    } catch (cause) {
      setError(t("grokMove.connectFailed", { app: app.name, reason: cause instanceof Error ? cause.message : String(cause) }));
    } finally {
      launch.cancel();
      opening.current = false;
      setBusy(null);
    }
  };

  if (!apps.length) return null;
  return (
    <section data-grok-move-apps className="flex flex-col gap-1.5">
      <p className={LINE}>{apps.length === 1 ? t("grokMove.appsOne") : t("grokMove.appsMany", { count: apps.length })}</p>
      {known.length > 0 && (
        <ul className="flex flex-col gap-1">
          {known.map((app) => {
            const toolkit = app.toolkit!;
            return (
              <li key={toolkit} data-grok-move-app={toolkit} className="flex items-center justify-between gap-3 text-lg">
                <span className="min-w-0 break-words text-ink">{app.name}</span>
                {connected.has(toolkit) ? (
                  <span className="inline-flex shrink-0 items-center gap-1.5 text-base text-ink-secondary"><Check size={15} />{t("grokMove.connected")}</span>
                ) : (
                  <button type="button" data-grok-move-connect={toolkit} disabled={busy !== null} onClick={() => void connect({ ...app, toolkit })}
                    className={cn("ui-button min-h-8 shrink-0 px-3 text-base", "inline-flex items-center gap-2")}>
                    {busy === toolkit && <Spinner size={14} />}
                    {opened.has(toolkit) ? t("grokMove.connectAgain") : t("grokMove.connect")}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {others.length > 0 && <p data-grok-move-apps-by-name className={LINE}>{t("grokMove.appsByName", { names: others.map((app) => app.name).join(", ") })}</p>}
      {error && <p role="alert" className="text-base leading-relaxed text-danger">{error}</p>}
    </section>
  );
}
