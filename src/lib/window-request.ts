import { useEffect, useRef } from "react";

/** Something one part of the window asks of another that is always mounted: `send` from anywhere, `useOn` where it is done. */
export function windowRequest(name: string) {
  const type = `openpals:${name}`;
  return {
    send: () => { window.dispatchEvent(new Event(type)); },
    useOn(handle: () => void) {
      const latest = useRef(handle);
      latest.current = handle;
      useEffect(() => {
        const on = () => latest.current();
        window.addEventListener(type, on);
        return () => window.removeEventListener(type, on);
      }, []);
    },
  };
}

/** Opens the dialog that makes a group chat. */
export const newRoomRequest = windowRequest("new-room");
