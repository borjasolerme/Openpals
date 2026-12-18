const DOWNLOAD_URL = "https://github.com/borjasolerme/Openpals/releases/latest";
const GITHUB_URL = "https://github.com/borjasolerme/Openpals";

const FEATURES = [
  { title: "One chat each", text: "Talk to every bot like a contact." },
  { title: "No new bill", text: "Runs on your Claude or Codex plan." },
  { title: "On your computer", text: "Or a server you own. No hosted cloud." },
];

const SHOWCASE = [
  {
    title: "Automations",
    text: "Morning briefs, tidy inboxes, nightly tests.",
    image: "/shots/automations.webp",
    alt: "Automations list: Morning brief, Tidy the inbox, Nightly test run",
  },
  {
    title: "Files in the chat",
    text: "PDF, Word and Excel, next to the reply.",
    image: "/shots/file-viewer.webp",
    alt: "A spreadsheet of offsite venues open beside the Researcher's chat",
  },
  {
    title: "On your phone",
    text: "Or in any browser.",
    image: "/shots/phone.webp",
    alt: "The bot list and the Planner's morning brief on a phone",
  },
];

function DownloadButton() {
  return (
    <a className="button button-primary" href={DOWNLOAD_URL}>
      <svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16">
        <path
          fill="currentColor"
          d="M11.2 8.5c0-1.6 1.3-2.4 1.4-2.5-.8-1.1-2-1.3-2.4-1.3-1-.1-2 .6-2.5.6s-1.3-.6-2.2-.6C4.4 4.7 3.3 5.4 2.7 6.4c-1.2 2.1-.3 5.2.9 6.9.6.8 1.2 1.7 2.1 1.7.8 0 1.2-.5 2.2-.5s1.3.5 2.2.5c.9 0 1.5-.8 2-1.7.6-.9.9-1.8.9-1.9 0 0-1.8-.7-1.8-2.9ZM9.6 3.6c.4-.6.8-1.3.7-2.1-.7 0-1.5.5-2 1-.4.5-.8 1.3-.7 2 .8.1 1.5-.4 2-.9Z"
        />
      </svg>
      Download for Mac
    </a>
  );
}

export default function Page() {
  return (
    <>
      <header className="nav">
        <a className="brand" href="/">
          <img src="/icon.svg" alt="" width="28" height="28" />
          Openpals
        </a>
        <nav className="nav-links">
          <a href={GITHUB_URL}>GitHub</a>
          <a className="button button-small" href={DOWNLOAD_URL}>
            Download
          </a>
        </nav>
      </header>

      <main>
        <section className="hero">
          <h1>Your AI team.</h1>
          <p className="lead">Chat with bots that work for you.</p>
          <div className="actions">
            <DownloadButton />
            <a className="button button-ghost" href={GITHUB_URL}>
              View on GitHub
            </a>
          </div>
          <p className="fine">For Apple silicon Macs</p>
          <div className="window">
            <img
              src="/shots/bots.webp"
              alt="Openpals with a list of bots and the Researcher's chat with a venue table"
              width="1920"
              height="1200"
            />
          </div>
        </section>

        <section className="features" aria-label="Why Openpals">
          {FEATURES.map((feature) => (
            <div className="feature" key={feature.title}>
              <h2>{feature.title}</h2>
              <p>{feature.text}</p>
            </div>
          ))}
        </section>

        {SHOWCASE.map((item, index) => (
          <section className={index % 2 ? "showcase flip" : "showcase"} key={item.title}>
            <div className="showcase-text">
              <h2>{item.title}</h2>
              <p>{item.text}</p>
            </div>
            <div className="window">
              <img src={item.image} alt={item.alt} width="1920" height="1200" loading="lazy" />
            </div>
          </section>
        ))}

        <section className="closing">
          <img src="/icon.svg" alt="" width="72" height="72" />
          <h2>Meet your pals.</h2>
          <DownloadButton />
        </section>
      </main>

      <footer className="footer">
        <span>Openpals · Apache-2.0</span>
        <a href={GITHUB_URL}>GitHub</a>
      </footer>
    </>
  );
}
