export declare const URL_SCHEMES: readonly ["openpals", "openmausbot"];
export declare function defaultDataDir(home: string, exists?: (path: string) => boolean): string;
export declare function resolveDataDir(env: Record<string, string | undefined>, home: string, exists?: (path: string) => boolean): string;
export declare function isDefaultDataDir(dir: string, home: string, pathApi?: Pick<typeof import("node:path"), "resolve" | "join">): boolean;
export declare function legacyEnvName(name: string): string | null;
export declare function adoptOpenpalsEnv<T extends Record<string, string | undefined>>(env: T): T;
