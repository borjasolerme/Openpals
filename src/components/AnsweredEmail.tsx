import { useId, useState } from "react";
import { ChevronRight } from "lucide-react";
import type { AnsweredEmail as Email } from "../../shared/email-draft";
import { cn } from "@/lib/cn";
import { bodyText } from "@/lib/email-draft-view";
import { activeLocale, t } from "@/lib/i18n";
import { api } from "@/state/store";
import { AskError } from "./AskCard";
import { EmailTextView } from "./EmailBody";
import { Spinner } from "./ui/Spinner";

const HTML = /<(?:html|body|div|p|br|table|span)\b[^>]*>/i;

/** The email a drafted reply answers, read from Gmail when the person opens it. */
export function AnsweredEmail({ threadId, messageId }: { threadId: string; messageId: string }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState<Email | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const id = useId();

  const toggle = async () => {
    setOpen(!open);
    if (open || email) return;
    setFailure(null);
    try {
      const answer = await api(`/api/threads/${encodeURIComponent(threadId)}/messages/${encodeURIComponent(messageId)}/draft/answers`) as { email: Email };
      setEmail(answer.email);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error));
    }
  };

  const text = email && bodyText({ body: email.text, ...(HTML.test(email.text) ? { html: true } : {}) });
  return (
    <div className="mt-2">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => void toggle()} className="inline-flex items-center gap-1 text-sm text-ink-secondary hover:text-ink">
        <ChevronRight size={14} aria-hidden="true" className={cn("shrink-0 transition-transform duration-fast", open ? "rotate-90" : "rtl:-scale-x-100")} />
        {t("emailDraft.answered")}
      </button>
      <div id={id} hidden={!open}>
        {failure ? <AskError>{failure}</AskError> : !email ? open && <Spinner size={14} className="mt-2" /> : (
          <div className="mt-1.5 border-s-2 border-hairline ps-3">
            <div className="text-sm text-ink-tertiary">
              <span dir="auto" className="break-words">{email.from}</span>
              {email.at !== undefined && <> · <time dateTime={new Date(email.at).toISOString()}>{new Date(email.at).toLocaleString(activeLocale(), { dateStyle: "medium", timeStyle: "short" })}</time></>}
            </div>
            <div dir="auto" tabIndex={0} role="region" aria-label={t("emailDraft.answered")} className="mt-1 max-h-72 overflow-y-auto whitespace-pre-wrap break-words text-base leading-5 text-ink-secondary">
              {text ? <EmailTextView text={text} /> : t("emailDraft.answeredEmpty")}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
