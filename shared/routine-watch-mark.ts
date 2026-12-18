/** The first line of every program Openpals writes for a watch; the watch itself is the script's args.watch. */
export const WATCH_HEADER = "// Openpals watch: written from script_args.watch. Change it with trigger watch=..., not here.";

/** The watch a script was written from, if it is one. */
export function scriptWatch(script: { code: string; args?: unknown } | undefined): Record<string, unknown> | undefined {
  if (!script?.code.startsWith(WATCH_HEADER)) return undefined;
  const watch = script.args && typeof script.args === "object" && !Array.isArray(script.args) ? (script.args as Record<string, unknown>).watch : undefined;
  return watch && typeof watch === "object" && !Array.isArray(watch) ? watch as Record<string, unknown> : undefined;
}
