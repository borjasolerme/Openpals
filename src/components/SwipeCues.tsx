import { Reply } from "lucide-react";
import { formatTime } from "@/state/store";

/** What swiping the transcript uncovers beside a message: its time on the far side, the reply arrow on the near one. */
export function SwipeCues({ at }: { at: number }) {
  return (
    <>
      <span aria-hidden="true" className="swipe-time absolute start-full top-1/2 -translate-y-1/2 whitespace-nowrap ps-4 text-sm font-medium tabular-nums text-ink-tertiary">{formatTime(at)}</span>
      <span aria-hidden="true" className="swipe-reply absolute end-full top-1/2 me-1.5 size-6 -translate-y-1/2 items-center justify-center text-ink-tertiary">
        <Reply size={24} strokeWidth={1.5} className="rtl:-scale-x-100" />
      </span>
    </>
  );
}
