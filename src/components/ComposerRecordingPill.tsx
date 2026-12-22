import { useEffect, useState } from "react";

import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { clock } from "./LiveCallBar";

const BAR_DELAYS = ["", "[animation-delay:80ms]", "[animation-delay:160ms]", "[animation-delay:40ms]", "[animation-delay:120ms]"];

/** Takes the mic's place while dictating: how long it has listened, bars that jump as words are heard, and a click that
 * stops. */
export function ComposerRecordingPill({ heard, onStop }: { heard: number; onStop: () => void }) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const startedAt = Date.now();
    const timer = window.setInterval(() => setElapsed(Date.now() - startedAt), 250);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <button
      type="button"
      data-composer-recording
      onClick={onStop}
      aria-label={t("composer.dictation.stop")}
      title={t("composer.dictation.stopHint")}
      className="ui-pill shrink-0 animate-fade-in px-2.5"
    >
      <span aria-hidden="true" className="size-2.5 shrink-0 rounded-xs bg-ink" />
      <span aria-hidden="true" className="text-lg tabular-nums">{clock(elapsed)}</span>
      <span key={heard} aria-hidden="true" className="flex h-[13px] items-center gap-0.5">
        {BAR_DELAYS.map((delay, index) => (
          <span key={index} className={cn("h-[3px] w-0.5 rounded-full bg-ink-secondary", heard > 0 && "animate-heard", delay)} />
        ))}
      </span>
    </button>
  );
}
