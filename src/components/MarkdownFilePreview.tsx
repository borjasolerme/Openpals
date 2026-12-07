import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Eye, LoaderCircle, Pencil } from "lucide-react";

import { requestMessageFile, type MessageAttachmentContext } from "./AttachmentPreview";
import { ChatMarkdown } from "./ChatMarkdown";
import { watchSelection } from "./file-stage/selection";
import { StageLoading, StageMessage } from "./file-stage/StageParts";
import { useStage, useStageMatches } from "./file-stage/stage-context";
import { readTableResponse } from "./TableFilePreview";
import { Button } from "./ui/Button";
import { clearFileEditDraft, readFileEditDraft, writeFileEditDraft } from "@/lib/file-edit-drafts";
import { guardFileStage } from "@/lib/file-stage";
import { findRanges, paintFind, revealRange } from "@/lib/find-in-dom";
import { t } from "@/lib/i18n";
import { isMacPlatform } from "@/lib/keyboard-shortcuts";
import { FILE_VERSION_HEADER, MARKDOWN_EDIT_MAX_BYTES } from "../../shared/upload-limits";

const DRAFT_WRITE_MS = 400;

type SaveState =
  | { kind: "idle" | "saving" }
  | { kind: "saved"; sourceUnchanged?: string }
  | { kind: "conflict"; source: boolean }
  | { kind: "failed"; reason: string };

export class FileSaveError extends Error {
  constructor(message: string, readonly code: string | undefined) {
    super(message);
  }
}

export interface SavedMessageFile {
  version: string;
  /** Why the bot's original of a delivered copy was left as it was; absent when it was saved too. */
  sourceUnchanged?: string;
}

/** Writes `content` over the linked or delivered file; `version` null replaces whatever is on disk now. */
export async function saveMessageFile(path: string, message: MessageAttachmentContext, content: string, version: string | null): Promise<SavedMessageFile> {
  const response = await fetch(`/api/threads/${encodeURIComponent(message.threadId)}/messages/${encodeURIComponent(message.messageId)}/file`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ path, content, version }),
  });
  const body = await response.json().catch(() => null) as { version?: string; sourceUnchanged?: string; error?: string; code?: string } | null;
  if (!response.ok || typeof body?.version !== "string") throw new FileSaveError(body?.error ?? t("markdown.saveFailedUnknown"), body?.code);
  return { version: body.version, ...(typeof body.sourceUnchanged === "string" ? { sourceUnchanged: body.sourceUnchanged } : {}) };
}

function isSaveShortcut(event: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">): boolean {
  return event.key.toLowerCase() === "s" && (isMacPlatform() ? event.metaKey : event.ctrlKey) && !event.altKey && !event.shiftKey;
}

interface Loaded { text: string; version: string | null }

