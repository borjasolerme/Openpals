import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

/** The place of something still loading: size it with `className` as the thing it stands for. */
export function Skeleton({ className, ...props }: Omit<ComponentProps<"div">, "children">) {
  return <div aria-hidden="true" className={cn("ui-skeleton", className)} {...props} />;
}
