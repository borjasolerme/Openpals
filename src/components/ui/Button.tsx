import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";
import { Spinner } from "./Spinner";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "destructive";
/** sm 24px, md 32px, lg 36px. */
export type ControlSize = "sm" | "md" | "lg";

export interface ButtonLook {
  variant?: ButtonVariant;
  size?: ControlSize;
}

/** The button's classes, for an `<a>` or `<label>` that must look like one. */
export function buttonClass({ variant = "secondary", size = "md" }: ButtonLook = {}, className?: string): string {
  return cn(
    "ui-button",
    variant !== "secondary" && `ui-button-${variant}`,
    size !== "md" && `ui-button-${size}`,
    className,
  );
}

export interface ButtonProps extends ComponentProps<"button">, ButtonLook {
  /** Its action is under way: it keeps its width, shows a spinner and cannot be pressed again. */
  pending?: boolean;
}

export function Button({ variant, size, pending = false, disabled, className, type = "button", children, ...props }: ButtonProps) {
  return (
    <button type={type} disabled={disabled || pending} aria-busy={pending || undefined} className={buttonClass({ variant, size }, className)} {...props}>
      {pending && <Spinner size={size === "sm" ? 12 : 16} />}
      {children}
    </button>
  );
}
