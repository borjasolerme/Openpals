export type Platform = "mac" | "linux" | "windows";

export type Visitor = { userAgent: string; maxTouchPoints: number };

/** The desktop Openpals could run on here, or null on a phone, tablet, Chromebook or ARM Linux. */
export function platformOf({ userAgent, maxTouchPoints }: Visitor): Platform | null {
  if (/Android|iPhone|iPad|CrOS|Mobile/i.test(userAgent)) return null;
  if (/Windows/i.test(userAgent)) return "windows";
  // iPadOS Safari says it is a Mac; no Mac has a touch screen.
  if (/Macintosh/i.test(userAgent)) return maxTouchPoints > 1 ? null : "mac";
  if (/Linux/i.test(userAgent)) return /aarch64|armv/i.test(userAgent) ? null : "linux";
  return null;
}

const FILES: Record<Platform, RegExp> = {
  mac: /mac-arm64\.(dmg|zip)$/i,
  linux: /\.AppImage$/i,
  windows: /setup\.exe$/i,
};

export type ReleaseAsset = { name: string; browser_download_url: string };

export type Downloads = Partial<Record<Platform, string>>;

/** The file each platform downloads from a release. A platform with no file in it is left out. */
export function downloadsIn(assets: ReleaseAsset[]): Downloads {
  const downloads: Downloads = {};
  for (const platform of Object.keys(FILES) as Platform[]) {
    const asset = assets.find((item) => FILES[platform].test(item.name));
    if (asset) downloads[platform] = asset.browser_download_url;
  }
  return downloads;
}
