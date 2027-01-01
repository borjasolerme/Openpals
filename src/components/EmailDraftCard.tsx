import { useId, useState, type ReactNode } from "react";
import { Mail, Pencil, Send, Trash2 } from "lucide-react";
import { EMAIL_DRAFT_BUSY, EMAIL_DRAFT_BUSY_STATE, EMAIL_DRAFT_STALE_MS, isReplyDraft, type EmailDraftAction, type EmailDraftCardData } from "../../shared/email-draft";
import { cn } from "@/lib/cn";
import { bodyText, draftAudience, typedAddresses } from "@/lib/email-draft-view";
import { cleanEmailHtml, editableEmailHtml } from "@/lib/email-html";
import { t } from "@/lib/i18n";
import type { BotColor } from "@/lib/mascot";
import { api, ApiError } from "@/state/store";
import type { Message } from "@/state/store-types";
import { fieldClass } from "./ui/Input";
import { Spinner } from "./ui/Spinner";
import { AnsweredEmail } from "./AnsweredEmail";
import { EMAIL_BODY_STYLE, EmailHtmlEditor, EmailHtmlView, EmailTextView } from "./EmailBody";
import { ASK_QUIET_ANSWER, ASK_SECONDARY_BUTTON, AskCard, AskError, AskSettledLine, askPrimary } from "./AskCard";

const LONG_BODY_LINES = 8;
const LONG_BODY_CHARS = 600;

type Edits = { to: string; cc: string; subject: string; body: string };

const editsOf = (card: EmailDraftCardData): Edits => ({ to: card.to.join(", "), cc: card.cc.join(", "), subject: card.subject, body: card.body });

function titleOf(card: EmailDraftCardData): string {
  const audience = draftAudience(card);
  if (!audience) return t("emailDraft.untitled");
  const name = audience.others ? t("emailDraft.others", { name: audience.name, count: audience.others }) : audience.name;
  return t(isReplyDraft(card) ? "emailDraft.replyTo" : "emailDraft.newTo", { name });
}

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 gap-2 text-base leading-5">
      <dt className="w-14 shrink-0 text-ink-tertiary">{label}</dt>
      <dd className="min-w-0 flex-1 break-words text-ink-secondary" dir="auto">{children}</dd>
    </div>
  );
}

function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm text-ink-tertiary">{label}</label>
      {children(id)}
    </div>
  );
}

