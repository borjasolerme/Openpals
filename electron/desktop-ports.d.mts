/** The desktop app serves its own page on the first of these that is free; each has its own page storage. */
export declare const DESKTOP_PORTS: readonly number[];
/** The port a background server installed on this computer serves on; null when none is installed. */
export declare function installedServicePort(platform?: NodeJS.Platform, home?: string, read?: (file: string) => string): number | null;
/** The ports the app tries in order: every one of DESKTOP_PORTS but an installed background server's. */
export declare function desktopPorts(servicePort?: number | null): number[];
