import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronDown } from "lucide-react";
import { APP_REPOSITORY, openExternalLink } from "@/lib/app-links";
import { cn } from "@/lib/cn";
import { copyText, type CopyFeedback } from "@/lib/copy-text";
import { t } from "@/lib/i18n";
import { makeLendLink, type PairingLink } from "@/lib/lend-here";
import { testWorkComputer, useWorkComputers, type ConnectionTest, type WorkComputer } from "@/lib/work-computers";
import { api } from "@/state/store";
import { Card } from "../bot-panel/rows";
import { Button } from "../ui/Button";
import { Spinner } from "../ui/Spinner";

/** The newest Openpals for Mac, with the first-open steps. */
const INSTALL_GUIDE = `${APP_REPOSITORY}/releases/latest`;

/** A computer new to this guide: online now, and not online when the guide opened. */
export function newlyConnected(computers: readonly WorkComputer[] | null, onlineAtOpen: ReadonlySet<string>): WorkComputer | null {
  return (computers ?? []).find((computer) => computer.online && !onlineAtOpen.has(computer.id)) ?? null;
}

/** What the guide waits for: the link pasted there, the person's yes there, macOS's screen permissions, or nothing. */
export type GuideStatus = "paste" | "turnOn" | "screen" | "ready";
export function guideStatus({ claimed, computer }: { claimed: boolean; computer: Pick<WorkComputer, "screenReady"> | null }): GuideStatus {
  if (computer) return computer.screenReady === false ? "screen" : "ready";
  return claimed ? "turnOn" : "paste";
}

function OnAMac({ opened = false }: { opened?: boolean }) {
  const [open, setOpen] = useState(opened);
  return (
    <>
      <Button size="sm" variant="ghost" className="gap-1 self-start" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        {t("workComputer.guide.step3.mac")}<ChevronDown size={13} className={cn("transition-transform", open && "rotate-180")} />
      </Button>
      {open && (
        <ol className="list-decimal space-y-1 rounded-lg bg-inset py-2.5 pr-3 pl-8 text-sm text-ink" data-allow-steps>
          <li>{t("workComputer.guide.allow.step1")}</li>
          <li>{t("workComputer.guide.allow.step2")}</li>
          <li>{t("workComputer.guide.allow.step3")}</li>
          <li>{t("workComputer.guide.allow.step4")}</li>
        </ol>
      )}
    </>
  );
}

function PairingLinkView({ link }: { link: PairingLink }) {
  const [copied, setCopied] = useState<CopyFeedback>("idle");
  if (!link.url) {
    return (
      <div className="flex flex-col gap-1.5 text-base text-ink-secondary" data-pairing-link>
        <p>{t("workComputer.guide.step2.noLink")}</p>
        <p className="font-mono text-ink" data-pairing-code>{t("workComputer.guide.step2.code", { code: link.code })}</p>
      </div>
    );
  }
  const url = link.url;
  return (
    <div data-pairing-link>
      <Button variant="primary" onClick={() => void copyText(url).then((result) => { if (result !== "empty") setCopied(result); })}>
        {t(copied === "copied" ? "workComputer.guide.step2.copied" : copied === "failed" ? "common.copyFailed" : "workComputer.guide.step2.copy")}
      </Button>
    </div>
  );
}

function Connected({ computer, screen, onUse }: { computer: WorkComputer; screen: boolean; onUse: (id: string) => void }) {
  const [test, setTest] = useState<ConnectionTest | "testing" | null>(null);
  const runTest = async () => {
    setTest("testing");
    setTest(await testWorkComputer(computer.id).catch((cause) => ({ ok: false as const, error: cause instanceof Error ? cause.message : String(cause) })));
  };
  return (
    <div className="flex flex-col gap-3 px-3.5 py-3" data-guide-connected>
      <div className="text-base font-medium text-ink">{t(screen ? "workComputer.guide.screen" : "workComputer.guide.ready", { name: computer.name })}</div>
      {screen && (computer.platform === "darwin" ? <OnAMac opened /> : <p className="text-sm text-ink-secondary">{t("workComputer.guide.screenOther")}</p>)}
      <div className="flex flex-wrap gap-2">
        <Button variant={screen ? "secondary" : "primary"} onClick={() => onUse(computer.id)}>{t("workComputer.guide.use", { name: computer.name })}</Button>
        <Button variant="ghost" className="gap-1.5" pending={test === "testing"} onClick={() => void runTest()}>
          {t(test === "testing" ? "workComputer.guide.testing" : "workComputer.guide.test")}
        </Button>
      </div>
      {test && test !== "testing" && (test.ok ? (
        <div className="flex flex-col gap-1.5 text-sm" data-connection-test="ok">
          <p className="text-success">{t("workComputer.guide.testOk", { name: computer.name })}</p>
          {test.image && <img alt={t("workComputer.guide.testImage", { name: computer.name })} src={`data:${test.image.mimeType};base64,${test.image.data}`}
            className="max-h-40 w-auto self-start rounded-lg border border-hairline/40" />}
        </div>
      ) : <p role="alert" className="text-sm text-danger" data-connection-test="failed">{t("workComputer.guide.testFailed", { error: test.error })}</p>)}
    </div>
  );
}

