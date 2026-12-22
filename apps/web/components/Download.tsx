"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { DOWNLOAD_URL, LATEST_RELEASE_API } from "./data";
import { Logo } from "./Logo";
import { downloadsIn, platformOf, type Downloads, type Platform, type ReleaseAsset } from "./platform";

const NAMES: Record<Platform, string> = { mac: "Mac", linux: "Linux", windows: "Windows" };

let latest: Promise<Downloads> | undefined;

async function readLatest(): Promise<Downloads> {
  const response = await fetch(LATEST_RELEASE_API);
  if (!response.ok) return {};
  const release: { assets?: ReleaseAsset[] } = await response.json();
  return downloadsIn(release.assets ?? []);
}

/** The latest release's files, asked for once per visit. Nothing when GitHub does not answer; the buttons then open the release page. */
function latestDownloads(): Promise<Downloads> {
  latest ??= readLatest().catch(() => ({}));
  return latest;
}

const never = () => () => {};

function useDownload() {
  const platform = useSyncExternalStore<Platform | null>(never, () => platformOf(navigator), () => "mac");
  const [downloads, setDownloads] = useState<Downloads>({});

  useEffect(() => {
    let mounted = true;
    void latestDownloads().then((found) => mounted && setDownloads(found));
    return () => {
      mounted = false;
    };
  }, []);

  const file = platform ? downloads[platform] : undefined;
  const offered = platform === "windows" && !file ? null : platform;
  return { platform, offered, href: file ?? DOWNLOAD_URL };
}

/** Downloads the file for the visitor's computer. On anything Openpals has no file for, it opens the release page. */
export function DownloadButton({ light = false }: { light?: boolean }) {
  const { offered, href } = useDownload();
  return (
    <a className={light ? "button button-light" : "button button-dark"} href={href}>
      {offered ? <Logo name={NAMES[offered]} size={15} /> : null}
      {offered ? `Download for ${NAMES[offered]}` : "Download"}
    </a>
  );
}

export function DownloadLink() {
  const { href } = useDownload();
  return (
    <a className="button button-dark button-small" href={href}>
      Download
    </a>
  );
}

/** The line under the main button: the other platforms, or what is on offer when this one has no file yet. */
export function PlatformNote() {
  const { platform, offered } = useDownload();
  if (offered) {
    return (
      <p className="platform-note">
        <a href={DOWNLOAD_URL}>More platforms</a>
      </p>
    );
  }
  return <p className="platform-note">{platform === "windows" ? "Windows soon. On Mac and Linux today." : "For Mac and Linux."}</p>;
}
