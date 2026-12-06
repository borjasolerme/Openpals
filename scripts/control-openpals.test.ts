// What crosses from the launching shell into a fixture server: only what a
// test scripted on purpose. A real OpenAI key must never reach a fixture that
// could send it to OpenAI.
import { join } from "node:path";
import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";

import { verificationServerEnvironment } from "./control-openpals.ts";

const childEnv = (parentEnv: NodeJS.ProcessEnv) => verificationServerEnvironment(parentEnv, join(tmpdir(), "openpals-fixture-env"), 9100);

describe("a fixture driven from a real browser", () => {
  it("trusts this machine's browsers as `pnpm dev` does, unless the caller tests the sign-in", () => {
    expect(childEnv({}).OPENPALS_DEV_TRUST_LOCAL_BROWSER).toBe("1");
    expect(childEnv({ OPENPALS_DEV_TRUST_LOCAL_BROWSER: "0" })).not.toHaveProperty("OPENPALS_DEV_TRUST_LOCAL_BROWSER");
  });
});

describe("the fixture's fake engine knobs", () => {
  it("lets the Claude fake's knobs and the Codex fake's background-call knobs cross, and nothing else", () => {
    const env = childEnv({
      FAKE_CLAUDE_TEXT_ROUTES: "/tmp/routes.json", FAKE_CODEX_TEXT_ROUTES: "/tmp/codex-routes.json", FAKE_CODEX_TEXT_LOG: "/tmp/codex.jsonl",
      FAKE_CODEX_MODE: "approval", FAKE_CODEX_DUMP: "/tmp/codex-dump.json", SOME_SECRET: "x",
    });
    expect(env).toMatchObject({ FAKE_CLAUDE_TEXT_ROUTES: "/tmp/routes.json", FAKE_CODEX_TEXT_ROUTES: "/tmp/codex-routes.json", FAKE_CODEX_TEXT_LOG: "/tmp/codex.jsonl" });
    for (const key of ["FAKE_CODEX_MODE", "FAKE_CODEX_DUMP", "SOME_SECRET"]) expect(env, key).not.toHaveProperty(key);
  });

  it("lets every fake's scripted stream cross, for a reply that arrives in pieces", () => {
    const env = childEnv({ FAKE_STREAM_SCRIPT: "/tmp/script.json", FAKE_STREAM_CADENCE: "3:90", FAKE_ACP_DUMP: "/tmp/acp.json" });
    expect(env).toMatchObject({ FAKE_STREAM_SCRIPT: "/tmp/script.json", FAKE_STREAM_CADENCE: "3:90" });
    expect(env).not.toHaveProperty("FAKE_ACP_DUMP");
  });
});

describe("the fixture's Live call environment", () => {
  it("passes a loopback fake GPT-Live and its key through", () => {
    expect(childEnv({ OPENPALS_OPENAI_LIVE_URL: " http://127.0.0.1:4100 ", OPENPALS_OPENAI_LIVE_KEY: "sk-fake" }))
      .toMatchObject({ OPENPALS_OPENAI_LIVE_URL: "http://127.0.0.1:4100", OPENPALS_OPENAI_LIVE_KEY: "sk-fake" });
    const noKey = childEnv({ OPENPALS_OPENAI_LIVE_URL: "http://127.0.0.1:4100" });
    expect(noKey.OPENPALS_OPENAI_LIVE_URL).toBe("http://127.0.0.1:4100");
    expect(noKey).not.toHaveProperty("OPENPALS_OPENAI_LIVE_KEY");
  });

  it("drops any other Live URL, and never lets the key cross without the fake", () => {
    for (const url of ["https://api.openai.com", "http://localhost:4100", "http://127.0.0.1:4100/v1", "http://192.0.2.1:4100", "http://127.0.0.1", ""]) {
      const env = childEnv({ OPENPALS_OPENAI_LIVE_URL: url, OPENPALS_OPENAI_LIVE_KEY: "sk-real" });
      expect(env, url).not.toHaveProperty("OPENPALS_OPENAI_LIVE_URL");
      expect(env, url).not.toHaveProperty("OPENPALS_OPENAI_LIVE_KEY");
    }
    expect(childEnv({ OPENPALS_OPENAI_LIVE_KEY: "sk-real" })).not.toHaveProperty("OPENPALS_OPENAI_LIVE_KEY");
  });
});

describe("the fixture's treg stand-in", () => {
  it("passes only a loopback treg stand-in through", () => {
    expect(childEnv({ OPENPALS_TREG_URL: " http://127.0.0.1:4300 " })).toMatchObject({ OPENPALS_TREG_URL: "http://127.0.0.1:4300" });
    for (const url of ["https://treg.to", "http://localhost:4300", "http://127.0.0.1:4300/x", ""]) expect(childEnv({ OPENPALS_TREG_URL: url }), url).not.toHaveProperty("OPENPALS_TREG_URL");
  });
});

