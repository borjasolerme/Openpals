import type { ReactNode } from "react";
import { PostDate } from "../../../components/blog/PostDate";
import { GITHUB_URL } from "../../../components/data";
import { DownloadButton } from "../../../components/Download";
import { compareByPath, compareJsonLd, inlineJson, pageMetadata, postBySlug, postPath } from "../../../components/site";

const page = compareByPath("/compare/openclaw");
const changeGuide = postPath(postBySlug("run-claude-code-only-when-something-changes"));
const webhookGuide = postPath(postBySlug("run-claude-code-from-a-webhook"));
const scheduleGuide = postPath(postBySlug("run-claude-code-on-a-schedule"));

export const metadata = pageMetadata({ title: page.title, description: page.description, path: page.path });

const ROWS: Array<[topic: string, openpals: ReactNode, openclaw: string]> = [
  [
    "Where you chat",
    "Its own app on Mac and Linux, in a browser or on your phone",
    "WhatsApp, Telegram, Slack, Discord, iMessage, Signal, Teams and more, plus its own dashboard and apps",
  ],
  [
    "Several agents",
    "A list of bots, each with its own chat, memory, skills and automations",
    "Multi-agent routing, with separate sessions per agent, workspace or sender",
  ],
  [
    "Computers",
    "Mac with Apple silicon. Linux desktop in beta, built from source. Servers on Ubuntu or Debian, or with Docker",
    "macOS, Windows and Linux, plus iOS and Android apps",
  ],
  [
    "Claude plan",
    "Through Claude Code, signed in where Openpals runs",
    "Through the Claude CLI login or a setup token, or an API key",
  ],
  [
    "Scheduled work",
    <>
      <a href={changeGuide}>Schedules</a>, <a href={webhookGuide}>webhooks</a> and events from connected apps
    </>,
    "Cron jobs, hooks and webhooks",
  ],
  ["Price", "Free. You pay for your AI plan and any server", "Free. You pay for your AI plan or API use and any server"],
  ["Licence", "Apache 2.0", "MIT"],
];

const SOURCES: Array<[label: string, href: string]> = [
  ["Openpals on GitHub", GITHUB_URL],
  ["OpenClaw docs", "https://docs.openclaw.ai/"],
  ["OpenClaw docs: Anthropic", "https://docs.openclaw.ai/providers/anthropic"],
  ["OpenClaw on GitHub", "https://github.com/openclaw/openclaw"],
];

export default function CompareOpenClaw() {
  return (
    <article className="post">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: inlineJson(compareJsonLd(page)) }} />
      <nav className="post-crumbs" aria-label="Breadcrumb">
        <a href="/">Home</a>
        <PostDate value={page.modified} />
      </nav>
      <h1>{page.heading}</h1>

      <p>
        Both are open source, run on your own hardware and can use a Claude plan you already pay for. The main difference is where you talk to
        them. OpenClaw answers inside chat apps such as WhatsApp, Telegram and Slack. Openpals is the chat app: each bot is a contact with its
        own chat.
      </p>

      <h2 id="side-by-side">Side by side</h2>
      <div className="post-table compare-table">
        <table>
          <caption>Checked on 23 December 2026 in the Openpals README and docs and in the OpenClaw docs.</caption>
          <thead>
            <tr>
              <td />
              <th scope="col">Openpals</th>
              <th scope="col">OpenClaw</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map(([topic, openpals, openclaw]) => (
              <tr key={topic}>
                <th scope="row">{topic}</th>
                <td data-label="Openpals">{openpals}</td>
                <td data-label="OpenClaw">{openclaw}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="post-sources">
        <p id="sources">Sources</p>
        <ul aria-labelledby="sources">
          {SOURCES.map(([label, href]) => (
            <li key={href}>
              <a href={href}>{label}</a>
            </li>
          ))}
        </ul>
      </div>

      <h2 id="choose-openclaw">Choose OpenClaw if</h2>
      <ul>
        <li>You want to message your assistant from WhatsApp, Telegram or another app you already use. Openpals does not do this.</li>
        <li>You want a Windows desktop app, or an established project with many channel plugins.</li>
      </ul>

      <h2 id="choose-openpals">Choose Openpals if</h2>
      <ul>
        <li>You want several bots with separate jobs, and one place to read what each has done.</li>
        <li>You want a bot to work on a second computer, such as a Mac mini, while its memory stays on your server.</li>
        <li>You prefer a desktop app to a chat channel and a settings file.</li>
      </ul>

      <h2 id="before-you-install">What to know before you install Openpals</h2>
      <p>
        Openpals is early. The Mac app is signed but not yet notarized by Apple, so macOS asks you to confirm the first time. You need a Claude
        or ChatGPT plan for Claude Code or Codex. Openpals offers to install either one if it is missing.
      </p>

      <h2 id="claude-subscription">Can both use a Claude subscription?</h2>
      <p>
        Yes. OpenClaw documents a Claude CLI login, and Openpals runs Claude Code itself. In both cases the work counts towards the limits of
        your plan. Anthropic can change how plans cover other apps, so check its current terms.
      </p>

      <h2 id="try-one-bot">Try one bot first</h2>
      <p>
        Create one bot with one repeating job, for example <a href={scheduleGuide}>a weekday morning brief</a>.
      </p>
      <div className="actions">
        <DownloadButton />
        <a className="button button-ghost" href={GITHUB_URL}>
          View on GitHub
        </a>
      </div>

      <p className="post-note">Openpals is not affiliated with OpenClaw.</p>
    </article>
  );
}
