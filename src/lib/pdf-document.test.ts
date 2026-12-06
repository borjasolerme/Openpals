import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { describe, expect, it } from "vitest";

import { pdfDocumentOptions, pdfPageText } from "./pdf-document";
import { PDF_NEEDS_PASSWORD, tinyPdf } from "@/testing/document-fixtures";

const FILES = "https://app.invalid/assets/pdfjs/";

describe("pdfDocumentOptions", () => {
  it("never runs a PDF's forms and loads pdf.js's files from the app", () => {
    const options = pdfDocumentOptions(new Uint8Array([1]), FILES);
    expect(options).toMatchObject({ enableXfa: false, cMapUrl: `${FILES}cmaps/`, standardFontDataUrl: `${FILES}standard_fonts/`, wasmUrl: `${FILES}wasm/` });
    expect(options).not.toHaveProperty("enableScripting");
  });

  it("opens a PDF without taking the caller's bytes, and reads its pages and text", async () => {
    const bytes = tinyPdf(["Hello", "World"], "/OpenAction << /S /JavaScript /JS (app.alert\\(1\\)) >> ");
    const task = getDocument({ ...pdfDocumentOptions(bytes, FILES), useWorkerFetch: false });
    try {
      const pdf = await task.promise;
      expect(bytes.byteLength).toBeGreaterThan(0);
      expect(pdf.numPages).toBe(2);
      const text = await (await pdf.getPage(2)).getTextContent();
      expect(text.items.map((item) => ("str" in item ? item.str : ""))).toEqual(["World"]);
    } finally {
      await task.destroy();
    }
  });

  it("rejects bytes that are not a PDF, and a PDF that needs a password", async () => {
    const invalid = getDocument(pdfDocumentOptions(new TextEncoder().encode("<html>not a pdf</html>"), FILES));
    await expect(invalid.promise).rejects.toMatchObject({ name: "InvalidPDFException" });
    await invalid.destroy();
    const locked = getDocument(pdfDocumentOptions(tinyPdf(["Secret"], "", PDF_NEEDS_PASSWORD), FILES));
    await expect(locked.promise).rejects.toMatchObject({ name: "PasswordException" });
    await locked.destroy();
  });
});

describe("pdfPageText", () => {
  it("joins a page's items as its text layer does: one break where a line ends, none for an empty item", () => {
    expect(pdfPageText([{ str: "Net revenue", hasEOL: true }, { str: "", hasEOL: true }, { str: "grew " }, { str: "12%" }, { type: "beginMarkedContent" }]))
      .toBe("Net revenue\ngrew 12%");
  });
});
