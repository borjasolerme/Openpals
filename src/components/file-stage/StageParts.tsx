import type { ReactNode } from "react";
import { Download, FileQuestion, FileWarning, FileX2, LoaderCircle } from "lucide-react";

import { useStage } from "./stage-context";
import { Button } from "../ui/Button";
import { t } from "@/lib/i18n";
import type { LocaleKey } from "@/locales";

function StageState({ icon, title, detail, alert = false, children }: { icon?: ReactNode; title: ReactNode; detail?: ReactNode; alert?: boolean; children?: ReactNode }) {
  return <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2.5 overflow-auto p-8 text-center">
    {icon && <span aria-hidden="true" className="text-ink-tertiary">{icon}</span>}
    <div role={alert ? "alert" : undefined} className="flex max-w-90 flex-col gap-1">
      <p className="text-sm text-ink-secondary">{title}</p>
      {detail && <p className="text-xs text-ink-tertiary">{detail}</p>}
    </div>
    {children && <div className="mt-1.5 flex flex-wrap justify-center gap-2">{children}</div>}
  </div>;
}

export function StageMessage({ children }: { children: ReactNode }) {
  return <StageState title={children} />;
}

export function StageLoading({ label = t("document.loading") }: { label?: string }) {
  return <StageState title={<span role="status" className="flex items-center gap-2"><LoaderCircle size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />{label}</span>} />;
}

export function StageNotice({ children }: { children: ReactNode }) {
  return <p role="note" className="shrink-0 px-4 py-1.5 text-center text-xs text-ink-tertiary">{children}</p>;
}

export type StageProblem = "size" | "load" | "format" | "password";

const PROBLEMS: Record<StageProblem, { title: LocaleKey; detail: LocaleKey; icon: ReactNode }> = {
  size: { title: "stage.problem.size", detail: "document.tooLarge", icon: <FileWarning size={32} strokeWidth={1.5} /> },
  load: { title: "stage.problem.load", detail: "document.loadFailed", icon: <FileX2 size={32} strokeWidth={1.5} /> },
  format: { title: "stage.problem.format", detail: "document.invalid", icon: <FileQuestion size={32} strokeWidth={1.5} /> },
  password: { title: "stage.problem.password", detail: "document.password", icon: <FileWarning size={32} strokeWidth={1.5} /> },
};

/** Why a file is not shown, with what the person can do about it. */
export function StageProblemState({ problem, onRetry }: { problem: StageProblem; onRetry: () => void }) {
  const { save } = useStage();
  const { title, detail, icon } = PROBLEMS[problem];
  return <StageState alert icon={icon} title={t(title)} detail={t(detail)}>
    {problem === "load" && <Button onClick={onRetry}>{t("chat.retry")}</Button>}
    <Button disabled={save.state === "saving"} onClick={() => void save.save()}>
      {save.state === "saving" ? <LoaderCircle size={14} className="animate-spin" aria-hidden="true" /> : <Download size={14} aria-hidden="true" />}
      {t(save.state === "saved" ? "attach.downloaded" : "document.download")}
    </Button>
  </StageState>;
}
