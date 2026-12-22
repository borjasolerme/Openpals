import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";

/** 24 lines of message text and the gaps between them. */
const FOLD_HEIGHT = 712;

/** Folds a message taller than `FOLD_HEIGHT` behind a "show more" button. `reveal` unfolds it: a found word is inside. */
export function MessageFold({ reveal, children }: { reveal?: number; children: ReactNode }) {
  const content = useRef<HTMLDivElement>(null);
  const [tall, setTall] = useState(false);
  const [expanded, setExpanded] = useState(false);
  useLayoutEffect(() => {
    const element = content.current;
    if (!element) return;
    const measure = () => setTall(element.scrollHeight > FOLD_HEIGHT);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useEffect(() => { if (reveal !== undefined) setExpanded(true); }, [reveal]);
  const folded = tall && !expanded;
  return (
    <>
      <div data-folded={folded || undefined} className={cn(folded && "max-h-178 overflow-hidden [mask-image:linear-gradient(to_bottom,black_calc(100%-60px),transparent)]")}>
        <div ref={content}>{children}</div>
      </div>
      {tall && (
        <button type="button" aria-expanded={expanded} onClick={() => setExpanded(folded)} className="mt-1 flex items-center gap-1 text-base opacity-80 hover:opacity-100">
          {t(folded ? "chat.showMore" : "chat.showLess")}
          <ChevronDown size={14} aria-hidden="true" className={cn(expanded && "rotate-180")} />
        </button>
      )}
    </>
  );
}
