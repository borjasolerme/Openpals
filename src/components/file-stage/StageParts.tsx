import type { ReactNode } from "react";
import { LoaderCircle } from "lucide-react";

export function StageMessage({ children }: { children: ReactNode }) {
  return <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-auto p-8 text-center text-lg text-ink-secondary">{children}</div>;
}

export function StageLoading({ label }: { label: string }) {
  return <StageMessage><p role="status" className="flex items-center gap-2"><LoaderCircle size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />{label}</p></StageMessage>;
}

export function StageNotice({ children }: { children: ReactNode }) {
  return <p role="note" className="shrink-0 border-b border-hairline/40 bg-panel px-4 py-1.5 text-sm text-ink-secondary">{children}</p>;
}
