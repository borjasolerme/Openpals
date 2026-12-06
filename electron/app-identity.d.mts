export declare const DATA_DIR_NAME: string;
export declare const SERVICE_LAUNCHD_LABEL: string;
export declare const SERVICE_SYSTEMD_UNIT: string;
export declare const URL_SCHEMES: readonly string[];
export declare function defaultDataDir(home: string, exists?: (path: string) => boolean): string;
export declare function resolveDataDir(env: Record<string, string | undefined>, home: string, exists?: (path: string) => boolean): string;
export declare function isDefaultDataDir(dir: string, home: string, pathApi?: Pick<typeof import("node:path"), "resolve" | "join">): boolean;
