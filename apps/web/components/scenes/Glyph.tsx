const PATHS = {
  check: "M3.5 8.5l3 3 6-7",
  pointer: "M3.5 2.5l9 5.2-4 1.1-1.8 3.9z",
  text: "M3.5 4.5v-1h9v1M8 3.5v9M6.5 12.5h3",
  invite: "M6.5 7.5a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6zM2.5 13c0-2.2 1.8-3.6 4-3.6s4 1.4 4 3.6M12 5v4M10 7h4",
  calendar: "M3 4.5h10v8.5H3zM3 7.2h10M5.5 2.8v2.4M10.5 2.8v2.4",
  laptop: "M3.5 3.5h9v6.5h-9zM1.8 12.5h12.4",
  server: "M2.8 3h10.4v4.2H2.8zM2.8 8.8h10.4V13H2.8zM5 5.1h.01M5 10.9h.01",
  mini: "M2.5 6.2h11v4.6h-11zM4.5 12.6h7",
  sheet: "M4 2.5h5.5L12.5 5.5v8H4zM4 8h8.5M4 10.8h8.5M7.2 8v5.5",
} as const;

export type GlyphName = keyof typeof PATHS;

/** The small line icons inside the scenes. */
export function Glyph({ name, size = 16 }: { name: GlyphName; size?: number }) {
  return (
    <svg className="glyph" viewBox="0 0 16 16" width={size} height={size} aria-hidden="true">
      <path d={PATHS[name]} pathLength={1} />
    </svg>
  );
}
