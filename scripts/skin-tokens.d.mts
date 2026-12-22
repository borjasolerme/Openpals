/** The text of src/styles.css. */
export const css: string;

/** Every custom property a rule's body declares. */
export function declarations(body: string): Record<string, string>;

/** WCAG contrast of a colour, translucent or not, over an opaque one; null when either is not a colour. */
export function contrast(foreground: string, background: string): number | null;

/** A skin's tokens, every colour as the hex the browser paints. */
export function skinTokens(id: string): Record<string, string>;
