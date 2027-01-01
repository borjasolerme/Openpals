import { GitMerge, GitPullRequest, GitPullRequestClosed, GitPullRequestDraft } from "lucide-react";
import type { PullState, PullStatus } from "../../shared/github-pulls";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";

const LOOK: Record<PullState, { Icon: typeof GitPullRequest; color: string; label: () => string }> = {
  open: { Icon: GitPullRequest, color: "text-success", label: () => t("links.pull.open") },
  draft: { Icon: GitPullRequestDraft, color: "text-ink-tertiary", label: () => t("links.pull.draft") },
  merged: { Icon: GitMerge, color: "text-[var(--identity-purple)]", label: () => t("links.pull.merged") },
  closed: { Icon: GitPullRequestClosed, color: "text-danger", label: () => t("links.pull.closed") },
};

export function PullStateIcon({ state, size, className }: { state: PullState; size: number; className?: string }) {
  const { Icon, color, label } = LOOK[state];
  return <Icon size={size} role="img" aria-label={label()} data-pull-state={state} className={cn("shrink-0", color, className)} />;
}

export function PullStateLine({ status }: { status: PullStatus }) {
  const { color, label } = LOOK[status.state];
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-2 tabular-nums">
      <span className={cn("font-medium", color)}>{label()}</span>
      <span dir="ltr"><span className="text-success">+{status.additions}</span> <span className="text-danger">−{status.deletions}</span></span>
    </span>
  );
}
