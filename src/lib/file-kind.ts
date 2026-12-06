export type FileKind = "pdf" | "document" | "text" | "sheet" | "slides" | "code" | "archive" | "image" | "video" | "audio" | "other";

const EXTENSIONS: Record<Exclude<FileKind, "other">, readonly string[]> = {
  pdf: ["pdf"],
  document: ["doc", "docx", "odt", "rtf", "pages"],
  text: ["txt", "md", "markdown", "log"],
  sheet: ["xls", "xlsx", "xlsm", "ods", "csv", "tsv", "numbers"],
  slides: ["ppt", "pptx", "odp", "key"],
  code: [
    "js", "jsx", "mjs", "cjs", "ts", "tsx", "py", "rb", "go", "rs", "java", "kt", "swift", "c", "h", "cpp", "cs", "php", "sh", "sql",
    "html", "htm", "css", "json", "yaml", "yml", "toml", "xml",
  ],
  archive: ["zip", "tar", "gz", "tgz", "bz2", "xz", "7z", "rar", "dmg"],
  image: ["png", "jpg", "jpeg", "gif", "webp", "svg", "heic", "avif", "bmp", "tiff"],
  video: ["mp4", "m4v", "mov", "webm", "mkv", "avi"],
  audio: ["mp3", "m4a", "wav", "ogg", "opus", "flac", "aac"],
};

const KIND_BY_EXTENSION = new Map<string, FileKind>(
  (Object.entries(EXTENSIONS) as Array<[FileKind, readonly string[]]>).flatMap(([kind, extensions]) => extensions.map((extension) => [extension, kind] as const)),
);

export function fileExtension(name: string): string {
  return /\.([a-z0-9]{1,8})$/i.exec(name.trim())?.[1]?.toLowerCase() ?? "";
}

export function fileKind(name: string): FileKind {
  return KIND_BY_EXTENSION.get(fileExtension(name)) ?? "other";
}

export function fileSizeLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 102.4) / 10} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${Math.round(bytes / (1024 * 102.4)) / 10} MB`;
  return `${Math.round(bytes / (1024 * 1024 * 102.4)) / 10} GB`;
}
