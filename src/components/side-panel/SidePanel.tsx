import type { ComponentProps, ReactNode } from "react";
import { ChevronLeft, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { useCaptionChrome } from "../DesktopCapabilities";
import { IconButton } from "../ui/IconButton";
import { RoundButton } from "../ui/RoundButton";

/** What sits in the side column: one header, then the panel's own scrolling body. */
export function SidePanel({ className, ...props }: ComponentProps<"aside">) {
  return <aside className={cn("flex h-full min-w-0 flex-1 flex-col bg-app", className)} {...props} />;
}

export interface SidePanelHeaderProps {
  title?: ReactNode;
  titleId?: string;
  /** On a page opened inside the panel: where the arrow leads. */
  back?: { label: string; onBack: () => void };
  /** Round buttons to the left of Close. */
  actions?: ReactNode;
  closeLabel: string;
  onClose: () => void;
}

export function SidePanelHeader({ title, titleId, back, actions, closeLabel, onClose }: SidePanelHeaderProps) {
  const { dragProps, noDragStyle } = useCaptionChrome();
  return (
    <div {...dragProps} className="relative flex h-15 shrink-0 items-center justify-between gap-2 px-3">
      <div className="flex shrink-0 items-center gap-2" style={noDragStyle}>
        {back && <IconButton data-panel-back label={back.label} icon={<ChevronLeft size={16} className="rtl:-scale-x-100" />} onClick={back.onBack} />}
      </div>
      {title && (
        <h2 id={titleId} className={cn("min-w-0 truncate font-medium text-ink", back ? "absolute inset-x-15 text-center text-base" : "flex-1 ps-1 text-lg")}>{title}</h2>
      )}
      <div className="flex shrink-0 items-center gap-2" style={noDragStyle}>
        {actions}
        <RoundButton data-panel-close label={closeLabel} icon={<X size={18} />} onClick={onClose} />
      </div>
    </div>
  );
}
