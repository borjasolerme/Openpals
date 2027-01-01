import { useEffect, useState } from "react";
import { Monitor } from "lucide-react";
import { t } from "@/lib/i18n";
import { lendingBridge, type LendingState } from "@/lib/lending";
import type { WorkComputer } from "@/lib/work-computers";
import { Card } from "../bot-panel/rows";
import { Button } from "../ui/Button";

/** The computer this desktop app runs on, while its window shows another computer's server; null anywhere else. */
export function useComputerHere(): LendingState | null {
  const bridge = lendingBridge();
  const remote = bridge !== null && window.ogb?.app?.ownPage !== true;
  const [state, setState] = useState<LendingState | null>(null);
  useEffect(() => {
    if (!bridge || !remote) return;
    let alive = true;
    void bridge.state().then((next) => { if (alive) setState(next); }).catch(() => {});
    return () => { alive = false; };
  }, [bridge, remote]);
  return state;
}

export function alreadyLent(here: Pick<LendingState, "name">, computers: readonly Pick<WorkComputer, "name" | "online">[] | null): boolean {
  return (computers ?? []).some((computer) => computer.online && computer.name === here.name);
}

/** Lends the computer the person is on, without a link to carry: the desktop app asks them, then joins this server. */
export function UseThisComputer({ here, link }: { here: LendingState; link: () => Promise<string | null> }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const use = async () => {
    setPending(true);
    setError("");
    try {
      const url = await link();
      if (url) await lendingBridge()!.addLink(url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setPending(false);
    }
  };
  return (
    <Card>
      <div className="flex flex-col items-start gap-2 px-3.5 py-3" data-use-this-computer>
        <p className="text-sm text-ink-secondary [text-wrap:pretty]">{t("workComputer.guide.here.hint", { device: here.device })}</p>
        <Button size="sm" variant="primary" className="gap-1.5" pending={pending} onClick={() => void use()}>
          <Monitor size={14} />{t("workComputer.guide.here.use", { device: here.device })}
        </Button>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Card>
  );
}
