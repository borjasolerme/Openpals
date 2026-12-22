import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

/** What went wrong, in one plain red line beside the thing it is about. */
export function ErrorLine({ className, ...props }: ComponentProps<"div">) {
  return <div role="alert" className={cn("min-w-0 break-words text-sm text-danger", className)} {...props} />;
}