/** Whether the link was used: gone from the open pairings before it expired. */
function usePairingClaimed(link: PairingLink | null, watching: boolean): boolean {
  const [claimed, setClaimed] = useState(false);
  useEffect(() => {
    setClaimed(false);
    if (!link || !watching) return;
    let alive = true;
    const check = () => void api<{ pairings: Array<{ id: string }> }>("/api/auth/pairing").then((answer) => {
      if (alive && Date.now() < link.expiresAt && !answer.pairings.some((pairing) => pairing.id === link.id)) setClaimed(true);
    }).catch(() => {});
    check();
    const timer = setInterval(check, 3_000);
    return () => { alive = false; clearInterval(timer); };
  }, [link, watching]);
  return claimed;
}

/**
 * "Add a computer": a Mac mini, a laptop, a desktop PC or a VM with a desktop. A link made here is pasted in Openpals
 * there; that computer asks once and lends itself, and this says what is still missing until it is ready.
 */
export function AddComputerGuide({ known, onBack, onUse }: { known: readonly string[]; onBack: () => void; onUse: (id: string) => void }) {
  const { computers } = useWorkComputers(true);
  const onlineAtOpen = useRef<Set<string> | null>(null);
  if (onlineAtOpen.current === null && computers !== null) onlineAtOpen.current = new Set(computers.filter((computer) => computer.online).map((computer) => computer.id));
  const [link, setLink] = useState<PairingLink | null>(null);
  const [making, setMaking] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const asked = useRef(false);
  const connected = newlyConnected(computers, onlineAtOpen.current ?? new Set(known));
  const expired = link ? link.expiresAt <= now : false;
  const claimed = usePairingClaimed(link, !connected);
  const status = guideStatus({ claimed, computer: connected });
  const makeLink = async () => {
    setMaking(true);
    setError("");
    try {
      setLink(await makeLendLink());
      setNow(Date.now());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setMaking(false);
    }
  };
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void makeLink();
  }, []);
  useEffect(() => {
    if (!link) return;
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, [link]);

  return (
    <div className="flex flex-col gap-2" data-add-computer-guide data-guide-status={status}>
      <Button variant="ghost" size="sm" className="gap-1.5 self-start" onClick={onBack}><ArrowLeft size={14} />{t("workComputer.back")}</Button>
      <Card>
        {connected ? <Connected computer={connected} screen={status === "screen"} onUse={onUse} /> : (
          <div className="flex flex-col items-start gap-3 px-3.5 py-3">
            {link?.url !== null && <div className="flex flex-col gap-1">
              <div className="text-lg font-medium text-ink">{t("workComputer.guide.pasteThere")}</div>
              <p className="text-base text-ink-secondary [text-wrap:pretty]">{t("workComputer.guide.pasteWhere")}</p>
            </div>}
            {link && !expired && !claimed && <PairingLinkView key={link.id} link={link} />}
            {making && <p className="flex items-center gap-2 text-base text-ink-secondary"><Spinner size={13} />{t("workComputer.guide.step2.creating")}</p>}
            {!making && !claimed && (expired || error) && <Button onClick={() => void makeLink()}>{t("workComputer.guide.step2.again")}</Button>}
            {error && <p role="alert" className="text-base text-danger">{error}</p>}
            {link && !expired && (
              <p role="status" className="flex items-center gap-2 text-base text-ink-secondary" data-guide-waiting={status}>
                <Spinner size={13} />{t(status === "turnOn" ? "workComputer.guide.waitingYes" : "workComputer.guide.waitingOther")}
              </p>
            )}
          </div>
        )}
      </Card>
      {!connected && (
        <p className="px-3 text-base text-ink-secondary">
          {t("workComputer.guide.noApp")}{" "}
          <a href={INSTALL_GUIDE} target="_blank" rel="noreferrer" className="text-accent-text hover:underline"
            onClick={(event) => { event.preventDefault(); void openExternalLink(INSTALL_GUIDE).catch(() => {}); }}>{t("workComputer.guide.step1.download")}</a>
        </p>
      )}
    </div>
  );
}
