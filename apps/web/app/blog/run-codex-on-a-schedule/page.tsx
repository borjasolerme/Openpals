import { CodeBlock } from "../../../components/blog/CodeBlock";
import { PostDate } from "../../../components/blog/PostDate";
import { DOWNLOAD_URL, GITHUB_URL } from "../../../components/data";
import { BLOG, inlineJson, pageMetadata, postBySlug, postJsonLd, postPath } from "../../../components/site";
import morningPrompt from "./morning.md?raw";
import codexJob from "./codex-job.sh?raw";
import morningService from "./codex-morning.service?raw";
import morningTimer from "./codex-morning.timer?raw";
import morningPlist from "./local.codex-morning.plist?raw";

const post = postBySlug("run-codex-on-a-schedule");
const pictures = postPath(post);

export const metadata = pageMetadata({ title: post.title, description: post.description, path: postPath(post), article: post });

export default function RunCodexOnASchedule() {
  return (
    <article className="post">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: inlineJson(postJsonLd(post)) }} />
      <nav className="post-crumbs" aria-label="Breadcrumb">
        <a href={BLOG.path}>Blog</a>
        <PostDate value={post.published} />
      </nav>
      <h1>{post.heading}</h1>

      <p>
        To run Codex on a schedule, let cron, launchd or systemd start <code>codex exec</code>, the
        Codex command that works without a window. The Codex CLI has no scheduler of its own. The
        ChatGPT desktop app does, and it needs the app open.
      </p>
      <p>
        A one-line cron job failed twice before it worked for us. Then Codex couldn't find npm, and it
        ended with a success code when it had skipped a step. The script below handles all of that. If
        you'd rather not keep a script, a bot in <a href="/">Openpals</a> can do the same job from one
        message.
      </p>
      <p>
        We ran everything here on 30 December 2026, with Codex CLI 0.178.0 on Debian and 0.171.0 on a
        Mac, both signed in with a ChatGPT plan.
      </p>

      <nav className="post-toc" aria-labelledby="on-this-page">
        <p id="on-this-page">On this page</p>
        <ul>
          <li>
            <a href="#pick">Pick what starts Codex</a>
          </li>
          <li>
            <a href="#prompt">Write the prompt for an empty room</a>
          </li>
          <li>
            <a href="#script">The script</a>
          </li>
          <li>
            <a href="#start">Start it every weekday</a>
          </li>
          <li>
            <a href="#errors">Errors we got, and what fixes them</a>
          </li>
          <li>
            <a href="#write">Let Codex change files</a>
          </li>
          <li>
            <a href="#openpals">The same report from an Openpals bot</a>
          </li>
          <li>
            <a href="#usage">Keep an eye on your plan</a>
          </li>
        </ul>
      </nav>

      <h2 id="pick">Pick what starts Codex</h2>
      <div className="post-table">
        <table>
          <thead>
            <tr>
              <th scope="col">Start it with</th>
              <th scope="col">What has to be on</th>
              <th scope="col">If the computer was off or asleep</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row"><a href="https://learn.chatgpt.com/docs/automations?surface=app">Scheduled tasks in the ChatGPT app</a></th>
              <td>The computer and the app, for local files</td>
              <td>We didn't test it</td>
            </tr>
            <tr>
              <th scope="row"><a href="#cron">cron</a></th>
              <td>A Linux computer or server</td>
              <td>That run is skipped</td>
            </tr>
            <tr>
              <th scope="row"><a href="#systemd">systemd</a></th>
              <td>A Linux computer or server</td>
              <td>Runs once when it's back</td>
            </tr>
            <tr>
              <th scope="row"><a href="#launchd">launchd</a></th>
              <td>A Mac</td>
              <td>Runs once after sleep</td>
            </tr>
            <tr>
              <th scope="row"><a href="#openpals">An Openpals bot</a></th>
              <td>The computer and Openpals</td>
              <td>Runs once, up to 12 hours late</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        Scheduled tasks used to be called Automations. On the web or a phone they run in the cloud,
        without the files on your computer. For a repository on GitHub, OpenAI also has{" "}
        <a href="https://learn.chatgpt.com/docs/github-action">a GitHub Action</a>, which uses an API
        key. We didn't test that one either.
      </p>

      <h2 id="prompt">Write the prompt for an empty room</h2>
      <p>
        Our example is a morning report on a small shop project. The log has three errors from the last
        day, and a commit from the day before caused them. Save this as <code>~/bin/morning.md</code>:
      </p>
      <CodeBlock label="morning.md" code={morningPrompt} copy />
      <p>
        The <code>INCOMPLETE</code> line is there because Codex doesn't treat a skipped step as an
        error. We asked it to create a file in a read-only run, and to open a web page with the network
        off. It could do neither and said so in its answer, but{" "}
        <a href="https://learn.chatgpt.com/docs/non-interactive-mode"><code>codex exec</code></a> still
        ended with code 0. A scheduler reads that as a success.
      </p>
      <p>
        When we took the log file away, all three runs started with <code>INCOMPLETE</code>, and the
        script below turned that into code 2.
      </p>

      <h2 id="script">The script</h2>
      <p>
        First ask your own terminal where Codex and npm live. Cron and launchd don't read your shell
        settings, so they can't find either one if it came with nvm or Homebrew.
      </p>
      <CodeBlock label="Find Codex and npm" code={`dirname "$(command -v codex)"
dirname "$(command -v npm)"`} copy />
      <p>
        Save this as <code>~/bin/codex-job.sh</code>, with those two folders in the <code>PATH</code>{" "}
        line:
      </p>
      <CodeBlock label="codex-job.sh" code={codexJob} copy />
      <p>Try it by hand before you schedule it:</p>
      <CodeBlock label="Run the morning report" code={`chmod +x ~/bin/codex-job.sh
~/bin/codex-job.sh ~/code/shop ~/bin/morning.md
cat ~/codex-reports/morning-*.md`} copy />
      <p>Part of the report from our cron run:</p>
      <CodeBlock label="Sample morning report" code={`LOOK - Shipping labels fail when an order has no address

Errors in the last 24 hours

- 3 occurrences — shippingLabel() throws a TypeError when order.address is undefined.
  Affected orders 1044, 1047 and 1052.
- Failing line — src/cart.js:13
- Introduced by — 2d95b86 (Print shipping labels).`} />
      <p>
        It took 22 seconds, and Codex counted 5,326 tokens. The <code>.log</code> file next to the
        report has every command Codex ran.
      </p>
      <p>
        The line with <code>allow_login_shell=false</code> took us longest to find. Codex runs its
        commands in a login shell, and on Debian that shell throws away the <code>PATH</code> from the
        script. Codex started fine, then got <code>npm: command not found</code>. In one run it gave up
        on that step. In the others it went looking for npm and found it, which took extra time.
      </p>
      <p>
        With the setting, three runs took 15 to 20 seconds each. Without it, they took 42 to 46 seconds
        and used about 40% more tokens. It's a{" "}
        <a href="https://learn.chatgpt.com/docs/config-file/config-reference">normal Codex setting</a>,
        so you can also put <code>allow_login_shell = false</code> in <code>~/.codex/config.toml</code>.
        Codex's help already calls the <code>-c</code> option deprecated.
      </p>
      <p>
        <code>--sandbox read-only</code> stops Codex from changing the project, and{" "}
        <code>--ephemeral</code> keeps these runs out of your saved sessions. A Mac has no{" "}
        <code>timeout</code> command, so there the script runs without the 15-minute limit.
      </p>

      <h2 id="start">Start it every weekday</h2>

      <h3 id="cron">cron on Linux</h3>
      <p>Run <code>crontab -e</code> and add this line for 8:30 on weekdays:</p>
      <CodeBlock label="Weekday crontab entry" code={`30 8 * * 1-5 $HOME/bin/codex-job.sh $HOME/code/shop $HOME/bin/morning.md`} copy />
      <p>
        Cron uses the computer's own time zone. If the computer is off at 8:30, there is no report that
        day.
      </p>

      <h3 id="systemd">systemd on Linux</h3>
      <p>
        A systemd timer catches up. Save the first file as{" "}
        <code>~/.config/systemd/user/codex-morning.service</code>:
      </p>
      <CodeBlock label="codex-morning.service" code={morningService} copy />
      <p>Save the second one next to it as <code>codex-morning.timer</code>:</p>
      <CodeBlock label="codex-morning.timer" code={morningTimer} copy />
      <p>Then switch it on:</p>
      <CodeBlock label="Enable the systemd timer" code={`loginctl enable-linger
systemctl --user daemon-reload
systemctl --user enable --now codex-morning.timer
systemctl --user list-timers codex-morning.timer`} copy />
      <p>
        The first command lets the timer run while you're signed out.{" "}
        <a href="https://www.freedesktop.org/software/systemd/man/latest/systemd.timer.html"><code>Persistent=true</code></a>{" "}
        starts a run that was missed. We set the last run back to the day before, and the job started as
        soon as we switched the timer on. A failed run shows up in{" "}
        <code>systemctl --user <span style={{ whiteSpace: "nowrap" }}>--failed</span></code>.
      </p>

      <h3 id="launchd">launchd on a Mac</h3>
      <p>
        Save this as <code>~/Library/LaunchAgents/local.codex-morning.plist</code>. Write the full
        paths, because launchd doesn't understand <code>~</code> or <code>$HOME</code> here:
      </p>
      <CodeBlock label="local.codex-morning.plist" code={morningPlist} copy />
      <p>Load it, then start it once to see a report:</p>
      <CodeBlock label="Load and start the launch agent" code={`launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/local.codex-morning.plist
launchctl kickstart gui/$(id -u)/local.codex-morning`} copy />
      <p>
        Apple's manual (<code>man launchd.plist</code>) says a job missed during sleep starts when the
        Mac wakes, and several missed ones become one. You have to be logged in. To remove the job, run{" "}
        <code>launchctl bootout gui/<span style={{ whiteSpace: "nowrap" }}>$(id -u)</span>/local.codex-morning</code> and delete the file.
      </p>

      <h2 id="errors">Errors we got, and what fixes them</h2>
      <div className="post-table">
        <table>
          <thead>
            <tr>
              <th scope="col">What you see</th>
              <th scope="col">Why</th>
              <th scope="col">What to do</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row"><code>codex: not found</code></th>
              <td>Cron looks only in <code>/usr/bin</code> and <code>/bin</code></td>
              <td>Set <code>PATH</code> in the script</td>
            </tr>
            <tr>
              <th scope="row"><code>Not inside a trusted directory</code></th>
              <td>The job didn't start in a git project</td>
              <td>Pass the project folder, as the script does</td>
            </tr>
            <tr>
              <th scope="row"><code>npm: command not found</code> in the log</th>
              <td>Codex's login shell resets <code>PATH</code></td>
              <td>Keep <code>allow_login_shell=false</code></td>
            </tr>
            <tr>
              <th scope="row"><code>Not logged in</code>, code 1</th>
              <td>The scheduler runs as a user who never signed in</td>
              <td>Run <code>codex login</code> as that user</td>
            </tr>
            <tr>
              <th scope="row"><code>model is not supported when using Codex with a ChatGPT account</code></th>
              <td>The settings still name a retired model</td>
              <td>Change <code>model</code> in <code>~/.codex/config.toml</code></td>
            </tr>
            <tr>
              <th scope="row">The report counts 1 test and you have 2</th>
              <td>Inside the sandbox, <code style={{ whiteSpace: "nowrap" }}>node --test</code> counted our test file as one</td>
              <td>Use <code>node --test <span style={{ whiteSpace: "nowrap" }}>--test-isolation=none</span></code></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        The model error is the one that can break a job months after you set it up. Our Mac's settings
        named <code>gpt-5.6-sol</code>, which a ChatGPT plan no longer runs. The script wrote FAILED in
        the report, so we saw it the same minute.
      </p>
      <p>With the test count, a broken test still showed up as a failure. Only the number was off.</p>

      <h2 id="write">Let Codex change files</h2>
      <p>
        Change <code>read-only</code> to <code>workspace-write</code> in the script, and rewrite the
        prompt to say what it may edit. Codex can then write inside the project folder.{" "}
        <a href="https://learn.chatgpt.com/docs/agent-approvals-security">The network stays off</a>, so{" "}
        <code>npm install</code> or a call to your issue tracker won't work.
      </p>
      <p>
        Start with a report for a week or so. If you then want the fix as well, have{" "}
        <a href={`${postPath(postBySlug("make-codex-and-claude-code-work-together"))}#claude-reviews`}>Claude Code review what Codex wrote</a>{" "}
        before you read the diff.
      </p>

      <h2 id="openpals">The same report from an Openpals bot</h2>
      <p>
        <a href="/">Openpals</a> is our free, open source app for running bots on your ChatGPT and
        Claude plans. We made a bot, picked Codex as its engine and sent it one message:
      </p>
      <CodeBlock label="Message to the Openpals bot" code={`Every weekday at 8:30 AM, write the morning report for the project in ~/code/shop.

Read logs/app.log and use only the lines from the last 24 hours. Group the errors that share a cause and count them. For each group, find the line of code that fails and the commit that added it. Then run npm test and say how many tests pass and fail.

Don't change any files. Keep it under 150 words, the most frequent error first. If you couldn't do a step, say which one in the first line. If there are no errors and the tests pass, say nothing.`} copy wrap />
      <p>
        Half a minute later the schedule was set, with its time zone and buttons to pause, edit or undo
        it. We started the job by hand, and the report was in the chat after 40 seconds:
      </p>

      <figure className="shot shot-wide" tabIndex={0} role="region" aria-label="Morning report in an Openpals chat" style={{ maxWidth: 700, marginInline: "auto" }}>
        <img
          src={`${pictures}/morning-report.webp`}
          width={1400}
          height={808}
          loading="lazy"
          decoding="async"
          alt="Morning report in an Openpals chat: 3 errors in the last 24 hours from one cause, a missing shipping address in src/cart.js line 13, introduced by commit 2d95b86, with 2 tests passed"
        />
      </figure>

      <p>
        Because we asked it to say nothing on good days, the bot also wrote a small check that reads the
        log and runs the tests without AI. We took the errors out of the log and started it again. It
        ended after about a second, sent no message and used none of the ChatGPT plan. You can add{" "}
        <a href={postPath(postBySlug("run-claude-code-only-when-something-changes"))}>the same kind of check to a script</a>.
      </p>
      <p>
        Then we closed Openpals before a start time and opened it again a minute and a half after it.
        The report started two minutes later. After more than 12 hours, Openpals marks the run as missed
        and waits for the next one.
      </p>
      <p>
        Our bot had full access, so "don't change any files" was an instruction and nothing enforced it.
        The script above is stricter.
      </p>
      <p>
        <a href={DOWNLOAD_URL}>Download Openpals</a> or read{" "}
        <a href={GITHUB_URL}>the code on GitHub</a>.
      </p>

      <h2 id="usage">Keep an eye on your plan</h2>
      <p>
        Every run counts towards your ChatGPT plan, also when there's nothing to report. A job every ten
        minutes is 144 runs a day. For something that has to react quickly,{" "}
        <a href={postPath(postBySlug("run-claude-code-from-a-webhook"))}>start the job from a webhook</a>{" "}
        instead. For one long task while you sleep, use{" "}
        <a href={postPath(postBySlug("run-claude-code-overnight"))}>a list that works through the night</a>.
      </p>
      <p>
        If you use Claude Code too, it has schedulers of its own. We compared them in{" "}
        <a href={postPath(postBySlug("run-claude-code-on-a-schedule"))}>how to run Claude Code on a schedule</a>.
      </p>
    </article>
  );
}
