import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

type IconButtonVariant = "ghost" | "secondary" | "primary" | "danger";
/** sm 24px, md 28px, lg 32px. */
type IconButtonSize = "sm" | "md" | "lg";

export interface IconButtonProps extends Omit<ComponentProps<"button">, "children" | "aria-label"> {
  /** What the button does, read by screen readers and shown as its tooltip. */
  label: string;
  icon: ReactNode;
  size?: IconButtonSize;
  variant?: IconButtonVariant;
  /** Drawn as switched on, as a toggled panel. */
  active?: boolean;
  /** A dot at its corner: something new behind it, or something wrong. */
  dot?: "accent" | "danger";
}

export function iconButtonClass(size: IconButtonSize = "md", className?: string, variant: IconButtonVariant = "ghost"): string {
  return cn("ui-icon-button", variant !== "ghost" && `ui-icon-button-${variant}`, size !== "md" && `ui-icon-button-${size}`, className);
}

/** A round button holding one icon; `label` is its accessible name and tooltip. */
export function IconButton({ label, icon, size = "md", variant = "ghost", active = false, dot, className, type = "button", title, ...props }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={title ?? label}
      data-selected={active ? "" : undefined}
      className={iconButtonClass(size, className, variant)}
      {...props}
    >
      {icon}
      {dot && <span aria-hidden="true" data-tone={dot} className="ui-icon-button-dot" />}
    </button>
  );
}
