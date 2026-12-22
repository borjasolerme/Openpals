import { shortcutKeys } from "@/lib/keyboard-shortcuts";
import { KeyCaps } from "./ui/Kbd";

export function ShortcutHint({ id }: { id: string }) {
  const keys = shortcutKeys(id);
  return keys && <span aria-hidden="true" className="flex shrink-0"><KeyCaps keys={keys} /></span>;
}
