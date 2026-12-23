import { DOWNLOAD_URL, GITHUB_URL } from "./data";
import { DownloadButton, DownloadLink } from "./Download";
import { PalRow } from "./PalRow";
import { BLOG, COMPARE_PAGES } from "./site";

/** `home` prefixes the homepage's section links: empty on the homepage, "/" elsewhere. */
type Props = { home?: string };

export function SiteHeader({ home = "" }: Props) {
  return (
    <header className="nav">
      <a className="brand" href="/">
        <img src="/icon.svg" alt="" width="28" height="28" />
        Openpals
      </a>
      <nav className="nav-links" aria-label="Main">
        <a href={`${home}#subscriptions`}>Subscriptions</a>
        <a href={`${home}#features`}>Features</a>
        <a href={`${home}#faq`}>FAQ</a>
      </nav>
      <div className="nav-actions">
        <a className="button button-ghost button-small" href={GITHUB_URL}>
          GitHub
        </a>
        <DownloadLink />
      </div>
    </header>
  );
}

export function SiteEnding({ home = "" }: Props) {
  return (
    <div className="ending">
      <section className="closing">
        <h2 data-reveal>Meet your pals.</h2>
        <div className="actions" data-reveal>
          <DownloadButton light />
          <a className="button button-outline-light" href={GITHUB_URL}>
            View on GitHub
          </a>
        </div>
        <PalRow />
      </section>

      <footer className="footer">
        <div className="footer-brand">
          <a className="brand" href="/">
            <img src="/icon.svg" alt="" width="26" height="26" />
            Openpals
          </a>
          <p>Your own AI bots, open source.</p>
        </div>
        <nav aria-label="Product">
          <strong>Product</strong>
          <a href={DOWNLOAD_URL}>Download</a>
          <a href={`${home}#features`}>Features</a>
          <a href={`${home}#faq`}>FAQ</a>
          <a href={BLOG.path}>Blog</a>
          {COMPARE_PAGES.map((page) => (
            <a key={page.path} href={page.path}>
              {page.footerLabel}
            </a>
          ))}
        </nav>
        <nav aria-label="Open source">
          <strong>Open source</strong>
          <a href={GITHUB_URL}>GitHub</a>
          <a href={`${GITHUB_URL}/blob/main/CONTRIBUTING.md`}>Contributing</a>
          <a href={`${GITHUB_URL}/blob/main/LICENSE`}>Apache-2.0</a>
        </nav>
        <nav aria-label="Run it">
          <strong>Run it</strong>
          <a href={`${GITHUB_URL}/blob/main/docs/deploy-vps.md`}>Self-hosting</a>
          <a href={`${GITHUB_URL}/blob/main/docs/phone-web-app.md`}>Phone</a>
          <a href={`${GITHUB_URL}/releases`}>Releases</a>
        </nav>
      </footer>
    </div>
  );
}
