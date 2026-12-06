// A shell exporting OPENPALS_* leaks them into every child and import-time env snapshot.

const AMBIENT_PREFIX = "OPENPALS_";

export function isAmbientKey(key: string): boolean {
  return key.startsWith(AMBIENT_PREFIX);
}

export function stripAmbientEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const clean: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(env)) {
    if (!isAmbientKey(key)) clean[key] = value;
  }
  return clean;
}

export function childEnv(overrides: Record<string, string> = {}): NodeJS.ProcessEnv {
  return { ...stripAmbientEnv(process.env), ...overrides };
}
