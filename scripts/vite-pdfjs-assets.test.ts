import { describe, expect, it } from "vitest";
import { version } from "pdfjs-dist/legacy/build/pdf.mjs";

import { pdfjsAssetFiles, pdfjsAssetsDir } from "./vite-pdfjs-assets.ts";

describe("pdf.js assets", () => {
  const files = pdfjsAssetFiles();

  it("ships the CMaps, standard fonts and image decoders under a versioned folder", () => {
    expect(pdfjsAssetsDir()).toBe(`assets/pdfjs-${version}`);
    expect(files).toContain("cmaps/UniJIS-UCS2-H.bcmap");
    expect(files).toContain("standard_fonts/LiberationSans-Regular.ttf");
    expect(files).toContain("wasm/openjpeg.wasm");
    expect(files).toContain("wasm/jbig2.wasm");
  });

  it("never ships pdf.js's sandbox for a PDF's own JavaScript", () => {
    expect(files.filter((file) => /quickjs/i.test(file))).toEqual([]);
  });
});
