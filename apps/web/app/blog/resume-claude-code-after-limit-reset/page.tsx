import { CodeBlock } from "../../../components/blog/CodeBlock";
import { PostDate } from "../../../components/blog/PostDate";
import { DOWNLOAD_URL, GITHUB_URL } from "../../../components/data";
import { BLOG, inlineJson, pageMetadata, postBySlug, postJsonLd, postPath } from "../../../components/site";

const post = postBySlug("resume-claude-code-after-limit-reset");
const pictures = postPath(post);

export const metadata = pageMetadata({ title: post.title, description: post.description, path: postPath(post), article: post });

export default function ResumeClaudeCodeAfterLimitReset() {
  return (
    <article className="post">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: inlineJson(postJsonLd(post)) }} />
      <nav className="post-crumbs" aria-label="Breadcrumb">
        <a href={BLOG.path}>Blog</a>
        <PostDate value={post.published} />
      </nav>
      <h1>{post.heading}</h1>

      <p>
        To resume Claude Code after a usage limit reset, leave the terminal session open. Since version 2.1.234, a
        session signed in with a Claude subscription waits for the reset and picks the task up by itself.
      </p>
      <p>
        That covers the 5-hour limit in an open terminal. A weekly limit needs one choice from you, and a{" "}
        <code>claude -p</code> script stops at once unless you set a variable first.
      </p>
      <p>
        We ran the terminal, script and Openpals cases on 26 December 2026 with Claude Code 2.1.355 on Linux. Waiting
        for real limits would have taken days, so a small local program stood in for the limit: it sent Claude Code
        the "limit reached" reply until a reset time we chose, then let requests through to Claude. The job was to
        create three files, one at a time, so we could see where it stopped.
      </p>

      <nav className="post-toc" aria-labelledby="on-this-page">
        <p id="on-this-page">On this page</p>
        <ul>
          <li>
            <a href="#what-happens">What happens when you hit the limit</a>
          </li>
          <li>
            <a href="#terminal">In an open terminal</a>
          </li>
          <li>
            <a href="#weekly">When the weekly limit is days away</a>
          </li>
          <li>
            <a href="#headless">In a script with <code>claude -p</code></a>
          </li>
          <li>
            <a href="#stopped">Resume a run that already stopped</a>
          </li>
          <li>
            <a href="#openpals">The same thing in Openpals</a>
          </li>
        </ul>
      </nav>

      <h2 id="what-happens">What happens when you hit the limit</h2>
      <div className="post-table">
        <table>
          <thead>
            <tr>
              <th scope="col">Where Claude Code runs</th>
              <th scope="col">What it does at the limit</th>
              <th scope="col">What you do</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Open terminal, 5-hour limit</th>
              <td>Waits, then continues</td>
              <td>Keep it open</td>
            </tr>
            <tr>
              <th scope="row">Open terminal, weekly limit more than 24 hours away</th>
              <td>Opens a menu</td>
              <td>Pick the wait</td>
            </tr>
            <tr>
              <th scope="row"><code>claude -p</code> in a script or cron job</th>
              <td>Stops with an error</td>
              <td>Set <code>CLAUDE_CODE_RETRY_WATCHDOG=1</code></td>
            </tr>
            <tr>
              <th scope="row">Desktop app, Code tab</th>
              <td>Shows a card with a checkbox</td>
              <td>Tick "Auto-continue when limits reset"</td>
            </tr>
            <tr>
              <th scope="row"><a href="/">Openpals</a> chat</th>
              <td>Shows a button with the reset time</td>
              <td>Press it</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        The Desktop row comes from{" "}
        <a href="https://code.claude.com/docs/en/errors#youve-hit-your-session-limit">Anthropic's error guide</a>; we
        didn't run that one. Its checkbox appears for the 5-hour limit, and{" "}
        <a href="https://code.claude.com/docs/en/whats-new/2026-w33">the weekly card doesn't have it</a>.
      </p>
      <p>
        The 5-hour limit has two names. Anthropic's docs call it the session limit, while our terminal said "You've
        hit your 5-hour limit".
      </p>

      <h2 id="terminal">In an open terminal</h2>
      <p>There is nothing to install or switch on. When the limit arrived, our session showed this:</p>
      <CodeBlock label="Automatic continuation at the 5-hour limit" code={`Usage limit reached · limit resets 1:30pm
Continuing automatically at 1:30pm · esc to cancel`} />
      <p>
        The first file existed at that point. The limit ended at 13:30:39 and the session started again at 13:32:15,
        about a minute and a half later, with "Usage limit reset · Continuing automatically". It wrote the second and
        third files without touching the first.
      </p>
      <p>Three things can still leave you with an unfinished task:</p>
      <ul>
        <li>
          <strong>A permission prompt.</strong> Claude asks for approval as usual after it continues. If nobody is
          there, it waits. Our <a href={postPath(postBySlug("run-claude-code-overnight"))}>overnight script</a>{" "}
          refuses those requests and moves on. You can also{" "}
          <a href={postPath(postBySlug("claude-code-notifications"))}>get a notification when Claude is waiting</a>.
        </li>
        <li>
          <strong>A computer that slept.</strong> After more than about 30 minutes asleep across the reset, you have
          to press Enter.
        </li>
        <li>
          <strong>Three continuations in a row.</strong> Claude Code then stops continuing until you send a message or
          choose a wait again.
        </li>
      </ul>
      <p>
        Closing the session ends the wait, and reopening it later doesn't bring the wait back. In that case run{" "}
        <code>claude --continue</code> in the same folder and tell Claude to go on. These rules are in{" "}
        <a href="https://code.claude.com/docs/en/interactive-mode#wait-for-a-usage-limit-to-reset">Anthropic's page on
        the wait</a>, which also lists sessions that never get it, such as those using an API key.
        To go on from a different computer,{" "}
        <a href={postPath(postBySlug("move-claude-code-session-to-another-computer"))}>move the session there</a> first.
      </p>
      <p>To turn it off, open <code>/config</code> and switch off "Continue automatically at usage limit".</p>

      <h2 id="weekly">When the weekly limit is days away</h2>
      <p>
        Claude Code doesn't start a wait by itself when the reset is more than 24 hours off. We set one 30 hours ahead
        and got a menu:
      </p>
      <CodeBlock label="Weekly limit menu" code={`What do you want to do?
1. Stop and wait for limit to reset
2. Wait here, then continue automatically at Dec 27, 7:21pm
3. Ask your admin for more usage`} />
      <p>
        The second option starts the wait. The third depends on your plan; ours was a Team account. If you closed the
        menu, <code>/rate-limit-options</code> opens it again.
      </p>
      <p>
        The session has to stay open all that time, so choose this only on a computer that stays on. If the message
        names Opus or Sonnet, you can switch to a model outside that family with <code>/model</code> and keep working.
      </p>

      <h2 id="headless">In a script with <code>claude -p</code></h2>
      <p>
        A <code>claude -p</code> run doesn't wait. Ours ended after three seconds with exit code 1 and "You've hit
        your 5-hour limit". One variable changes that:
      </p>
      <CodeBlock label="Wait up to six hours for a reset" code={String.raw`CLAUDE_CODE_RETRY_WATCHDOG=1 \
CLAUDE_CODE_RETRY_WATCHDOG_MAX_USAGE_LIMIT_WAIT_MS=21600000 \
claude -p "Write the weekly report to report.md" --allowedTools Write`} copy />
      <p>
        The first line makes the run wait and try again. With a 75-second limit in the way, our run finished after 82
        seconds with all three files and exit code 0.
      </p>
      <p>
        The second line sets the longest wait you accept, in milliseconds. Here it is six hours, enough for a 5-hour
        limit. When the reset is further away, the run fails at once and your script can report it. We checked this
        with a one-hour maximum and a reset two hours off: exit code 1 after three seconds. Without a maximum, a
        weekly limit can keep the process waiting for days.
      </p>
      <p>
        You need version 2.1.301 or later for the maximum. Both variables are in Anthropic's{" "}
        <a href="https://code.claude.com/docs/en/errors#tune-retry-behavior">retry settings</a>.
      </p>
      <p>
        If cron starts the job, make sure a waiting run and the next one can't overlap. On Linux, putting{" "}
        <code>flock -n /tmp/report.lock</code> in front of the script skips a start while the last one is still going. Our guide
        to <a href={postPath(postBySlug("run-claude-code-on-a-schedule"))}>running Claude Code on a schedule</a>{" "}
        covers the rest of the setup.
      </p>

      <h2 id="stopped">Resume a run that already stopped</h2>
      <p>
        The work isn't lost. Claude Code saves the conversation, and the JSON output gives you its ID even when the
        run fails. Save it when you start the job:
      </p>
      <CodeBlock label="Save the session ID" code={String.raw`claude -p "Write the weekly report to report.md" \
  --allowedTools Write --output-format json > run.json`} copy />
      <p>
        After the reset, continue that conversation from the same folder (<code>jq</code> reads the ID from the file):
      </p>
      <CodeBlock label="Resume the stopped run" code={String.raw`claude -p "Continue where you stopped." \
  --resume "$(jq -r .session_id run.json)" --allowedTools Write`} copy />
      <p>
        Our stopped run had written one file of three. The resumed one wrote the other two and left the first alone.
      </p>
      <p>
        Before you resume a job that sends messages or changes data somewhere else, check what it finished. If the
        limit arrives between an action and Claude's note about it, "continue" may repeat the action.
      </p>

      <h2 id="openpals">The same thing in Openpals</h2>
      <p>
        <a href="/">Openpals</a> is our free, open source app for running bots on the Claude or ChatGPT plan you
        already have. It doesn't raise your limit. When a chat stops at one, you get the reset time and a button:
      </p>

      <figure className="shot shot-wide" tabIndex={0} role="region" aria-label="Continue button in a stopped Openpals chat">
        <img
          src={`${pictures}/continue-button.webp`}
          width={780}
          height={155}
          loading="lazy"
          decoding="async"
          alt="A stopped Openpals chat with the button Continue at 1:40 PM when your limit resets, above a notice that reads Claude limit reached, resets 1:40 PM"
        />
      </figure>

      <p>
        We gave a bot the same three-file job and stopped it after the first file. One press set up a single run for
        just after the reset, in the same conversation:
      </p>

      <figure className="shot shot-wide" tabIndex={0} role="region" aria-label="Openpals confirmation of the scheduled continuation">
        <img
          src={`${pictures}/continuation-set.webp`}
          width={780}
          height={218}
          loading="lazy"
          decoding="async"
          alt="Openpals confirms that Report writer continues the conversation when the Claude limit resets, first run today 1:41 PM, with Pause, Edit and Undo"
        />
      </figure>

      <p>
        The limit ended at 1:40:34 PM. The bot started again at 1:41:36 PM, about a minute later, and had the second
        and third files done by 1:42:01 PM. The first file kept its original time, so the bot didn't redo it.
      </p>
      <p>
        You don't have to keep the chat open, but Openpals has to be running on a computer that is awake. For a
        Claude Code session in the terminal, there's a script that{" "}
        <a href={postPath(postBySlug("run-claude-code-24-7"))}>brings it back after a crash or a reboot</a>.
      </p>
      <p>
        Scheduled jobs don't need the button. According to the{" "}
        <a href={`${GITHUB_URL}/blob/main/apps/docs/content/docs/features/automation.mdx`}>automation docs</a>, a run
        that hits a limit starts again once, a minute after the reset, if the reset is within 12 hours. An hourly or
        daily job whose next run is due soon after the reset waits for that one instead. We read that part and didn't
        run it.
      </p>
      <p>
        <a href={DOWNLOAD_URL}>Download Openpals</a> or read <a href={GITHUB_URL}>the code on GitHub</a>. If your jobs
        hit the limit often, start with{" "}
        <a href={postPath(postBySlug("run-claude-code-only-when-something-changes"))}>running Claude Code only when
        something changes</a>, which stops the quiet runs from using your plan at all.
      </p>
    </article>
  );
}
