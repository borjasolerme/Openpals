import type { ComponentProps, ReactNode } from "react";
import { Minimize2 } from "lucide-react";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { useCaptionChrome, useDesktopCapabilities } from "./DesktopCapabilities";
import { Button } from "./ui/Button";
import { IconButton } from "./ui/IconButton";

/** A bot's computer over the whole window: black, a thin bar above the screen and its controls below. */
export const COMPUTER_STAGE = "fixed inset-0 z-[65] flex flex-col bg-black text-white outline-none";

/** Where the screen sits between the two bars. */
export const COMPUTER_STAGE_SCREEN = "relative mx-2 min-h-0 flex-1 overflow-hidden rounded-lg";

export function ComputerStageTop({ label, status, onExit, exitRef }: { label: string; status: ReactNode; onExit: () => void; exitRef?: ComponentProps<"button">["ref"] }) {
  const { dragProps, noDragStyle } = useCaptionChrome();
  const macInset = useDesktopCapabilities().capabilities.windowChrome === "mac-inset";
  return (
    <header {...dragProps} className={cn("flex h-11 shrink-0 items-center gap-3 px-3", macInset && "pl-21.5")}>
      <span className="min-w-0 truncate text-base font-medium">{label}</span>
      <span className="flex shrink-0 items-center gap-1.5 text-sm text-white/65">{status}</span>
      <span className="ml-auto shrink-0" style={noDragStyle}>
        <IconButton ref={exitRef} label={t("desktopViewer.exitFullscreen")} onClick={onExit} icon={<Minimize2 size={16} aria-hidden="true" />} className="text-white/75 hover:bg-white/15 hover:text-white" />
      </span>
    </header>
  );
}

export function ComputerStageBottom({ children }: { children: ReactNode }) {
  return <footer className="flex min-h-13 shrink-0 flex-wrap items-center justify-center gap-2 px-3 py-2">{children}</footer>;
}

/** The one action of the stage, white on black in every skin. */
export function ComputerStageButton({ className, ...props }: ComponentProps<typeof Button>) {
  return <Button {...props} className={cn("border-transparent bg-white text-black hover:bg-white/85 hover:text-black", className)} />;
}
