import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Eye, LoaderCircle, Pencil } from "lucide-react";

import { requestMessageFile, type MessageAttachmentContext } from "./AttachmentPreview";
import { ChatMarkdown } from "./ChatMarkdown";
import { StageLoading, StageMessage, StageProblemState } from "./file-stage/StageParts";
import { useStage } from "./file-stage/stage-context";
import { useStageText } from "./file-stage/use-stage-text";
import { readTableResponse } from "./TableFilePreview";
import { Button } from "./ui/Button";
import { RoundButton } from "./ui/RoundButton";
import { clearFileEditDraft, readFileEditDraft, writeFileEditDraft } from "@/lib/file-edit-drafts";
import { guardFileStage } from "@/lib/file-stage";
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

  if (problem) return <StageProblemState problem={problem} onRetry={() => setAttempt(attempt + 1)} />;
  if (!loaded) return <StageLoading label={t("document.loading")} />;

  const toggle = editing ? "markdown.view" : "markdown.edit";
  return <div className="flex min-h-0 flex-1 flex-col" onKeyDown={onKeyDown}>
    {actions && editable && createPortal(
      <RoundButton label={t(toggle)} aria-pressed={editing} icon={editing ? <Eye size={17} /> : <Pencil size={16} />}
        onClick={() => { setEditing(!editing); setFocusEditor(!editing); if (!editing && draft === null) setDraft(loaded.text); }} />, actions,
    )}
    {(dirty || leaving || saving.kind !== "idle") && <EditBar name={name} dirty={dirty} restored={restored} saving={saving} leaving={Boolean(leaving)}
      onSave={() => void save(base)} onSaveAnyway={() => void save(null)} onDiscard={discard} onReload={reloadFromDisk}
      onStay={() => { setLeaving(null); editor.current?.focus(); }} />}
    {editing
      ? <div className="flex min-h-0 flex-1 pt-15 pb-(--stage-bottom)">
          <textarea ref={editor} value={text} onChange={(event) => { setDraft(event.target.value); if (saving.kind === "saved") setSaving({ kind: "idle" }); }} aria-label={t("markdown.editor", { name })}
            className="min-h-0 flex-1 mx-auto max-w-215 resize-none bg-transparent px-6 py-4 font-mono text-base leading-normal text-ink focus-visible:outline-none" />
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
  return <div role={alert ? "alert" : "status"} className="absolute inset-x-0 top-15 z-[2] mx-auto flex w-max max-w-[calc(100%-2rem)] flex-wrap items-center gap-3 rounded-xl bg-composer py-1.5 ps-3.5 pe-2 text-sm shadow-popup ring-[0.5px] ring-line">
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
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  useStageText({ root, scroller, drawn: text });
  if (!text.trim()) return <StageMessage>{t("document.empty")}</StageMessage>;
  return <div ref={setScroller} tabIndex={0} role="region" aria-label={t("document.frameTitle", { name })} className="stage-scroll min-h-0 flex-1 overflow-auto">
    <div ref={setRoot} className="mx-auto max-w-164 px-7 py-6 text-lg text-ink"><ChatMarkdown text={text} /></div>
  </div>;
}
