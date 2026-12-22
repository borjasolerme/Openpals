import type { CSSProperties, ReactNode } from "react";
import { BotCarousel } from "../components/BotCarousel";
import { APPS, BOTS, DOWNLOAD_URL, ENGINES, GITHUB_URL } from "../components/data";
import { Logo } from "../components/Logo";
import { Mascot, type MascotName } from "../components/Mascot";
import { RevealOnScroll } from "../components/RevealOnScroll";
import { BriefScene, CalendarScene, HandoffScene, ReplayScene } from "../components/scenes/FeatureScenes";
import { ApproveScene, MachinesScene, TerminalScene } from "../components/scenes/PrivateScenes";
import { AccessScene, ModelScene, MoveScene } from "../components/scenes/TileScenes";
import { Stage } from "../components/Stage";
import { Typewriter } from "../components/Typewriter";

const ORBIT: MascotName[] = ["planner", "researcher", "writer", "developer", "inbox", "travel", "designer", "sun", "saucer", "asteroid"];

const PLANS = [
  { name: "Claude Code", use: 92, tint: "#d97757", limit: true },
  { name: "Codex", use: 38, tint: "#111111", limit: false },
  { name: "Cursor", use: 22, tint: "#6b6b6b", limit: false },
  { name: "Gemini", use: 12, tint: "#3a6df0", limit: false },
];

const ASSIGNED: Array<{ bot: MascotName; plan: string; switchTo?: string }> = [
  { bot: "developer", plan: "Claude Code", switchTo: "Codex" },
  { bot: "researcher", plan: "Codex" },
  { bot: "writer", plan: "Gemini" },
  { bot: "designer", plan: "Cursor" },
  { bot: "planner", plan: "Gemini" },
];

const FAQ = [
  { q: "Is it free?", a: "Yes. Openpals is open source. Bots run on subscriptions you already pay for." },
  { q: "Can I mix subscriptions?", a: "Yes. Sign in to several and pick one per bot. Switch when one hits its limit." },
  { q: "Where does my data go?", a: "To your computer or a server you own. We have no cloud." },
  { q: "What do I need?", a: "A Mac with Apple silicon or a Linux PC (beta), and one AI subscription." },
  { q: "Can I use it on my phone?", a: "Yes. Move your bots to an always-on server, then open them on your phone." },
  { q: "Can bots use my computer?", a: "Yes, if you allow it. They click, browse and install on a computer you pick." },
];

function AppleLogo() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" width="15" height="15">
      <path
        fill="currentColor"
        d="M11.2 8.5c0-1.6 1.3-2.4 1.4-2.5-.8-1.1-2-1.3-2.4-1.3-1-.1-2 .6-2.5.6s-1.3-.6-2.2-.6C4.4 4.7 3.3 5.4 2.7 6.4c-1.2 2.1-.3 5.2.9 6.9.6.8 1.2 1.7 2.1 1.7.8 0 1.2-.5 2.2-.5s1.3.5 2.2.5c.9 0 1.5-.8 2-1.7.6-.9.9-1.8.9-1.9 0 0-1.8-.7-1.8-2.9ZM9.6 3.6c.4-.6.8-1.3.7-2.1-.7 0-1.5.5-2 1-.4.5-.8 1.3-.7 2 .8.1 1.5-.4 2-.9Z"
      />
    </svg>
  );
}

function DownloadButton({ light = false }: { light?: boolean }) {
  return (
    <a className={light ? "button button-light" : "button button-dark"} href={DOWNLOAD_URL}>
      <AppleLogo />
      Download for Mac
    </a>
  );
}

/** A section opening: heading on the left, a two-tone line on the right. */
function SectionHead({ title, lead, rest }: { title: ReactNode; lead: string; rest?: string }) {
  return (
    <div className="section-head" data-reveal>
      <h2>{title}</h2>
      <p className="two-tone">
        <strong>{lead}</strong> {rest}
      </p>
    </div>
  );
}

