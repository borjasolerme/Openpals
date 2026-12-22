import { useEffect, useRef, useState } from "react";
import { Hand, RefreshCw, Send } from "lucide-react";
import type RFB from "@novnc/novnc";
import { cn } from "@/lib/cn";
import { connectDesktop, typeOnDesktop } from "@/lib/desktop-connection";
import { t } from "@/lib/i18n";
import { COMPUTER_STAGE, COMPUTER_STAGE_SCREEN, ComputerStageBottom, ComputerStageButton, ComputerStageTop } from "./ComputerStage";
import { Button } from "./ui/Button";
import { Spinner } from "./ui/Spinner";
import { IconButton } from "./ui/IconButton";
import { Input } from "./ui/Input";

type Connection = "connecting" | "connected" | "disconnected";

/** The computer the person took control of, live and drivable where they were watching it. */
export function LiveDesktop({ target, threadId, name, poster, expanded, onExpandedChange, onHandBack, handingBack, onUnreachable }: {
  target: string;
  threadId: string;
  name: string;
  /** The last watched frame, shown until the first live one arrives. */
  poster: string | null;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  onHandBack: () => void;
  handingBack: boolean;
  /** The desktop never came up, so the person cannot drive it. */
  onUnreachable: () => void;
}) {
  const screen = useRef<HTMLDivElement>(null);
  const rfb = useRef<RFB | null>(null);
  const [connection, setConnection] = useState<Connection>("connecting");
  const [attempt, setAttempt] = useState(0);
  const [text, setText] = useState("");
  const live = useRef(false);
  const unreachable = useRef(onUnreachable);
  unreachable.current = onUnreachable;

  useEffect(() => {
    const controller = new AbortController();
    let client: RFB | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const lost = () => {
      setConnection("disconnected");
      if (!live.current) unreachable.current();
      else if (attempt === 0) retry = setTimeout(() => setAttempt(1), 1_000);
    };
    setConnection("connecting");
    void connectDesktop(screen.current!, target, {
      threadId,
      signal: controller.signal,
      events: {
        connected: () => {
          live.current = true;
          setConnection("connected");
        },
        disconnected: lost,
      },
    }).then((connected) => {
      if (controller.signal.aborted) return connected.disconnect();
      client = connected;
      rfb.current = connected;
    }, () => { if (!controller.signal.aborted) lost(); });
    return () => {
      controller.abort();
      clearTimeout(retry);
      client?.disconnect();
      if (rfb.current === client) rfb.current = null;
    };
  }, [target, threadId, attempt]);

  useEffect(() => {
    if (connection === "connected") rfb.current?.focus({ preventScroll: true });
  }, [expanded, connection]);

  const label = t("computer.viewerTitle", { name });

  return (
    <div
      data-live-desktop
      data-state={connection}
      data-expanded={expanded ? "true" : undefined}
      className={cn(expanded ? COMPUTER_STAGE : "relative h-full w-full")}
      onKeyDown={(event) => {
        if (expanded && event.key === "Escape" && !(event.target instanceof HTMLCanvasElement)) onExpandedChange(false);
      }}
    >
      {expanded && (
        <ComputerStageTop
          label={label}
          status={<><span className="size-1.5 rounded-full bg-success" aria-hidden="true" />{t("computer.inControl")}</>}
          onExit={() => onExpandedChange(false)}
        />
      )}
      <div className={expanded ? COMPUTER_STAGE_SCREEN : "relative h-full w-full overflow-hidden bg-inset"}>
        {poster && connection !== "connected" && (
          <img src={poster} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-contain opacity-50" />
        )}
        <div ref={screen} role="application" aria-label={label} className="absolute inset-0" />
        {connection === "connecting" && (
          <div role="status" className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 text-sm text-ink-secondary">
            <Spinner size={16} />
            {t("desktopViewer.connecting")}
          </div>
        )}
        {connection === "disconnected" && (
          <div role="alert" className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-2 bg-card/95 p-3 text-center text-sm text-ink-secondary">
            <span>{t("desktopViewer.disconnected")}</span>
            <Button onClick={() => setAttempt((value) => value + 1)}>
              <RefreshCw size={13} aria-hidden="true" />
              {t("desktopViewer.reconnect")}
            </Button>
          </div>
        )}
      </div>
      {expanded && (
        <ComputerStageBottom>
          <form
            className="flex min-w-0 items-center gap-1"
            onSubmit={(event) => {
              event.preventDefault();
              if (!rfb.current || connection !== "connected" || !text) return;
              typeOnDesktop(rfb.current, text);
              setText("");
            }}
          >
            <Input
              value={text}
              onChange={(event) => setText(event.target.value)}
              maxLength={4096}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              placeholder={t("desktopViewer.text")}
              aria-label={t("desktopViewer.text")}
              className="w-60 border-transparent bg-white/12 text-white placeholder:text-white/55 max-sm:w-36"
            />
            <IconButton type="submit" disabled={connection !== "connected" || !text} label={t("desktopViewer.send")} icon={<Send size={14} aria-hidden="true" />} className="text-white/75 hover:bg-white/15 hover:text-white" />
          </form>
          <ComputerStageButton pending={handingBack} onClick={onHandBack}>
            <Hand size={14} aria-hidden="true" />
            {t("computer.handBack")}
          </ComputerStageButton>
        </ComputerStageBottom>
      )}
    </div>
  );
}