export function EmailDraftCard({ threadId, message, color }: { threadId: string; message: Message; color?: BotColor }) {
  const card = message.emailDraft!;
  const [pending, setPending] = useState<EmailDraftAction | null>(null);
  const [failure, setFailure] = useState<{ text: string; uncertain: boolean } | null>(null);
  const [editing, setEditing] = useState<Edits | null>(null);
  const [expanded, setExpanded] = useState(false);
  const audience = draftAudience(card);
  const subject = card.subject.trim() || t("emailDraft.noSubject");

  if (card.state === "sent") {
    return (
      <AskSettledLine ariaLabel={titleOf(card)}>
        <span className="text-ink-secondary">{t("emailDraft.sent", { name: audience?.name ?? "" })}</span>
        <span> · {subject}</span>
      </AskSettledLine>
    );
  }
  if (card.state === "discarded" || card.state === "gone") {
    return (
      <AskSettledLine tone="closed" ariaLabel={titleOf(card)}>
        <span className="text-ink-secondary">{t(card.state === "gone" ? "emailDraft.gone" : "emailDraft.discarded")}</span>
        <span> · {subject}</span>
      </AskSettledLine>
    );
  }

  const busyElsewhere = EMAIL_DRAFT_BUSY.has(card.state) && Date.now() - (card.stateAt ?? 0) <= EMAIL_DRAFT_STALE_MS;
  const leftSending = card.state === "sending" && !busyElsewhere;
  const working = pending !== null || busyElsewhere;
  const press = async (action: EmailDraftAction, again = false) => {
    setPending(action);
    setFailure(null);
    const edits = editing && action !== "discard"
      ? { to: typedAddresses(editing.to), cc: typedAddresses(editing.cc), subject: editing.subject, body: editing.body === card.body || !card.html ? editing.body : cleanEmailHtml(editing.body) }
      : undefined;
    try {
      await api(`/api/threads/${encodeURIComponent(threadId)}/messages/${encodeURIComponent(message.id)}/draft`, {
        method: "POST",
        body: JSON.stringify({ action, ...(edits ? { edits } : {}), ...(again ? { again: true } : {}) }),
      });
      setEditing(null);
    } catch (error) {
      setFailure({
        text: error instanceof Error ? error.message : String(error),
        uncertain: error instanceof ApiError && error.body?.code === "uncertain",
      });
    } finally {
      setPending(null);
    }
  };
  const running = (action: EmailDraftAction) => pending === action || (busyElsewhere && card.state === EMAIL_DRAFT_BUSY_STATE[action]);
  const spinner = (action: EmailDraftAction) => running(action) ? <Spinner size={14} /> : null;
  const shown = bodyText(card);
  const long = shown.split("\n").length > LONG_BODY_LINES || shown.length > LONG_BODY_CHARS;
  const error = failure?.text ?? card.error;
  const uncertain = failure?.uncertain || (leftSending && !failure);

  const sendButton = (
    <button type="button" disabled={working} onClick={() => void press("send", uncertain)} {...askPrimary(color)}>
      {spinner("send") ?? <Send size={14} />}
      {running("send") ? t("emailDraft.sending") : uncertain ? t("emailDraft.sendAnyway") : t("emailDraft.send")}
    </button>
  );
  const footer = editing ? (
    <>
      <button type="button" disabled={working} onClick={() => { setEditing(null); setFailure(null); }} className={ASK_QUIET_ANSWER}>{t("emailDraft.cancel")}</button>
      <button type="button" disabled={working} onClick={() => void press("save")} className={ASK_SECONDARY_BUTTON}>
        {spinner("save")}{t("emailDraft.save")}
      </button>
      {sendButton}
    </>
  ) : (
    <>
      <button type="button" disabled={working} onClick={() => void press("discard")} className={ASK_QUIET_ANSWER}>
        {spinner("discard") ?? <Trash2 size={14} />}{t("emailDraft.discard")}
      </button>
      <button type="button" disabled={working} onClick={() => { setEditing(editsOf(card)); setFailure(null); }} className={ASK_SECONDARY_BUTTON}>
        <Pencil size={14} />{t("emailDraft.edit")}
      </button>
      {sendButton}
    </>
  );

  return (
    <AskCard ariaLabel={titleOf(card)} icon={<Mail size={15} />} title={titleOf(card)} footer={footer}>
      {editing ? (
        <div className="flex flex-col gap-2.5">
          <Field label={t("emailDraft.toLabel")}>
            {(id) => <input id={id} type="text" dir="ltr" spellCheck={false} autoComplete="off" value={editing.to} disabled={working}
              onChange={(event) => setEditing({ ...editing, to: event.target.value })} className={fieldClass("md", "w-full")} />}
          </Field>
          <Field label={t("emailDraft.ccLabel")}>
            {(id) => <input id={id} type="text" dir="ltr" spellCheck={false} autoComplete="off" value={editing.cc} disabled={working}
              onChange={(event) => setEditing({ ...editing, cc: event.target.value })} className={fieldClass("md", "w-full")} />}
          </Field>
          <Field label={t("emailDraft.subjectLabel")}>
            {(id) => <input id={id} type="text" dir="auto" value={editing.subject} disabled={working}
              onChange={(event) => setEditing({ ...editing, subject: event.target.value })} className={fieldClass("md", "w-full")} />}
          </Field>
          {card.html && !editableEmailHtml(card.body) ? (
            <p className="text-sm text-ink-tertiary">{t("emailDraft.formatted")}</p>
          ) : card.html ? (
            <Field label={t("emailDraft.bodyLabel")}>
              {(id) => <EmailHtmlEditor id={id} label={t("emailDraft.bodyLabel")} html={card.body} disabled={working}
                onChange={(body) => setEditing((current) => current && { ...current, body })}
                className={fieldClass("md", "block h-auto min-h-32 w-full overflow-y-auto py-1.5 [max-height:24rem] focus-visible:outline-none")} />}
            </Field>
          ) : (
            <Field label={t("emailDraft.bodyLabel")}>
              {(id) => <textarea id={id} dir="auto" rows={8} value={editing.body} disabled={working}
                onChange={(event) => setEditing({ ...editing, body: event.target.value })} className={fieldClass("md", "block min-h-32 w-full resize-y py-1.5")} />}
            </Field>
          )}
        </div>
      ) : (
        <>
          <dl className="flex flex-col gap-0.5">
            <Line label={t("emailDraft.toLabel")}>{card.to.join(", ") || "—"}</Line>
            {card.cc.length > 0 && <Line label={t("emailDraft.ccLabel")}>{card.cc.join(", ")}</Line>}
            {card.bcc.length > 0 && <Line label={t("emailDraft.bccLabel")}>{card.bcc.join(", ")}</Line>}
            <Line label={t("emailDraft.subjectLabel")}>{subject}</Line>
          </dl>
          <div className="mt-2.5 rounded-lg bg-fill/60 px-3 py-2">
            <div dir="auto" className={cn("break-words text-lg leading-6 text-ink", card.html ? EMAIL_BODY_STYLE : "whitespace-pre-wrap", long && !expanded && "line-clamp-8")}>
              {!shown ? <span className="text-ink-tertiary">{t("emailDraft.emptyBody")}</span> : card.html ? <EmailHtmlView html={card.body} /> : <EmailTextView text={card.body} />}
            </div>
          </div>
          {long && (
            <button type="button" onClick={() => setExpanded(!expanded)} className="mt-1 text-sm text-accent-text hover:underline">
              {expanded ? t("emailDraft.showLess") : t("emailDraft.showAll")}
            </button>
          )}
        </>
      )}
      {isReplyDraft(card) && <AnsweredEmail threadId={threadId} messageId={message.id} />}
      {uncertain && <p className="mt-2 text-sm text-ink-secondary">{t("emailDraft.uncertain")}</p>}
      {error && !uncertain && <AskError>{error}</AskError>}
    </AskCard>
  );
}
