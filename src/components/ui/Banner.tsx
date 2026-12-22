import type { ReactNode } from "react";
import { CircleAlert, CircleCheck, Info, TriangleAlert, X, type LucideIcon } from "lucide-react";
import { useLeave } from "@/hooks/use-leave";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { IconButton } from "./IconButton";

export type BannerTone = "neutral" | "info" | "success" | "warning" | "danger";

const TONES = {
  neutral: { Icon: Info, ink: "text-ink-secondary" },
  info: { Icon: Info, ink: "text-accent" },
  success: { Icon: CircleCheck, ink: "text-success" },
  warning: { Icon: TriangleAlert, ink: "text-warning" },
  danger: { Icon: CircleAlert, ink: "text-danger" },
} as const;

export interface BannerProps {
  tone?: BannerTone;
  /** In place of the tone's own icon. */
  icon?: LucideIcon;
  title: ReactNode;
  /** More to read, under the title: the banner then takes its taller shape. */
  body?: ReactNode;
  actions?: ReactNode;
  /** Shows a close button; runs once the banner has left. */
  onDismiss?: () => void;
  dismissLabel?: string;
  className?: string;
}

/** Something about the page that stays until it is dealt with. The tone colours the icon; the words stay in plain ink. */
export function Banner({ tone = "info", icon, title, body, actions, onDismiss, dismissLabel = t("common.close"), className }: BannerProps) {
  const { leaving, leave } = useLeave(() => onDismiss?.());
  const { ink } = TONES[tone];
  const Icon = icon ?? TONES[tone].Icon;
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      data-tone={tone}
      className={cn("flex min-h-10 w-full max-w-192 border-[0.5px] border-line bg-menu text-lg leading-5 text-ink",
        body ? "items-start gap-3 rounded-4xl p-3" : "items-center gap-2 rounded-xl py-1 pe-2 ps-3",
        leaving ? "animate-notice-out" : "animate-notice-in", className)}
    >
      <Icon size={20} aria-hidden="true" className={cn("shrink-0", ink)} />
      <div className={cn("min-w-0 flex-1 break-words", !body && "py-1")}>
        <div>{title}</div>
        {body && <div className="mt-0.5 text-base text-ink-secondary">{body}</div>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-1">{actions}</div>}
      {onDismiss && <IconButton size="sm" label={dismissLabel} onClick={leave} icon={<X size={14} />} />}
    </div>
  );
}
