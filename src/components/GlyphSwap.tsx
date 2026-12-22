import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Icons stacked in one place, the shown one growing in as the last one shrinks away. `from` is the icon that was in
 * this place before the swap was mounted, so the first change is drawn too. */
export function GlyphSwap<Name extends string>({ shown, from, glyphs }: { shown: Name; from?: Name; glyphs: Record<Name, ReactNode> }) {
  return (
    <span aria-hidden="true" className="grid place-items-center">
      {(Object.entries(glyphs) as [Name, ReactNode][]).map(([name, glyph]) => (
        <span
          key={name}
          data-shown={name === shown ? "" : undefined}
          className={cn(
            "col-start-1 row-start-1 transition-[opacity,scale] duration-base ease-standard",
            name === shown ? from !== undefined && "starting:scale-50 starting:opacity-0" : "scale-50 opacity-0",
            name !== shown && name === from && "starting:scale-100 starting:opacity-100",
          )}
        >
          {glyph}
        </span>
      ))}
    </span>
  );
}
