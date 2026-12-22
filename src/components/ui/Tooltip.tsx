import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { placeFloating, viewportSize, type Placement } from "@/lib/floating";
import { shortcutKeys } from "@/lib/keyboard-shortcuts";
import { TitleTips, type TitleTip } from "@/lib/title-tips";

function TipCard({ tip }: { tip: TitleTip & { leaving: boolean } }) {
  const ref = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<Placement | null>(null);
  useLayoutEffect(() => {
    const card = ref.current;
    if (!card) return;
    card.showPopover?.();
    setPlacement(placeFloating(tip.anchor.getBoundingClientRect(), { width: card.offsetWidth, height: card.offsetHeight }, viewportSize(),
      { side: "top", align: "center", gap: 8 }));
  }, [tip.anchor, tip.text]);
  const keys = tip.shortcut ? shortcutKeys(tip.shortcut) : undefined;
  return (
    <div
      ref={ref}
      role="tooltip"
      popover="manual"
      data-side={placement?.side}
      style={{ left: placement?.left ?? 0, top: placement?.top ?? 0, visibility: placement ? undefined : "hidden" }}
      className={cn("pointer-events-none fixed inset-auto m-0 flex w-max max-w-75 items-baseline gap-3 overflow-visible rounded-md border-[0.5px] border-line bg-menu px-1.5 py-1 text-sm text-ink shadow-base",
        tip.leaving ? "animate-menu-out" : placement && "animate-menu-in")}
    >
      <span className="min-w-0 whitespace-pre-line break-words">{tip.text}</span>
      {keys && <span className="shrink-0 text-ink-tertiary">{keys.join(" ")}</span>}
    </div>
  );
}

/**
 * Draws every element's `title` as our own tooltip, after a short wait or at once next to one just shown. Add
 * `data-shortcut` with a shortcut's id to show its keys beside the text. Mounted once.
 */
export function TooltipLayer() {
  const [tip, setTip] = useState<(TitleTip & { leaving: boolean }) | null>(null);
  useEffect(() => {
    const tips = new TitleTips(setTip);
    return () => tips.stop();
  }, []);
  return tip && <TipCard key={tip.id} tip={tip} />;
}
