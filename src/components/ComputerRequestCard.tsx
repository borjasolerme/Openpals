import { useEffect, useRef, useState } from "react";
import { FolderPlus, Monitor, X } from "lucide-react";

import { api } from "@/state/store";
import type { Bot, Message } from "@/state/store-types";
import { t } from "@/lib/i18n";
import { useComputerHere, useLendHere, type LendHere } from "@/lib/lend-here";
import { lendingBridge } from "@/lib/lending";
import { agreedTo, rememberYes } from "@/lib/computer-request-yes";
import { useWorkComputers, type WorkComputer } from "@/lib/work-computers";
import { AskCard, AskError, AskSettledLine, ASK_QUIET_BUTTON, ASK_SECONDARY_BUTTON, askPrimary } from "./AskCard";
import { LendPermissions } from "./work-computer/LendPermissions";
import { Spinner } from "./ui/Spinner";

type CardProps = { botId: string; botName: string; color?: Bot["color"]; threadId: string; message: Message };

const post = (botId: string, messageId: string, action: "resume" | "dismiss", body: object) =>
  api(`/api/bots/${encodeURIComponent(botId)}/connector-cards/${encodeURIComponent(messageId)}/${action}`, { method: "POST", body: JSON.stringify(body) });
const reason = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

/** A bot asks to use the computer the person is on: yes lends it here, in the chat, and the bot carries on by itself. */
export function ComputerRequestCard(props: CardProps) {
  const connector = props.message.connector!;
  if (connector.dismissed || connector.superseded) return null;
  if (connector.status === "connected") return <ConnectedLine {...props} />;
  if (connector.stopped) {
    return <AskSettledLine icon={<X size={13} />} ariaLabel={connector.label}><span className="text-ink-secondary">{connector.label}</span><span> · {t("chat.turnStopped")}</span></AskSettledLine>;
  }
  return <OpenRequest {...props} />;
}

function ConnectedLine({ botId, threadId, message }: CardProps) {
  const connector = message.connector!;
  const { here, update } = useComputerHere();
  const [error, setError] = useState("");
  const target = here?.on && !here.paused ? here.targets.find((entry) => entry.id === connector.computerId) : undefined;
  const turn = () => {
    setError("");
    const bridge = lendingBridge()!;
    void (target!.paused ? bridge.resumeTarget(target!.id) : bridge.pauseTarget(target!.id)).then(update, (cause) => setError(reason(cause)));
  };
  const carryOn = () => void post(botId, message.id, "resume", { threadId, computerId: connector.computerId }).catch((cause) => setError(reason(cause)));
  return (
    <AskSettledLine ariaLabel={connector.label} detail={error && <AskError>{error}</AskError>}
      action={!connector.resumed && !connector.stopped
        ? <button type="button" className={ASK_QUIET_BUTTON} onClick={carryOn}>{t("connectors.card.continueTask")}</button>
        : target && <button type="button" className={ASK_QUIET_BUTTON} onClick={turn}>{t(target.paused ? "lending.resume" : "lending.pause")}</button>}>
      <span className="text-ink-secondary">{connector.label}</span>
      <span> · {t(target?.paused ? "lending.state.paused" : "connectors.card.connected")}</span>
    </AskSettledLine>
  );
}

