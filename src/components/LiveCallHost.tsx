import { useEffect } from "react";
import { isMacPlatform } from "@/lib/keyboard-shortcuts";
import { handleLiveCallKey, isLiveCallRunning, onLiveStreamConnected, onServerCall, useLiveMedia } from "@/lib/live-call-media";
import { usePageHold } from "@/lib/page-hold";
import { useStore } from "@/state/store";

export function LiveCallHost() {
  const { state } = useStore();
  usePageHold(isLiveCallRunning(useLiveMedia().phase));
  useEffect(() => onServerCall(state.liveCall), [state.liveCall]);
  useEffect(() => onLiveStreamConnected(state.connected), [state.connected]);
  useEffect(() => {
    const isMac = isMacPlatform();
    const onKey = (event: KeyboardEvent) => {
      if (handleLiveCallKey(event, isMac)) event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return null;
}