export function MarkdownFileContent({ path, name, message }: { path: string; name: string; message: MessageAttachmentContext }) {
  const { actions } = useStage();
  const file = useMemo(() => ({ path, message: { threadId: message.threadId, messageId: message.messageId } }), [path, message.threadId, message.messageId]);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [problem, setProblem] = useState<"size" | "load" | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [base, setBase] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState<SaveState>({ kind: "idle" });
  const [leaving, setLeaving] = useState<{ leave: () => void } | null>(null);
  const unsaved = useRef<{ text: string; version: string | null } | null>(null);
  const editor = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    setProblem(null);
    setLoaded(null);
    void (async () => {
      try {
        const response = await requestMessageFile(path, message, controller.signal);
        const version = response.headers.get(FILE_VERSION_HEADER);
        const text = await readTableResponse(response, controller.signal, MARKDOWN_EDIT_MAX_BYTES);
        if (controller.signal.aborted) return;
        const kept = version ? readFileEditDraft(file) : null;
        const restoring = kept !== null && kept.text !== text;
        if (kept && !restoring) clearFileEditDraft(file);
        setLoaded({ text, version });
        setDraft(restoring ? kept.text : null);
        setBase(restoring ? kept.version : version);
        setRestored(restoring);
        setEditing(restoring);
        setSaving({ kind: "idle" });
      } catch (reason) {
        if (!controller.signal.aborted) setProblem(reason instanceof Error && reason.message === "size" ? "size" : "load");
      }
    })();
    return () => controller.abort();
  }, [file, attempt]);

  const text = draft ?? loaded?.text ?? "";
  const dirty = loaded !== null && draft !== null && draft !== loaded.text;
  const editable = Boolean(loaded?.version);

  useEffect(() => {
    unsaved.current = dirty ? { text: draft!, version: base } : null;
    if (!dirty) {
      if (loaded) clearFileEditDraft(file);
      return;
    }
    const timer = setTimeout(() => { if (unsaved.current) writeFileEditDraft(file, unsaved.current); }, DRAFT_WRITE_MS);
    return () => clearTimeout(timer);
  }, [dirty, draft, base, file, loaded]);

  useEffect(() => () => { if (unsaved.current) writeFileEditDraft(file, unsaved.current); }, [file]);

  useEffect(() => {
    if (!dirty) return;
    const keep = () => { if (unsaved.current) writeFileEditDraft(file, unsaved.current); };
    window.addEventListener("pagehide", keep);
    const release = guardFileStage((leave) => setLeaving({ leave }));
    return () => { window.removeEventListener("pagehide", keep); release(); };
  }, [dirty, file]);

  const forgetDraft = useCallback(() => {
    unsaved.current = null;
    clearFileEditDraft(file);
  }, [file]);

  const save = async (version: string | null) => {
    if (draft === null || saving.kind === "saving") return;
    const content = draft;
    setSaving({ kind: "saving" });
    try {
      const saved = await saveMessageFile(path, message, content, version);
      forgetDraft();
      setLoaded({ text: content, version: saved.version });
      setBase(saved.version);
      setDraft((current) => current === content ? null : current);
      setRestored(false);
      setSaving({ kind: "saved", ...(saved.sourceUnchanged ? { sourceUnchanged: saved.sourceUnchanged } : {}) });
      setLeaving(null);
      leaving?.leave();
    } catch (reason) {
      if (reason instanceof FileSaveError && (reason.code === "file_changed" || reason.code === "source_changed")) {
        setSaving({ kind: "conflict", source: reason.code === "source_changed" });
      }
      else setSaving({ kind: "failed", reason: reason instanceof Error ? reason.message : t("markdown.saveFailedUnknown") });
    }
  };

  const discard = () => {
    forgetDraft();
    setDraft(null);
    setBase(loaded?.version ?? null);
    setRestored(false);
    setSaving({ kind: "idle" });
    const pending = leaving;
    setLeaving(null);
    pending?.leave();
  };

  const reloadFromDisk = () => {
    forgetDraft();
    setDraft(null);
    setLeaving(null);
    setAttempt(attempt + 1);
  };

  const [focusEditor, setFocusEditor] = useState(false);
  useEffect(() => {
    if (!focusEditor) return;
    editor.current?.focus();
    setFocusEditor(false);
  }, [focusEditor]);

  const onKeyDown = (event: ReactKeyboardEvent) => {
    if (!isSaveShortcut(event.nativeEvent)) return;
    event.preventDefault();
    if (dirty) void save(base);
  };

  const lingers = saving.kind === "saved" && Boolean(saving.sourceUnchanged);
  useEffect(() => {
    if (saving.kind !== "saved" || lingers) return;
    const timer = setTimeout(() => setSaving({ kind: "idle" }), 2000);
    return () => clearTimeout(timer);
  }, [saving.kind, lingers]);

  if (problem) {
    return <StageMessage>
      <p role="alert" className="max-w-prose">{t(problem === "size" ? "markdown.tooLarge" : "document.loadFailed")}</p>
      {problem === "load" && <Button size="lg" onClick={() => setAttempt(attempt + 1)}>{t("chat.retry")}</Button>}
    </StageMessage>;
  }
  if (!loaded) return <StageLoading label={t("document.loading")} />;

  const toggle = editing ? "markdown.view" : "markdown.edit";
  return <div className="flex min-h-0 flex-1 flex-col" onKeyDown={onKeyDown}>
    {actions && editable && createPortal(
      <button type="button" className="table-action gap-1 px-2 text-sm whitespace-nowrap" aria-pressed={editing} title={t(toggle)}
        onClick={() => { setEditing(!editing); setFocusEditor(!editing); if (!editing && draft === null) setDraft(loaded.text); }}>
        {editing ? <Eye size={14} aria-hidden="true" /> : <Pencil size={14} aria-hidden="true" />}{t(toggle)}
      </button>, actions,
    )}
    {(dirty || leaving || saving.kind !== "idle") && <EditBar name={name} dirty={dirty} restored={restored} saving={saving} leaving={Boolean(leaving)}
      onSave={() => void save(base)} onSaveAnyway={() => void save(null)} onDiscard={discard} onReload={reloadFromDisk}
      onStay={() => { setLeaving(null); editor.current?.focus(); }} />}
    {editing
      ? <div className="flex min-h-0 flex-1 bg-panel">
          <textarea ref={editor} value={text} onChange={(event) => { setDraft(event.target.value); if (saving.kind === "saved") setSaving({ kind: "idle" }); }} aria-label={t("markdown.editor", { name })}
            className="min-h-0 flex-1 resize-none bg-transparent p-4 font-mono text-base leading-normal text-ink focus-visible:outline-none" />
        </div>
      : <MarkdownRendered text={text} name={name} />}
  </div>;
}

