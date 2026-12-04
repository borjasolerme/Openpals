/** The browser chrome (a phone's status bar, an installed web app's title bar) takes the page's own ground colour, so
 * it follows the light or dark skin instead of staying the colour index.html was written with. */
export function syncThemeColor(doc: Document = document): void {
  const ground = doc.defaultView?.getComputedStyle(doc.body).backgroundColor;
  if (!ground || ground === "transparent" || /,\s*0\)$/.test(ground)) return;
  const metas = [...doc.head.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
  const meta = metas.shift() ?? doc.head.appendChild(Object.assign(doc.createElement("meta"), { name: "theme-color" }));
  meta.removeAttribute("media");
  meta.content = ground;
  for (const extra of metas) extra.remove();
}

/** Keeps the theme colour in step with the skin, which is written to <html> on every change, the OS scheme included. */
export function watchThemeColor(doc: Document = document): () => void {
  const sync = () => syncThemeColor(doc);
  sync();
  const observer = new MutationObserver(sync);
  observer.observe(doc.documentElement, { attributes: true, attributeFilter: ["data-skin", "class", "style"] });
  return () => observer.disconnect();
}