function FeatureCard({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <article className="feature" data-reveal>
      <h3>{title}</h3>
      <p>{text}</p>
      <div className="feature-art">{children}</div>
    </article>
  );
}

function Marquee({ items, reverse = false }: { items: string[]; reverse?: boolean }) {
  const row = [...items, ...items, ...items, ...items];
  return (
    <div className={reverse ? "marquee reverse" : "marquee"} aria-hidden="true">
      <div className="marquee-track">
        {row.map((item, index) => (
          <span key={`${item}-${index}`}>
            <Logo name={item} size={reverse ? 20 : 26} />
            {item}
          </span>
        ))}
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <>
      <RevealOnScroll />

      <header className="nav">
        <a className="brand" href="/">
          <img src="/icon.svg" alt="" width="28" height="28" />
          Openpals
        </a>
        <nav className="nav-links" aria-label="Main">
          <a href="#team">Bots</a>
          <a href="#subscriptions">Subscriptions</a>
          <a href="#features">Features</a>
          <a href="#faq">FAQ</a>
        </nav>
        <div className="nav-actions">
          <a className="button button-ghost button-small" href={GITHUB_URL}>
            GitHub
          </a>
          <a className="button button-dark button-small" href={DOWNLOAD_URL}>
            Download
          </a>
        </div>
      </header>

      <main className="frame">
        <section className="hero">
          <h1>
            Your own AI bots.
            <br />
            <span>100% open source.</span>
          </h1>
          <div className="actions">
            <DownloadButton />
            <a className="button button-ghost" href={GITHUB_URL}>
              View on GitHub
            </a>
          </div>
          <p className="two-tone hero-right">
            <strong>Use your Claude Code, Codex, Cursor or Gemini subscription.</strong> Or several at once, a different one per bot.
          </p>
        </section>

        <Stage />

        <section className="engines" data-reveal>
          <p>Runs on the subscriptions you already have</p>
          <Marquee items={ENGINES} />
          <Marquee items={APPS} reverse />
        </section>

        <section className="block" id="subscriptions">
          <SectionHead title="Bring your own subscriptions." lead="Sign in to as many as you like." rest="Each bot uses the one you pick." />
          <div className="plans">
            <article className="card" data-reveal>
              {PLANS.map((plan) => (
                <div className={plan.limit ? "plan limit" : "plan"} style={{ "--use": `${plan.use}%`, "--tint": plan.tint } as CSSProperties} key={plan.name}>
                  <strong>
                    <Logo name={plan.name} size={18} />
                    {plan.name}
                  </strong>
                  <em>{plan.use}% used</em>
                  {plan.limit ? <span className="limit-badge">Limit reached</span> : null}
                  <span className="meter" aria-hidden="true">
                    <i />
                  </span>
                </div>
              ))}
            </article>
            <article className="card" data-reveal>
              {ASSIGNED.map((row) => {
                const bot = BOTS.find((item) => item.id === row.bot);
                const from = PLANS.find((plan) => plan.name === row.plan);
                const to = PLANS.find((plan) => plan.name === row.switchTo);
                return (
                  <div className={to ? "assign swapping" : "assign"} key={row.bot}>
                    <Mascot name={row.bot} size={30} />
                    <strong>{bot?.name}</strong>
                    <span className={to ? "engine-chip swap" : "engine-chip"}>
                      <span style={{ "--tint": from?.tint } as CSSProperties}>
                        <Logo name={row.plan} size={13} />
                        {row.plan}
                      </span>
                      {to ? (
                        <span style={{ "--tint": to.tint } as CSSProperties}>
                          <Logo name={to.name} size={13} />
                          {to.name}
                        </span>
                      ) : null}
                    </span>
                  </div>
                );
              })}
            </article>
          </div>
        </section>

        <section className="block" id="team">
          <SectionHead title="Meet the team." lead="One chat per bot." rest="Ten mascots, twelve colours, any job." />
          <div data-reveal>
            <BotCarousel />
          </div>
        </section>

        <section className="block" id="features">
          <SectionHead title="Everything a teammate does." lead="Give each bot a job." rest="Add another when the work grows." />
          <div className="features">
            <FeatureCard title="Takes initiative" text="Briefs you before you ask.">
              <BriefScene />
            </FeatureCard>

            <FeatureCard title="Uses a computer" text="Clicks, browses and installs for you.">
              <CalendarScene />
            </FeatureCard>

            <FeatureCard title="Learns a task once" text="Then repeats it without the AI.">
              <ReplayScene />
            </FeatureCard>

            <FeatureCard title="Works with the team" text="Bots hand work to each other.">
              <HandoffScene />
            </FeatureCard>
          </div>
        </section>

        <section className="ask" data-reveal>
          <h2>Just ask.</h2>
          <Typewriter />
        </section>

        <section className="private" id="private">
          <div className="private-inner">
            <SectionHead title="Yours alone." lead="100% open source." rest="No cloud of ours. There isn't one." />
            <div className="private-cards">
              <article className="dark-card" data-reveal>
                <h3>Your computers</h3>
                <p>Bots work where you put them.</p>
                <MachinesScene />
              </article>
              <article className="dark-card" data-reveal>
                <h3>Open source</h3>
                <p>Read it, fork it, run it.</p>
                <TerminalScene />
              </article>
              <article className="dark-card" data-reveal>
                <h3>You approve</h3>
                <p>Big moves wait for your yes.</p>
                <ApproveScene />
              </article>
            </div>
          </div>
        </section>

        <section className="block">
          <SectionHead title="And there's more." lead="Files, phone, models." rest="Your bots, everywhere." />
          <div className="bento">
            <article className="tile tile-wide" data-reveal>
              <h3>Files in the chat</h3>
              <p>PDF, Word and Excel.</p>
              <img src="/shots/file-viewer.webp" alt="A spreadsheet of venues open beside the Researcher's chat" width="1920" height="1200" />
            </article>
            <article className="tile tile-wide" data-reveal>
              <h3>On your phone</h3>
              <p>Or any browser.</p>
              <img src="/shots/phone.webp" alt="The bot list and the Planner's morning brief on a phone" width="1920" height="1200" />
            </article>
            <article className="tile" data-reveal>
              <h3>Any model</h3>
              <p>Each bot picks its own.</p>
              <ModelScene />
            </article>
            <article className="tile" data-reveal>
              <h3>Bring your bots</h3>
              <p>Move them over from Grok Bot.</p>
              <MoveScene />
            </article>
            <article className="tile" data-reveal>
              <h3>Your apps</h3>
              <p>You pick which bot uses which.</p>
              <AccessScene />
            </article>
          </div>
        </section>

        <section className="faq" id="faq">
          <h2 data-reveal>Questions</h2>
          <div className="faq-list" data-reveal>
            {FAQ.map((item) => (
              <details key={item.q}>
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="closing">
          <div className="orbit" aria-hidden="true">
            <div className="orbit-core grain" />
            <div className="orbit-ring">
              {ORBIT.map((name, index) => (
                <span style={{ "--a": `${(index * 360) / ORBIT.length}deg` } as CSSProperties} key={name}>
                  <Mascot name={name} size={54} />
                </span>
              ))}
            </div>
          </div>
          <div className="closing-copy" data-reveal>
            <h2>Meet your pals.</h2>
            <div className="actions">
              <DownloadButton light />
              <a className="button button-outline-light" href={GITHUB_URL}>
                View on GitHub
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="footer">
        <div className="footer-brand">
          <a className="brand" href="/">
            <img src="/icon.svg" alt="" width="26" height="26" />
            Openpals
          </a>
          <p>Your own AI bots, open source.</p>
          <div className="footer-mascots" aria-hidden="true">
            {BOTS.map((bot) => (
              <Mascot name={bot.id} size={22} key={bot.id} />
            ))}
          </div>
        </div>
        <nav aria-label="Product">
          <strong>Product</strong>
          <a href={DOWNLOAD_URL}>Download</a>
          <a href="#features">Features</a>
          <a href="#faq">FAQ</a>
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
    </>
  );
}
