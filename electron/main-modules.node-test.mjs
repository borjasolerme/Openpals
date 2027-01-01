import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

test("every module the desktop app starts with finds what it imports", async () => {
  await build({
    entryPoints: [fileURLToPath(new URL("./main.mjs", import.meta.url))], bundle: true, write: false, platform: "node", format: "esm",
    packages: "external", logLevel: "silent",
  });
});
