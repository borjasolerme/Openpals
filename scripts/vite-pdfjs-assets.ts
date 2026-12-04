import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

const PDFJS = fileURLToPath(new URL("../node_modules/pdfjs-dist/", import.meta.url));

/** pdf.js fetches these by URL at run time: CMaps for text in non-embedded CJK fonts, the standard 14 fonts, and the
 * JPEG 2000 / JBIG2 image decoders. Security: quickjs-eval is pdf.js's sandbox for a PDF's own JavaScript, which the
 * app never runs, so it is never shipped. */
export function pdfjsAssetFiles(root = PDFJS): string[] {
  return ["cmaps", "standard_fonts", "wasm"].flatMap((folder) => readdirSync(join(root, folder))
    .filter((name) => !/quickjs/i.test(name))
    .map((name) => `${folder}/${name}`));
}

export function pdfjsAssetsDir(root = PDFJS): string {
  const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { version: string };
  return `assets/pdfjs-${version}`;
}

/** In development Vite serves them straight from node_modules. */
export function pdfjsAssets(root = PDFJS): Plugin {
  return {
    name: "openpals-pdfjs-assets",
    apply: "build",
    generateBundle() {
      const dir = pdfjsAssetsDir(root);
      for (const file of pdfjsAssetFiles(root)) {
        this.emitFile({ type: "asset", fileName: `${dir}/${file}`, source: readFileSync(join(root, file)) });
      }
    },
  };
}