function EditBar({ name, dirty, restored, saving, leaving, onSave, onSaveAnyway, onDiscard, onReload, onStay }: {
  name: string; dirty: boolean; restored: boolean; saving: SaveState; leaving: boolean;
  onSave: () => void; onSaveAnyway: () => void; onDiscard: () => void; onReload: () => void; onStay: () => void;
}) {
  const saveButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (leaving) saveButton.current?.focus(); }, [leaving]);
  const busy = saving.kind === "saving";
  const line = saving.kind === "conflict" ? t(saving.source ? "markdown.sourceConflict" : "markdown.conflict", { name })
    : saving.kind === "failed" ? t("markdown.saveFailed", { reason: saving.reason })
    : saving.kind === "saved" ? saving.sourceUnchanged ? t("markdown.savedCopyOnly", { reason: saving.sourceUnchanged }) : t("markdown.saved")
    : leaving ? t("markdown.leavePrompt", { name })
    : restored ? t("markdown.restored")
    : t("markdown.unsaved");
  const alert = saving.kind === "conflict" || saving.kind === "failed" || leaving;
  return <div role={alert ? "alert" : "status"} className="flex shrink-0 flex-wrap items-center gap-2 border-b border-hairline/40 bg-panel px-4 py-1.5 text-sm">
    <p className={saving.kind === "failed" || saving.kind === "conflict" ? "min-w-0 flex-1 text-danger" : "min-w-0 flex-1 text-ink-secondary"}>{line}</p>
    {dirty && <div className="flex flex-wrap items-center gap-1.5">
      {leaving && <Button size="sm" variant="ghost" onClick={onStay}>{t("markdown.keepEditing")}</Button>}
      {saving.kind === "conflict"
        ? <>
          <Button size="sm" variant="ghost" onClick={onReload}>{t("markdown.reload")}</Button>
          <Button ref={saveButton} size="sm" variant="primary" disabled={busy} onClick={onSaveAnyway}>{t("markdown.saveAnyway")}</Button>
        </>
        : <>
          <Button size="sm" variant="ghost" disabled={busy} onClick={onDiscard}>{t("markdown.discard")}</Button>
          <Button ref={saveButton} size="sm" variant="primary" disabled={busy} className="disabled:cursor-wait" onClick={onSave}
            aria-keyshortcuts={isMacPlatform() ? "Meta+S" : "Control+S"}>
            {busy && <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />}{t(busy ? "markdown.saving" : "markdown.save")}
          </Button>
        </>}
    </div>}
  </div>;
}

function MarkdownRendered({ text, name }: { text: string; name: string }) {
  const { query, match, offerComment } = useStage();
  const [body, setBody] = useState<HTMLDivElement | null>(null);
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const ranges = useMemo(() => (body && query.trim() ? findRanges(body, query) : []), [body, query, text]);
  useStageMatches(ranges.length);
  useEffect(() => {
    const active = ranges[match] ?? null;
    paintFind(window, ranges, active);
    if (active && scroller) revealRange(active, scroller);
  }, [ranges, match, scroller]);
  useEffect(() => () => paintFind(window, [], null), []);
  useEffect(() => {
    if (body) return watchSelection({ document, root: body, offer: offerComment });
  }, [body, offerComment]);
  if (!text.trim()) return <StageMessage><p>{t("document.empty")}</p></StageMessage>;
  return <div ref={setScroller} tabIndex={0} aria-label={t("document.frameTitle", { name })}
    className="min-h-0 flex-1 overflow-auto bg-panel focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/60">
    <div ref={setBody} className="mx-auto max-w-3xl px-6 py-5 text-lg text-ink"><ChatMarkdown text={text} /></div>
  </div>;
}
