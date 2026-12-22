import { useRef, type ReactNode, type RefObject } from "react";
import { useExit } from "@/hooks/use-exit";
import { useNewMessages } from "@/hooks/use-new-messages";
import type { Message } from "@/state/store-types";
import { useStoreDispatch } from "@/state/store-select";
import { JumpToLatestButton } from "./JumpToLatestButton";
import { NewMessagesPill } from "./NewMessagesPill";

/** Same length as `--animate-hint-out` in styles.css. */
const HINT_MS = 150;

function Hint<T>({ value, children }: { value: T | null; children: (value: T, leaving: boolean) => ReactNode }) {
  const { shown, leaving } = useExit(value !== null, HINT_MS);
  const last = useRef(value);
  if (value !== null) last.current = value;
  return shown && last.current !== null ? children(last.current, leaving) : null;
}

/** The ways to what is out of view: up to the unread line, and down to the messages that arrived or to the end. */
export function TranscriptCues({ conversation, threadId, messages, scrollRef, unreadId, following, showJump, onJump, dockHeight }: {
  conversation: string;
  threadId: string;
  messages: readonly Message[];
  scrollRef: RefObject<HTMLElement | null>;
  unreadId: string | null;
  following: boolean;
  showJump: boolean;
  onJump: () => void;
  dockHeight: number;
}) {
  const dispatch = useStoreDispatch();
  const { above, below, firstUnreadId, dismissAbove, dismissBelow } = useNewMessages({ conversation, messages, scrollRef, unreadId, following });
  const place = "pointer-events-none absolute inset-x-0 z-10 flex justify-center";
  return (
    <>
      <div className={place} style={{ top: "calc(var(--glass-top, 0px) + 8px)" }}>
        <Hint value={above || null}>
          {(count, leaving) => (
            <NewMessagesPill count={count} direction="up" leaving={leaving} onDismiss={dismissAbove}
              onGo={() => { if (firstUnreadId) dispatch({ type: "focusMessage", threadId, messageId: firstUnreadId }); dismissAbove(); }} />
          )}
        </Hint>
      </div>
      <div className={place} style={{ bottom: dockHeight + 8 }}>
        <Hint<number | "jump"> value={below || (showJump ? "jump" : null)}>
          {(shown, leaving) => shown === "jump"
            ? <JumpToLatestButton onClick={onJump} leaving={leaving} />
            : <NewMessagesPill count={shown} direction="down" leaving={leaving} onGo={onJump} onDismiss={dismissBelow} />}
        </Hint>
      </div>
    </>
  );
}
