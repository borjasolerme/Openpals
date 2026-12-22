import { reducedMotion } from "./reduced-motion";

export const TIP_OPEN_MS = 300;
export const TIP_LEAVE_MS = 100;
/** A tooltip shown this recently lets the next one open without the wait. */
export const TIP_NEIGHBOUR_MS = 200;

export interface TitleTip {
  id: number;
  anchor: Element;
  text: string;
  shortcut?: string;
}

const MODIFIERS = new Set(["Shift", "Control", "Alt", "Meta"]);
const TEXT_ENTRY = "input:not([type=checkbox], [type=radio], [type=button], [type=submit], [type=range]), textarea, [contenteditable=true]";

const plain = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();

function cutShort(element: Element): boolean {
  return [element, ...element.querySelectorAll("*")].some((node) =>
    (node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1) && getComputedStyle(node).overflow !== "visible");
}

/** Takes an element's `title` away, so the system draws nothing, without taking its accessible name or description. */
class HeldTitle {
  text: string;
  private readonly observer: MutationObserver;
  private readonly attribute: "aria-label" | "aria-description" | null;

  constructor(readonly element: Element, private readonly onText: () => void) {
    this.text = element.getAttribute("title") ?? "";
    const named = element.hasAttribute("aria-label") || element.hasAttribute("aria-labelledby") || element.matches("input, textarea, select") || plain(element.textContent ?? "") !== "";
    this.attribute = !named ? "aria-label"
      : element.hasAttribute("aria-description") || element.hasAttribute("aria-describedby") || element.getAttribute("aria-label") === this.text ? null : "aria-description";
    this.blank();
    this.observer = new MutationObserver(() => this.take());
    this.observer.observe(element, { attributes: true, attributeFilter: ["title"] });
  }

  private blank() {
    this.element.setAttribute("title", "");
    if (this.attribute && this.text) this.element.setAttribute(this.attribute, this.text);
  }

  private take() {
    const next = this.element.getAttribute("title");
    if (next === "") return;
    this.text = next ?? "";
    if (next !== null) this.blank();
    this.onText();
  }

  release() {
    this.observer.disconnect();
    if (this.element.getAttribute("title") === "" && this.text) this.element.setAttribute("title", this.text);
    if (this.attribute && this.element.getAttribute(this.attribute) === this.text) this.element.removeAttribute(this.attribute);
  }
}

/** Follows the pointer and the keyboard focus, and says which element's `title` to show and when. */
export class TitleTips {
  private readonly listening = new AbortController();
  private readonly resize = new ResizeObserver(() => { if (this.held && !this.held.element.isConnected) this.leave(); });
  private held: HeldTitle | null = null;
  private tip: TitleTip | null = null;
  private lastId = 0;
  private hiddenAt = -Infinity;
  private opening: number | undefined;
  private leaving: number | undefined;

  constructor(private readonly show: (tip: (TitleTip & { leaving: boolean }) | null) => void) {
    const on = (type: string, listener: (event: never) => void) =>
      document.addEventListener(type, listener as EventListener, { capture: true, passive: true, signal: this.listening.signal });
    on("pointerover", (event: PointerEvent) => { if (event.pointerType !== "touch") this.enter(event.target); });
    on("pointerout", (event: PointerEvent) => { if (event.relatedTarget === null) this.leave(); });
    on("pointerdown", () => this.hide());
    on("scroll", () => this.hide());
    on("keydown", (event: KeyboardEvent) => { if (!MODIFIERS.has(event.key)) this.hide(); });
    on("focusin", (event: FocusEvent) => {
      const target = event.target as Element;
      if (target.matches(":focus-visible") && !target.matches(TEXT_ENTRY)) this.enter(target);
    });
    on("focusout", (event: FocusEvent) => { if (this.held?.element.contains(event.target as Node)) this.leave(); });
  }

  stop() {
    this.listening.abort();
    this.leave();
    window.clearTimeout(this.leaving);
    this.resize.disconnect();
  }

  private enter(target: EventTarget | null) {
    const element = target instanceof Element ? target.closest("[title]") : null;
    if (element === (this.held?.element ?? null)) return;
    this.leave();
    if (!element || element.matches("iframe")) return;
    this.held = new HeldTitle(element, () => this.refresh());
    this.resize.observe(element);
    const wait = performance.now() - this.hiddenAt < TIP_NEIGHBOUR_MS ? 0 : TIP_OPEN_MS;
    this.opening = window.setTimeout(() => this.open(), wait);
  }

  private leave() {
    this.hide();
    if (!this.held) return;
    this.resize.unobserve(this.held.element);
    this.held.release();
    this.held = null;
  }

  private open() {
    const held = this.held;
    if (!held?.element.isConnected || !held.text.trim()) return;
    const { element, text } = held;
    if (element.matches('[aria-haspopup][aria-expanded="true"]')) return;
    const shortcut = element.getAttribute("data-shortcut") ?? undefined;
    if (!shortcut && plain((element as HTMLElement).innerText ?? "") === plain(text) && !cutShort(element)) return;
    window.clearTimeout(this.leaving);
    this.tip = { id: ++this.lastId, anchor: element, text, shortcut };
    this.show({ ...this.tip, leaving: false });
  }

  private refresh() {
    if (!this.tip || !this.held) return;
    if (!this.held.text.trim()) return this.hide();
    this.tip = { ...this.tip, text: this.held.text };
    this.show({ ...this.tip, leaving: false });
  }

  private hide() {
    window.clearTimeout(this.opening);
    if (!this.tip) return;
    this.hiddenAt = performance.now();
    const tip = this.tip;
    this.tip = null;
    if (reducedMotion()) return this.show(null);
    this.show({ ...tip, leaving: true });
    this.leaving = window.setTimeout(() => this.show(null), TIP_LEAVE_MS);
  }
}