function OpenRequest({ botId, botName, color, threadId, message }: CardProps) {
  const connector = message.connector!;
  const { computers, loaded, refresh } = useWorkComputers(true);
  const lend = useLendHere({ computers, refresh });
  const [agreed, setAgreed] = useState(() => agreedTo(message.id));
  const [filesDone, setFilesDone] = useState(!connector.files);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const sent = useRef(false);
  const agree = (yes: boolean) => { rememberYes(message.id, yes); setAgreed(yes); };

  const give = async (computerId: string) => {
    if (sent.current) return;
    sent.current = true;
    setSending(true);
    setError("");
    try {
      await post(botId, message.id, "resume", { threadId, computerId });
      rememberYes(message.id, false);
    } catch (cause) {
      sent.current = false;
      agree(false);
      setError(reason(cause));
    } finally {
      setSending(false);
    }
  };
  const ready = agreed && lend?.stage === "ready" ? lend.id : null;
  const settle = useRef(give);
  settle.current = give;
  useEffect(() => { if (ready && filesDone) void settle.current(ready); }, [ready, filesDone]);

  const dismiss = () => {
    agree(false);
    void post(botId, message.id, "dismiss", { threadId }).catch((cause) => setError(reason(cause)));
  };
  const allow = async () => { if (await lend!.start()) agree(true); };
  const others = (computers ?? []).filter((computer) => computer.online && computer.id !== lend?.id);
  const device = lend?.here.device;
  return (
    <AskCard stays ariaLabel={connector.label} icon={<Monitor size={15} />}
      title={device ? t("computerRequest.title", { device }) : t("computerRequest.titleAny")}
      explanation={connector.description || t("computerRequest.asks", { name: botName })}
      onDismiss={dismiss} dismissLabel={t("connectors.card.notNow")}>
      {lend
        ? <HereSteps lend={lend} agreed={agreed} asksFiles={!filesDone} sending={sending} color={color} onAllow={() => void allow()} onFiles={() => setFilesDone(true)} onDismiss={dismiss} />
        : loaded && <Elsewhere computers={others} sending={sending} color={color} onPick={(id) => void give(id)} />}
      {(error || lend?.error) && <AskError>{error || lend?.error}</AskError>}
    </AskCard>
  );
}

function HereSteps({ lend, agreed, asksFiles, sending, color, onAllow, onFiles, onDismiss }: {
  lend: LendHere; agreed: boolean; asksFiles: boolean; sending: boolean; color?: Bot["color"]; onAllow: () => void; onFiles: () => void; onDismiss: () => void;
}) {
  if (!agreed || lend.stage === "off" || lend.stage === "paused") {
    return (
      <div data-computer-request="ask">
        <p className="text-base text-ink-secondary [text-wrap:pretty]">{t("computerRequest.what")}</p>
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          <button type="button" className={ASK_SECONDARY_BUTTON} disabled={lend.pending} onClick={onDismiss}>{t("connectors.card.notNow")}</button>
          <button type="button" disabled={lend.pending} onClick={onAllow} {...askPrimary(color)}>{lend.pending && <Spinner size={14} />}{t("lending.screen.allow")}</button>
        </div>
      </div>
    );
  }
  if (lend.stage === "permissions") return <div data-computer-request="permissions"><LendPermissions lend={lend} /></div>;
  if (lend.stage === "ready" && asksFiles && !sending) {
    return (
      <div data-computer-request="files">
        <p className="text-base text-ink">{t("workPlace.here.files")}</p>
        <p className="mt-0.5 text-base text-ink-secondary">{t("computerRequest.filesHint")}</p>
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          <button type="button" className={ASK_SECONDARY_BUTTON} disabled={lend.pending} onClick={onFiles}>{t("computerRequest.withoutFiles")}</button>
          <button type="button" disabled={lend.pending} onClick={() => void lend.addFolder().then((added) => { if (added) onFiles(); })} {...askPrimary(color)}>
            {lend.pending ? <Spinner size={14} /> : <FolderPlus size={14} />}{t("workPlace.here.choose")}
          </button>
        </div>
      </div>
    );
  }
  return <p role="status" data-computer-request="connecting" className="flex items-center gap-2 text-base text-ink-secondary"><Spinner size={14} />{t("lending.state.connecting")}</p>;
}

/** On a phone or in a browser there is nothing to lend: a computer already connected, or how to lend one. */
function Elsewhere({ computers, sending, color, onPick }: { computers: readonly WorkComputer[]; sending: boolean; color?: Bot["color"]; onPick: (id: string) => void }) {
  return (
    <div data-computer-request="elsewhere">
      <p className="text-base text-ink-secondary [text-wrap:pretty]">{t("server.computer.openThere")}</p>
      {computers.length > 0 && (
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          {computers.map((computer) => (
            <button key={computer.id} type="button" disabled={sending} onClick={() => onPick(computer.id)} {...askPrimary(color)}>{t("workComputer.guide.use", { name: computer.name })}</button>
          ))}
        </div>
      )}
    </div>
  );
}
