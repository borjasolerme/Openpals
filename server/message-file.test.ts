import { chmodSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import {
  MESSAGE_FILE_DOWNLOAD_MAX_BYTES,
  MESSAGE_FILE_MAX_BYTES,
  messageFileDisposition,
  messageFileDownloadName,
  messageAttachmentName,
  messageFileRoots,
  messageImageTargetAt,
  messageReferencesFile,
  listMessageFolder,
  messageFolderEntryName,
  openMessageFile,
  openMessageFolderEntry,
  editableFileVersion,
  messageFileVersion,
  saveDeliveredFile,
  saveMessageFile,
} from "./message-file.ts";
import { MARKDOWN_EDIT_MAX_BYTES } from "../shared/upload-limits.ts";

const referencesAttachment = (text: string, requested: string) => messageAttachmentName(text, requested) !== null;
const suite = mkdtempSync(join(tmpdir(), "openpals-message-file-"));
const workspace = join(suite, "workspace");
const outside = join(suite, "outside");

beforeEach(() => {
  rmSync(workspace, { recursive: true, force: true });
  rmSync(outside, { recursive: true, force: true });
  mkdirSync(workspace, { recursive: true });
  mkdirSync(outside, { recursive: true });
});

afterAll(() => rmSync(suite, { recursive: true, force: true }));

describe("message-linked files", () => {
  it("resolves a Markdown image from an opaque source offset", () => {
    const markdown = [
      "See this:",
      "",
      "![Direct](./direct.png)",
      "",
      "![Referenced][preview]",
      "",
      "[preview]: ./referenced.png",
    ].join("\n");

    expect(messageImageTargetAt(markdown, markdown.indexOf("![Direct]"))).toBe("./direct.png");
    expect(messageImageTargetAt(markdown, markdown.indexOf("![Referenced]"))).toBe("./referenced.png");
    expect(messageImageTargetAt(markdown, 1)).toBeNull();
    expect(messageImageTargetAt(markdown, -1)).toBeNull();
  });

  it("never widens an explicitly null pinned cwd to the configured folder", () => {
    expect(messageFileRoots({
      senderWorkspace: "/app/workspace",
      attachments: "/app/attachments",
      pinnedCwd: null,
      configuredCwd: "/later/project",
    })).toEqual(["/app/workspace", "/app/attachments"]);
    expect(messageFileRoots({
      senderWorkspace: "/app/workspace",
      attachments: "/app/attachments",
      pinnedCwd: undefined,
      configuredCwd: "/current/project",
    })[0]).toBe("/current/project");
  });

  it("matches Unix, Windows, and UNC links independently of the server OS", () => {
    expect(messageReferencesFile(
      "[Open the notes](file:///Users/milind/Project/release%20notes.md)",
      "/Users/milind/Project/release notes.md",
    )).toBe(true);
    expect(messageReferencesFile(
      "I created /Users/milind/Project/release notes.md for you.",
      "/Users/milind/Project/release notes.md",
    ))
      .toBe(false);
    expect(messageReferencesFile(
      "[Open it](C:\\Users\\Openpals\\report.md)",
      "C:\\Users\\Openpals\\report.md",
    )).toBe(true);
    expect(messageReferencesFile(
      "[Open it](file:///C:/Users/Openpals/release%20notes.md)",
      "C:\\Users\\Openpals\\release notes.md",
    )).toBe(true);
    expect(messageReferencesFile(
      "[Open it](file://server/share/phone%20report.md)",
      "\\\\server\\share\\phone report.md",
    )).toBe(true);
    expect(messageReferencesFile(
      "[This is a website](//server/share/phone%20report.md)",
      "\\\\server\\share\\phone report.md",
    )).toBe(false);
    expect(messageReferencesFile(
      "[Open A&amp;B](docs/A&amp;B.md \"download\")",
      "docs/A&B.md",
    )).toBe(true);
    expect(messageReferencesFile("<file:///Users/milind/report.md>", "/Users/milind/report.md"))
      .toBe(true);

    expect(messageReferencesFile(
      "[Open it](C:/Users/Openpals/drafts/../report.md)",
      "C:\\Users\\Openpals\\report.md",
    )).toBe(true);
    expect(messageReferencesFile("[Open it](/C:/Users/Openpals/report.md)", "C:/Users/Openpals/report.md"))
      .toBe(false);
    expect(messageReferencesFile("[Open it](C:/Users/Openpals/report.md)", "c:/users/openpals/report.md"))
      .toBe(false);
  });

  it("normalizes encoded Windows and UNC targets before authorization", () => {
    expect(messageReferencesFile(
      "[Open it](C:/Users/Openpals/release%20notes.md?download=1#latest)",
      "C:\\Users\\Openpals\\release notes.md",
    )).toBe(true);
    expect(messageReferencesFile(
      "[Web link](//server/share/team%20notes.md?download=1#latest)",
      "\\\\server\\share\\team notes.md",
    )).toBe(false);
    expect(messageReferencesFile(
      "[Open it](%5C%5Cserver%5Cshare%5Cteam%20notes.md?download=1)",
      "//server/share/team notes.md",
    )).toBe(true);

    expect(messageReferencesFile(
      "[Open it](C:/Users/Openpals/release%2520notes.md?download=1)",
      "C:\\Users\\Openpals\\release notes.md",
    )).toBe(false);
  });

  it("keeps a Windows path's backslash before punctuation, as in \\.openpals", () => {
    const report = "C:\\Users\\Openpals\\.openpals\\workspaces\\bot\\_drafts\\report.md";
    const chart = "C:\\Users\\Openpals\\.openpals\\workspaces\\bot\\chart.png";
    const notes = "C:\\Users\\Openpals\\.openpals\\release notes.md";
    const markdown = `[Report](${report})\n\n![Chart](${chart})\n\n[Notes][notes]\n\n[notes]: <${notes}>`;

    expect(messageReferencesFile(markdown, report)).toBe(true);
    expect(messageReferencesFile(markdown, notes)).toBe(true);
    expect(messageImageTargetAt(markdown, markdown.indexOf("![Chart]"))).toBe(chart);
    expect(messageReferencesFile(markdown, "C:\\Users\\Openpals.openpals\\workspaces\\bot_drafts\\report.md")).toBe(false);
  });

  it("resolves only definitions used by rendered reference links", () => {
    expect(messageReferencesFile(
      "[Open the report][Download]\n\n[download]: /Users/milind/report.md",
      "/Users/milind/report.md",
    )).toBe(true);
    expect(messageReferencesFile(
      "[unused]: /project/.env",
      "/project/.env",
    )).toBe(false);
  });

  it("does not grant file paths from Markdown that is not a rendered link", () => {
    const path = "/project/.env";
    for (const markdown of [
      "```markdown\n[x](/project/.env)\n```",
      "~~~\n[x](/project/.env)\n~~~",
      "    [x](/project/.env)",
      "\t[x](/project/.env)",
      "> ```\n> [x](/project/.env)\n> ```",
      "- ```markdown\n  [x](/project/.env)\n  ```",
      "`[x](/project/.env)`",
      "``look at `[x](/project/.env)` here``",
      "\\[x](/project/.env)",
      "<!-- [x](/project/.env) -->",
      "<attached-file path=\"/project/.env\" />",
      "I saved it at /project/.env.",
    ]) {
      expect(messageReferencesFile(markdown, path), markdown).toBe(false);
    }

    expect(messageReferencesFile(
      "`[sample](/project/.env)` but [open the real file](/project/.env)",
      path,
    )).toBe(true);
    expect(messageReferencesFile("\\![open](/project/.env)", path)).toBe(true);
    expect(messageReferencesFile("![preview](/project/.env)", path)).toBe(true);
    expect(messageReferencesFile("![preview][secret]\n\n[secret]: /project/.env", path)).toBe(true);
    expect(messageReferencesFile(
      "[not a valid destination](/project/foo\\ bar.md)",
      "/project/foo\\ bar.md",
    )).toBe(false);
  });

  it("matches only exact standalone attachment tags", () => {
    const path = "/app/attachments/report & notes.pdf";
    expect(referencesAttachment(
      '<attached-file path="/app/attachments/report &amp; notes.pdf" />',
      path,
    )).toBe(true);
    expect(referencesAttachment(
      'A note\n<attached-image path="/app/attachments/report &amp; notes.pdf" name="report.pdf" />\n',
      path,
    )).toBe(true);
    expect(referencesAttachment(`<attached-file path="${path}" />`, "/app/attachments/other.pdf"))
      .toBe(false);

    for (const text of [
      `Use <attached-file path="${path}" /> as an example`,
      `<attached-file path="${path}" /> as an example`,
      `\`<attached-file path="${path}" />\``,
      `\`\`\`\n<attached-file path="${path}" />\n\`\`\``,
      `    <attached-file path="${path}" />`,
      `> <attached-file path="${path}" />`,
      `<!-- example\n<attached-file path="${path}" />\n-->`,
      `<pre>\n<attached-file path="${path}" />\n</pre>`,
      `<div>\n<attached-file path="${path}" />\n</div>`,
      `<pasted-text>\n<attached-file path="${path}" />\n</pasted-text>`,
      `<attached-file name="report.pdf" path="${path}" />`,
      `<attached-file path="${path}" extra="yes" />`,
      `<attached-file path="${path}">`,
    ]) {
      expect(referencesAttachment(text, path), text).toBe(false);
    }
  });

  it("preserves the sanitized attachment display name", () => {
    const path = "/app/attachments/4e8d.pdf";
    expect(messageAttachmentName(
      `<attached-file path="${path}" name="Quarterly &amp; review.pdf" />`,
      path,
    )).toBe("Quarterly & review.pdf");
    expect(messageAttachmentName(`<attached-file path="${path}" name="../renamed.pdf" />`, path))
      .toBe("renamed.pdf");
    expect(messageAttachmentName("not an attachment", path)).toBeNull();
    expect(messageAttachmentName(`<attached-file path="${path}" />`, "\0")).toBeNull();
    const hostile = `folder\\sub/${"a".repeat(220)}\u202E\ud800.pdf`;
    const safe = messageAttachmentName(`<attached-file path="${path}" name="${hostile}" />`, path);
    expect(Buffer.byteLength(safe ?? "")).toBeLessThanOrEqual(180);
    expect(safe).not.toContain("/");
    expect(safe).not.toContain("\\");
    expect(() => messageFileDisposition(hostile)).not.toThrow();
  });

  it("bounds Unicode display names by UTF-8 bytes while preserving the extension", () => {
    const path = "/app/attachments/4e8d.pdf";
    const safe = messageAttachmentName(
      `<attached-file path="${path}" name="${"📄".repeat(100)}.pdf" />`,
      path,
    );

    expect(safe).toMatch(/\.pdf$/);
    expect(Buffer.byteLength(safe ?? "")).toBeLessThanOrEqual(180);
    expect(() => messageFileDisposition(safe ?? "")).not.toThrow();
  });

  it("opens encoded relative and file URL links through a stable handle", async () => {
    const path = join(workspace, "release notes.md");
    writeFileSync(path, "# unchanged bytes\n");

    const relative = await openMessageFile("release%20notes.md#today", [workspace]);
    expect(relative).toMatchObject({
      bytes: 18,
      name: "release notes.md",
      mime: "text/markdown; charset=utf-8",
    });
    expect(await relative.handle.readFile("utf8")).toBe("# unchanged bytes\n");
    await relative.handle.close();

    const absolute = await openMessageFile(pathToFileURL(path).href, [workspace]);
    expect(await absolute.handle.readFile("utf8")).toBe("# unchanged bytes\n");
    await absolute.handle.close();
  });

  it("normalizes an encoded Windows path before opening it", async () => {
    const path = process.platform === "win32"
      ? join(workspace, "release notes.md")
      : join(workspace, "C:\\Users\\Openpals\\release notes.md");
    const href = process.platform === "win32"
      ? `${path.replace("release notes.md", "release%20notes.md")}?download=1#latest`
      : "C:\\Users\\Openpals\\release%20notes.md?download=1#latest";
    writeFileSync(path, "windows path bytes");

    const opened = await openMessageFile(href, [workspace]);
    expect(await opened.handle.readFile("utf8")).toBe("windows path bytes");
    await opened.handle.close();
  });

  it("accepts an authored file URL without double-decoding percent or filename suffix characters", async () => {
    for (const name of ["demo#one.mp4", "r%20.pdf", "r .pdf"]) {
      const path = join(workspace, name);
      writeFileSync(path, name);
      const href = pathToFileURL(path).href;
      expect(messageReferencesFile(`[file](${href})`, href)).toBe(true);
      const opened = await openMessageFile(href, [workspace]);
      expect(opened.name).toBe(name);
      await opened.handle.close();
    }
  });

  it("serves OpenDocument formats with their standard MIME types", async () => {
    for (const [extension, mime] of [
      ["odt", "application/vnd.oasis.opendocument.text"],
      ["ods", "application/vnd.oasis.opendocument.spreadsheet"],
      ["odp", "application/vnd.oasis.opendocument.presentation"],
    ] as const) {
      writeFileSync(join(workspace, `document.${extension}`), "open document");
      const file = await openMessageFile(`document.${extension}`, [workspace]);
      expect(file.mime).toBe(mime);
      await file.handle.close();
    }
  });

  it("serves message-authorized video formats without changing the file ceiling", async () => {
    for (const [extension, mime] of [
      ["mp4", "video/mp4"], ["m4v", "video/x-m4v"],
      ["webm", "video/webm"], ["mov", "video/quicktime"],
    ]) {
      writeFileSync(join(workspace, `clip.${extension}`), "video fixture");
      const file = await openMessageFile(`clip.${extension}`, [workspace]);
      expect(file.mime).toBe(mime);
      await file.handle.close();
    }
    const large = join(workspace, "large.mp4");
    writeFileSync(large, "x");
    truncateSync(large, MESSAGE_FILE_MAX_BYTES + 1);
    await expect(openMessageFile(large, [workspace])).rejects.toMatchObject({ status: 413 });
  });

  it("refuses traversal and a symlink that resolves outside the allowed root", async () => {
    const secret = join(outside, "secret.md");
    writeFileSync(secret, "not for this conversation");
    symlinkSync(secret, join(workspace, "escape.md"));

    const refusal = { status: 403, code: "outside_workspace" };
    await expect(openMessageFile("../outside/secret.md", [workspace])).rejects.toMatchObject(refusal);
    await expect(openMessageFile(secret, [workspace])).rejects.toMatchObject(refusal);
    await expect(openMessageFile("escape.md", [workspace])).rejects.toMatchObject(refusal);
  });

  it("accepts only regular files no larger than the phone download ceiling", async () => {
    await expect(openMessageFile(".", [workspace]))
      .rejects.toMatchObject({ status: 400 });

    const large = join(workspace, "large.pdf");
    writeFileSync(large, "x");
    truncateSync(large, MESSAGE_FILE_MAX_BYTES + 1);
    await expect(openMessageFile("large.pdf", [workspace]))
      .rejects.toMatchObject({ status: 413 });
  });

  it("lets a saved download pass the preview ceiling and explains a file over the limit", async () => {
    const large = join(workspace, "reel.mp4");
    writeFileSync(large, "x");
    truncateSync(large, 26 * 1024 * 1024);

    await expect(openMessageFile("reel.mp4", [workspace])).rejects.toMatchObject({
      status: 413,
      code: "file_too_large",
      message: "This file is 26 MB, over the 25 MB limit for opening files from chat. The file itself is still saved as reel.mp4.",
    });
    const file = await openMessageFile("reel.mp4", [workspace], MESSAGE_FILE_DOWNLOAD_MAX_BYTES);
    expect(file.bytes).toBe(26 * 1024 * 1024);
    await file.handle.close();

    mkdirSync(join(workspace, "Reels"));
    writeFileSync(join(workspace, "Reels", "big.mp4"), "x");
    truncateSync(join(workspace, "Reels", "big.mp4"), 26 * 1024 * 1024);
    await expect(openMessageFolderEntry("Reels/", "big.mp4", [workspace])).rejects.toMatchObject({ status: 413 });
    const entry = await openMessageFolderEntry("Reels/", "big.mp4", [workspace], MESSAGE_FILE_DOWNLOAD_MAX_BYTES);
    await entry.handle.close();

    truncateSync(large, MESSAGE_FILE_DOWNLOAD_MAX_BYTES + 1);
    await expect(openMessageFile("reel.mp4", [workspace], MESSAGE_FILE_DOWNLOAD_MAX_BYTES))
      .rejects.toMatchObject({ status: 413, message: expect.stringMatching(/^This file is 500\.1 MB, over the 500 MB limit/) });
  });

  it("lists the regular files directly inside a linked folder", async () => {
    const folder = join(workspace, "Posts", "2026-10-07_News");
    mkdirSync(join(folder, "nested"), { recursive: true });
    writeFileSync(join(folder, "b.png"), "png");
    writeFileSync(join(folder, "a.md"), "# a");
    writeFileSync(join(folder, "nested", "deep.txt"), "not listed");

    await expect(openMessageFile("Posts/2026-10-07_News/", [workspace]))
      .rejects.toMatchObject({ status: 400, code: "directory" });
    await expect(listMessageFolder("Posts/2026-10-07_News/", [workspace])).resolves.toEqual({
      name: "2026-10-07_News",
      entries: [
        { name: "a.md", bytes: 3, mime: "text/markdown; charset=utf-8" },
        { name: "b.png", bytes: 3, mime: "image/png" },
      ],
      truncated: false,
    });

    const opened = await openMessageFolderEntry("Posts/2026-10-07_News/", "a.md", [workspace]);
    try {
      expect(opened).toMatchObject({ name: "a.md", bytes: 3 });
    } finally {
      await opened.handle.close();
    }
    await expect(openMessageFolderEntry("Posts/2026-10-07_News/", "nested", [workspace]))
      .rejects.toMatchObject({ status: 404 });
    expect(messageFolderEntryName("../secret.md")).toBeNull();
    expect(messageFolderEntryName("nested/deep.txt")).toBeNull();
    expect(messageFolderEntryName("..")).toBeNull();
    expect(messageFolderEntryName("a.md")).toBe("a.md");
  });

  it("refuses a folder outside the root and leaves out symlinks that escape it", async () => {
    writeFileSync(join(outside, "secret.md"), "not for this conversation");
    const refusal = { status: 403, code: "outside_workspace" };
    await expect(listMessageFolder(outside, [workspace])).rejects.toMatchObject(refusal);
    await expect(listMessageFolder("../outside", [workspace])).rejects.toMatchObject(refusal);
    symlinkSync(outside, join(workspace, "escape"));
    await expect(listMessageFolder("escape", [workspace])).rejects.toMatchObject(refusal);

    const folder = join(workspace, "posts");
    mkdirSync(folder);
    writeFileSync(join(folder, "kept.md"), "ok");
    symlinkSync(join(outside, "secret.md"), join(folder, "leak.md"));
    const listing = await listMessageFolder("posts", [workspace]);
    expect(listing.entries.map((entry) => entry.name)).toEqual(["kept.md"]);
    await expect(openMessageFolderEntry("posts", "leak.md", [workspace]))
      .rejects.toMatchObject({ status: 404 });
  });

  it("matches a raw file URL with non-ASCII names, then refuses it only for its folder", async () => {
    // Bots on macOS write the URL unencoded; Windows needs a real file URL.
    const url = (path: string) => process.platform === "win32" ? pathToFileURL(path).href : `file://${path}`;
    const folder = join(outside, "Posts", "2026-10-08_News");
    mkdirSync(join(folder, "00_غلاف"), { recursive: true });
    writeFileSync(join(outside, "PREVIEW.jpg"), "jpg");
    const file = url(join(outside, "PREVIEW.jpg"));
    const linkedFolder = url(folder);
    const nested = url(join(folder, "00_غلاف"));
    const text = `- [PREVIEW.jpg](${file})\n- [2026-10-08_News](${linkedFolder})\n- [00_غلاف](${nested})`;
    for (const href of [file, linkedFolder, nested]) expect(messageReferencesFile(text, href)).toBe(true);

    const roots = [workspace];
    const refusal = { status: 403, code: "outside_workspace" };
    await expect(openMessageFile(file, roots)).rejects.toMatchObject(refusal);
    await expect(openMessageFile(linkedFolder, roots)).rejects.toMatchObject(refusal);
    await expect(listMessageFolder(nested, roots)).rejects.toMatchObject(refusal);

    const opened = await openMessageFile(file, [workspace, outside]);
    await opened.handle.close();
    await expect(listMessageFolder(linkedFolder, [workspace, outside])).resolves.toMatchObject({ name: "2026-10-08_News" });
  });

  it("emits a safe UTF-8 attachment filename", () => {
    const header = messageFileDisposition("résumé \"final\".md");
    expect(header).toContain('filename="re_sume_ _final_.md"');
    expect(header).toContain("filename*=UTF-8''r%C3%A9sum%C3%A9%20%22final%22.md");
    expect(header).not.toContain("\r");
    expect(header).not.toContain("\n");
  });

  it("never lets a display name disguise the canonical file extension", () => {
    expect(messageFileDownloadName("Quarterly report.pdf", "4e8d.pdf")).toBe("Quarterly report.pdf");
    expect(messageFileDownloadName("setup.exe", "4e8d.pdf")).toBe("setup.pdf");
    expect(messageFileDownloadName("preview.jpg", "4e8d.png")).toBe("preview.png");
  });
});

describe("saving an edited Markdown file", () => {
  const save = (href: string, content: string, version: string | null = null, refuse: string[] = []) =>
    saveMessageFile(href, [workspace], content, { version, refuse });
  const versionOf = (path: string) => messageFileVersion(statSync(path));

  it("writes the new text over a linked file in the bot's folder and answers its new version", async () => {
    const brief = join(workspace, "brief.md");
    writeFileSync(brief, "# A much longer first draft\n");
    const saved = await save(pathToFileURL(brief).href, "# Short\n", versionOf(brief));
    expect(readFileSync(brief, "utf8")).toBe("# Short\n");
    expect(saved).toEqual({ version: versionOf(brief), bytes: 8 });
  });

  it("refuses a save made against an older version, and overwrites when told to", async () => {
    const brief = join(workspace, "brief.md");
    writeFileSync(brief, "one");
    const opened = versionOf(brief);
    writeFileSync(brief, "the bot wrote this meanwhile");
    await expect(save(brief, "mine", opened)).rejects.toMatchObject({ status: 409, code: "file_changed" });
    expect(readFileSync(brief, "utf8")).toBe("the bot wrote this meanwhile");
    await save(brief, "mine", null);
    expect(readFileSync(brief, "utf8")).toBe("mine");
  });

  it("never writes outside the roots, through a symlink, or to a second name of a file elsewhere", async () => {
    const secret = join(outside, "notes.md");
    writeFileSync(secret, "outside");
    await expect(save(secret, "x")).rejects.toMatchObject({ status: 403, code: "outside_workspace" });
    symlinkSync(secret, join(workspace, "link.md"));
    await expect(save(join(workspace, "link.md"), "x")).rejects.toMatchObject({ status: 403 });
    linkSync(secret, join(workspace, "hard.md"));
    await expect(save(join(workspace, "hard.md"), "x")).rejects.toMatchObject({ status: 403, code: "not_editable" });
    await expect(save(join(workspace, "..", "outside", "notes.md"), "x")).rejects.toMatchObject({ status: 403 });
    expect(readFileSync(secret, "utf8")).toBe("outside");
  });

  it("edits only Markdown, never a delivered copy, a read-only file, or more than the limit", async () => {
    writeFileSync(join(workspace, "data.json"), "{}");
    await expect(save(join(workspace, "data.json"), "x")).rejects.toMatchObject({ status: 415, code: "not_markdown" });
    const copies = join(workspace, "attachments");
    mkdirSync(copies);
    writeFileSync(join(copies, "copy.md"), "copy");
    await expect(save(join(copies, "copy.md"), "x", null, [copies])).rejects.toMatchObject({ status: 403, code: "not_editable" });
    const locked = join(workspace, "locked.md");
    writeFileSync(locked, "locked");
    chmodSync(locked, 0o444);
    await expect(save(locked, "x")).rejects.toMatchObject({ status: 403, code: "read_only" });
    writeFileSync(join(workspace, "big.md"), "small");
    await expect(save(join(workspace, "big.md"), "x".repeat(MARKDOWN_EDIT_MAX_BYTES + 1))).rejects.toMatchObject({ status: 413 });
    expect(readFileSync(join(workspace, "big.md"), "utf8")).toBe("small");
  });

  it("offers a version to edit against only for a Markdown file the viewer could save", async () => {
    writeFileSync(join(workspace, "brief.md"), "# Brief");
    writeFileSync(join(workspace, "data.csv"), "a,b");
    const brief = await openMessageFile(join(workspace, "brief.md"), [workspace]);
    const csv = await openMessageFile(join(workspace, "data.csv"), [workspace]);
    try {
      expect(await editableFileVersion(brief, [])).toBe(versionOf(join(workspace, "brief.md")));
      expect(await editableFileVersion(brief, [workspace])).toBeNull();
      expect(await editableFileVersion(csv, [])).toBeNull();
    } finally {
      await brief.handle.close();
      await csv.handle.close();
    }
  });
});

describe("saving an edited Markdown copy a bot delivered", () => {
  const copies = () => join(suite, "attachments");
  const deliver = (text: string, name = "brief.md") => {
    mkdirSync(copies(), { recursive: true });
    const source = join(workspace, name);
    const copy = join(copies(), `copy-${name}`);
    writeFileSync(source, text);
    writeFileSync(copy, text);
    return { source, copy };
  };
  const save = (copy: string, source: string | null, content: string, version: string | null) =>
    saveDeliveredFile({ href: copy, roots: [copies()] }, source ? { href: source, roots: [workspace, copies()], refuse: [copies()] } : null, content, version);
  const versionOf = (path: string) => messageFileVersion(statSync(path));

  beforeEach(() => rmSync(copies(), { recursive: true, force: true }));

  it("writes the bot's original and the chat's copy, and answers the copy's new version", async () => {
    const { source, copy } = deliver("# Draft\n");
    const saved = await save(copy, source, "# Edited\n", versionOf(copy));
    expect(readFileSync(source, "utf8")).toBe("# Edited\n");
    expect(readFileSync(copy, "utf8")).toBe("# Edited\n");
    expect(saved).toEqual({ version: versionOf(copy), bytes: 9 });
  });

  it("saves only the copy, and says why, when the original is gone, outside the bot's folders, or has other names", async () => {
    const gone = deliver("gone", "gone.md");
    rmSync(gone.source);
    expect(await save(gone.copy, gone.source, "mine", versionOf(gone.copy))).toMatchObject({ sourceUnchanged: "it is no longer there" });
    expect(readFileSync(gone.copy, "utf8")).toBe("mine");

    const elsewhere = join(outside, "notes.md");
    writeFileSync(elsewhere, "outside");
    const far = deliver("outside", "far.md");
    expect(await save(far.copy, elsewhere, "mine", versionOf(far.copy))).toMatchObject({ sourceUnchanged: "it is outside the bot's folders" });
    expect(readFileSync(elsewhere, "utf8")).toBe("outside");

    const linked = deliver("linked", "linked.md");
    linkSync(linked.source, join(outside, "second-name.md"));
    const answer = await save(linked.copy, linked.source, "mine", versionOf(linked.copy));
    expect(answer.sourceUnchanged).toMatch(/other names/);
    expect(readFileSync(join(outside, "second-name.md"), "utf8")).toBe("linked");
    expect(readFileSync(linked.copy, "utf8")).toBe("mine");

    const unrecorded = deliver("old", "old.md");
    expect(await save(unrecorded.copy, null, "mine", versionOf(unrecorded.copy))).toMatchObject({ sourceUnchanged: expect.any(String) });
  });

  it("never follows a symlinked original out of the bot's folders", async () => {
    const elsewhere = join(outside, "notes.md");
    writeFileSync(elsewhere, "outside");
    mkdirSync(copies(), { recursive: true });
    const copy = join(copies(), "copy.md");
    writeFileSync(copy, "outside");
    symlinkSync(elsewhere, join(workspace, "link.md"));
    expect((await save(copy, join(workspace, "link.md"), "mine", versionOf(copy))).sourceUnchanged).toBeTruthy();
    expect(readFileSync(elsewhere, "utf8")).toBe("outside");
  });

  it("refuses to replace an original that no longer matches the copy, or a copy changed since it was opened, unless told to", async () => {
    const { source, copy } = deliver("sent");
    const opened = versionOf(copy);
    writeFileSync(source, "the bot kept working");
    await expect(save(copy, source, "mine", opened)).rejects.toMatchObject({ status: 409, code: "source_changed" });
    expect(readFileSync(source, "utf8")).toBe("the bot kept working");
    expect(readFileSync(copy, "utf8")).toBe("sent");

    writeFileSync(copy, "another save landed");
    await expect(save(copy, source, "mine", opened)).rejects.toMatchObject({ status: 409, code: "file_changed" });

    await save(copy, source, "mine", null);
    expect(readFileSync(source, "utf8")).toBe("mine");
    expect(readFileSync(copy, "utf8")).toBe("mine");
  });

  it("edits only a Markdown copy within the limit", async () => {
    mkdirSync(copies(), { recursive: true });
    writeFileSync(join(copies(), "data.json"), "{}");
    await expect(save(join(copies(), "data.json"), null, "x", null)).rejects.toMatchObject({ status: 415, code: "not_markdown" });
    const { source, copy } = deliver("small");
    await expect(save(copy, source, "x".repeat(MARKDOWN_EDIT_MAX_BYTES + 1), null)).rejects.toMatchObject({ status: 413 });
    expect(readFileSync(source, "utf8")).toBe("small");
    expect(readFileSync(copy, "utf8")).toBe("small");
  });
});
