import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { usePageHold } from "./page-hold";
import { withOpenSettings } from "@/components/OpenSystemSettings";
import { t } from "./i18n";
import { isMacPlatform } from "./keyboard-shortcuts";

export function useComposerDictation({ draftId, text, onText, available }: {
  draftId: string;
  text: string;
  onText: (text: string) => void;
  available: boolean;
}) {
  const [recording, setRecording] = useState(false);
  usePageHold(recording);
  const [speechError, setSpeechError] = useState<ReactNode>(null);
  const draft = useRef({ id: draftId, text });
  draft.current = { id: draftId, text };
  const [heard, setHeard] = useState(0);
  const session = useRef({ draftId: "", base: "", written: "" });
  const endSession = useRef<(() => void) | null>(null);
  const stop = useCallback(() => {
    endSession.current?.();
    setRecording(false);
  }, []);
  const cancel = useCallback(() => {
    const { draftId: startedIn, base, written } = session.current;
    stop();
    if (startedIn === draft.current.id && draft.current.text === written && written !== base) {
      draft.current.text = base;
      onText(base);
    }
  }, [stop, onText]);
  const dismissError = useCallback(() => setSpeechError(null), []);

  useEffect(() => {
    if (!recording) return;
    const bridge = window.ogb;
    if (!bridge || session.current.draftId !== draftId) {
      setRecording(false);
      return;
    }
    setSpeechError(null);
    const base = session.current.base;
    let active = true;
    const closeSession = () => {
      if (!active) return;
      active = false;
      void bridge.speechStop();
      setRecording(false);
    };
    endSession.current = closeSession;
    const offTranscript = bridge.onSpeechTranscript((line) => {
      if (!active || draft.current.id !== draftId) return;
      if (draft.current.text !== session.current.written) {
        closeSession();
        return;
      }
      if (typeof line.text !== "string" || !line.text.trim()) return;
      const written = base ? `${base}${/\s$/.test(base) ? "" : " "}${line.text}` : line.text;
      session.current.written = written;
      draft.current.text = written;
      setHeard((count) => count + 1);
      onText(written);
    });
    const offEnd = bridge.onSpeechEnd(({ code, reason }) => {
      if (!active || draft.current.id !== draftId) return;
      active = false;
      setRecording(false);
      if (code === 2) {
        setSpeechError(t("composer.dictation.macOnly"));
      } else if (code === 1) {
        // A refused permission comes with a way to the pane that grants it.
        setSpeechError(reason === "speech-not-authorized" ? withOpenSettings(t("composer.dictation.permission"), "speech")
          : t(reason === "dictation-disabled" ? "composer.dictation.disabled" : "composer.dictation.failed"));
      }
    });
    void bridge.speechStart().catch(() => {
      if (!active) return;
      closeSession();
      setSpeechError(t("composer.dictation.failed"));
    });
    return () => {
      if (endSession.current === closeSession) endSession.current = null;
      offTranscript();
      offEnd();
      if (active) {
        active = false;
        void bridge.speechStop();
      }
    };
  }, [recording, draftId, onText]);

  const toggle = () => {
    if (!available || !window.ogb) {
      setSpeechError(t("composer.dictation.unavailable"));
    } else if (recording) {
      stop();
    } else {
      session.current = { draftId, base: text, written: text };
      setHeard(0);
      setRecording(true);
    }
  };
  return { recording, heard, speechError, toggle, stop, cancel, dismissError };
}

export const dictationShortcutLabel = (): string => isMacPlatform() ? "⌘D" : "Ctrl+D";

const HOLD_MS = 500;

type ShortcutKey = Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey">;

export function isDictationShortcut(event: ShortcutKey, isMac: boolean = isMacPlatform()): boolean {
  const modifier = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  return event.key.toLowerCase() === "d" && modifier && !event.shiftKey && !event.altKey;
}

/** ⌘D (Ctrl+D elsewhere) while focus is inside `scope`: a press starts or stops dictation, and one held for half a
 * second stops it when let go or when the window loses focus. */
export function useDictationShortcut({ scope, enabled, recording, toggle, stop }: {
  scope: RefObject<HTMLElement | null>;
  enabled: boolean;
  recording: boolean;
  toggle: () => void;
  stop: () => void;
}): void {
  const latest = useRef({ recording, toggle, stop });
  latest.current = { recording, toggle, stop };
  useEffect(() => {
    if (!enabled) return;
    let pressedAt: number | null = null;
    const release = () => {
      if (pressedAt === null) return;
      const held = Date.now() - pressedAt >= HOLD_MS;
      pressedAt = null;
      if (held && latest.current.recording) latest.current.stop();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !isDictationShortcut(event) || !scope.current?.contains(document.activeElement)) return;
      event.preventDefault();
      if (event.repeat) return;
      pressedAt = latest.current.recording ? null : Date.now();
      latest.current.toggle();
    };
    // macOS sends no keyup for a letter released while ⌘ is down, so letting go of the modifier counts too.
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "d" || event.key === (isMacPlatform() ? "Meta" : "Control")) release();
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", release);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", release);
    };
  }, [enabled, scope]);
}
