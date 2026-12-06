// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { localeMemo, setLocale, t } from "./i18n";
import { locales } from "@/locales";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let draws = 0;
const Label = localeMemo(function Label({ id }: { id: string }) {
  draws += 1;
  return createElement("span", { id }, t("engines.local"));
});

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  draws = 0;
  setLocale("en");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  setLocale("en");
});

describe("localeMemo", () => {
  it("keeps a drawn component as it is while its props and the language stay the same", () => {
    act(() => root.render(createElement(Label, { id: "a" })));
    act(() => root.render(createElement(Label, { id: "a" })));
    expect(draws).toBe(1);
  });

  it("draws it again in the new language when the shown language changes", () => {
    locales["zz"] = { "engines.local": "Lokal" };
    act(() => root.render(createElement(Label, { id: "a" })));
    const english = host.textContent;
    act(() => { setLocale("zz"); });
    expect(host.textContent).toBe("Lokal");
    expect(host.textContent).not.toBe(english);
    expect(draws).toBe(2);
  });
});
