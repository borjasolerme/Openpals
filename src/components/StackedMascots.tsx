import { Users } from "lucide-react";
import { cn } from "@/lib/cn";
import type { Bot } from "@/state/store-types";
import { BotAvatar } from "./Avatar";

type Size = "mini" | "small" | "large" | "icon" | "tile";

const SIZES = {
  mini: { slot: "size-6", single: 24, pair: 16 },
  small: { slot: "size-8", single: 32, pair: 20 },
  large: { slot: "size-9", single: 36, pair: 26 },
  icon: { slot: "size-12", single: 44, pair: 30 },
  tile: { slot: "size-15", single: 60, pair: 38 },
} as const satisfies Record<Size, { slot: string; single: number; pair: number }>;

export function StackedMascots({ members, size = "small", live = false }: {
  members: Bot[];
  size?: Size;
  /** They blink and look at the pointer. */
  live?: boolean;
}) {
  const { slot: slotSize, single: singleSize, pair } = SIZES[size];
  if (members.length <= 1) {
    const b = members[0];
    return (
      <div className={cn("flex shrink-0 items-center justify-center", slotSize)}>
        {b ? <BotAvatar bot={b} size={singleSize} animated={live} resting /> : <Users size={24} className="text-ink-secondary" />}
      </div>
    );
  }
  const shown = members.slice(0, 2);
  const extra = members.length - shown.length;
  return (
    <div className={cn("flex shrink-0 items-center justify-center", slotSize)}>
      <div className="flex items-center -space-x-2.5">
        {shown.map((b) => (
          <BotAvatar key={b.id} bot={b} size={pair} animated={live} resting />
        ))}
        {extra > 0 && (
          <span className="z-10 flex size-4 items-center justify-center rounded-full border border-hairline/40 bg-raised text-xs font-medium text-ink-secondary">
            +{extra}
          </span>
        )}
      </div>
    </div>
  );
}
