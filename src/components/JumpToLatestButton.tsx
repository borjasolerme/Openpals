import type { CSSProperties } from "react";
import { ArrowDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { IconButton } from "./ui/IconButton";

export function JumpToLatestButton({ onClick, className, style }: { onClick: () => void; className?: string; style?: CSSProperties }) {
  return (
    <div
      className={cn("animate-pop-in absolute left-1/2 z-10 -translate-x-1/2 rounded-full border border-hairline/40 bg-raised shadow-base", className)}
      style={style}
    >
      <IconButton
        onClick={onClick}
        label={t("chat.jumpToLatestAria")}
        title={t("chat.jumpToLatest")}
        icon={<ArrowDown size={18} aria-hidden="true" />}
        className="size-9 text-ink"
      />
    </div>
  );
}
