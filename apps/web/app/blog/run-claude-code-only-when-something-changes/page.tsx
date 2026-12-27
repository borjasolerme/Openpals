import { CodeBlock } from "../../../components/blog/CodeBlock";
import { PostDate } from "../../../components/blog/PostDate";
import { DOWNLOAD_URL, GITHUB_URL } from "../../../components/data";
import { BLOG, inlineJson, pageMetadata, postBySlug, postJsonLd, postPath } from "../../../components/site";
import watchRelease from "./watch-release.sh?raw";

const post = postBySlug("run-claude-code-only-when-something-changes");
const pictures = postPath(post);

export const metadata = pageMetadata({ title: post.title, description: post.description, path: postPath(post), article: post });

export default function RunClaudeCodeOnlyWhenSomethingChanges() {
  return (
    <article className="post">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: inlineJson(postJsonLd(post)) }} />
      <nav className="post-crumbs" aria-label="Breadcrumb">
        <a href={BLOG.path}>Blog</a>
        <PostDate value={post.published} />
      </nav>
      <h1>{post.heading}</h1>

      <p>
        You asked Claude Code to check something every half hour. Most of the day the answer is "no change", and each of those
        answers is a full session that counts against your plan.
      </p>
      <p>
        You can run Claude Code only when something changes by putting a small check in front of it. The check is ordinary code.
        It compares what it sees now with what it saw last time, and it starts Claude when the two differ.
      </p>
      <p>
        We built one that watches a GitHub repository for new releases, first as a script for cron, then as an automation in{" "}
        <a href="/">Openpals</a>, our free and open source app for running bots on the AI plan you already have. Both were run
        on 24 December 2026, and the output below is from those runs.
      </p>

      <nav className="post-toc" aria-labelledby="on-this-page">
        <p id="on-this-page">On this page</p>
        <ul>
          <li>
            <a href="#cost">What a quiet check costs</a>
          </li>
          <li>
            <a href="#script">The script</a>
          </li>
          <li>
            <a href="#test">Test it before you schedule it</a>
          </li>
          <li>
            <a href="#openpals">The same job from one message in Openpals</a>
          </li>
          <li>
            <a href="#problems">What can go wrong</a>
          </li>
          <li>
            <a href="#other-checks">Watch something else</a>
          </li>
        </ul>
      </nav>

      <h2 id="cost">What a quiet check costs</h2>
      <p>
        We asked Claude Code to do the whole job itself: fetch the latest release tag, compare it with a saved one, and reply
        "no change" if they matched. Then we did the same check in a shell script.
      </p>
      <div className="post-table">
        <table>
          <thead>
            <tr>
              <th scope="col">Run</th>
              <th scope="col">Time</th>
              <th scope="col">Claude Code's own cost estimate</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Claude checks, finds nothing</th>
              <td>3 to 8 seconds</td>
              <td>$0.02 to $0.31</td>
            </tr>
            <tr>
              <th scope="row">Script checks, finds nothing</th>
              <td>under half a second</td>
              <td>$0, Claude never starts</td>
            </tr>
            <tr>
              <th scope="row">Script finds 7 releases, Claude reads the notes</th>
              <td>33 seconds</td>
              <td>about $0.17</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        The first row is five runs on two Opus models. The cheapest came straight after an identical run, with connected apps
        switched off. The dearest loaded all our connected tools first. On a subscription these figures are usage and not a
        bill, but every half hour makes 48 of them a day.
      </p>
      <p>
        People have asked for this in Claude Code itself. A{" "}
        <a href="https://github.com/anthropics/claude-code/issues/96635">request to skip a scheduled run when a cheap check
        finds nothing</a> was closed as not planned on 8 December 2026. The docs for{" "}
        <a href="https://code.claude.com/docs/en/desktop-scheduled-tasks">desktop tasks</a> and{" "}
        <a href="https://code.claude.com/docs/en/routines">cloud routines</a> describe no such option as of 24 December. A{" "}
        <a href="https://code.claude.com/docs/en/scheduled-tasks"><code>/loop</code></a> in an open session can run a background
        script and react to its output, but it ends with the session.
      </p>

      <h2 id="script">The script</h2>
      <p>
        Save this as <code>~/claude-watch.sh</code> and run <code>chmod +x ~/claude-watch.sh</code>. You need <code>jq</code>,{" "}
        <code>curl</code> and Claude Code, signed in.
      </p>
      <CodeBlock label="Release watcher script" code={watchRelease} copy />
      <p>
        Change <code>REPO</code> to the project you depend on, and change the second line of the prompt to say what you use it
        for. Run <code>command -v claude</code> too. If the folder it prints isn't in the <code>PATH</code> line, add it.
      </p>
      <p>
        Claude gets the release notes as text and has no tools. <code>--tools ""</code> turns off the built-in ones, but{" "}
        <a href="https://code.claude.com/docs/en/cli-reference">it doesn't affect MCP tools</a>. With that flag alone, our
        session still started with 102 tools from connected apps, Gmail and Google Drive among them. Adding{" "}
        <code>--strict-mcp-config</code> brought it to zero. Release notes are written by strangers, so keep both flags. Update
        Claude Code as well: 2.1.353 fixed made-up tool results in sessions with every tool turned off.
      </p>

      <h2 id="test">Test it before you schedule it</h2>
      <p>Run it twice. The first run saves the current version and the second finds nothing.</p>
      <CodeBlock label="First run and quiet check" code={`$ ~/claude-watch.sh
2026-12-24 13:22:14 first run, saved v2.1.358
$ ~/claude-watch.sh
2026-12-24 13:22:14 no change, still v2.1.358`} />
      <p>
        To see it wake, pretend you last looked a week ago. Pick an older version from the repository's releases page, write it
        to the state file and run the script again.
      </p>
      <CodeBlock label="Checking for new releases" code={`$ echo v2.1.351 > ~/claude-watch/last-tag
$ ~/claude-watch.sh
2026-12-24 13:22:15 v2.1.351 -> v2.1.358, starting Claude`} />
      <p>
        Claude's answer is in <code>~/claude-watch/v2.1.358.md</code>. Ours went through seven releases and picked out, among
        others, a new default model and a new field in the JSON output. Two lines from it:
      </p>
      <blockquote>
        <p>Default effort changed to medium on 5.6 models; previous effort settings don't carry over</p>
        <p>Added <code>earlier_results</code> to <code>claude -p --output-format json</code> (new field in output)</p>
      </blockquote>
      <p>Now open your crontab with <code>crontab -e</code> and add one line.</p>
      <CodeBlock label="Crontab entry" code={`*/30 * * * * $HOME/claude-watch.sh >> $HOME/claude-watch.log 2>&1`} copy />
      <p>
        We ran the script under cron on a Linux server, and on a Mac from a terminal with cron's near-empty environment. On the
        Mac, Claude Code said "Not logged in" until we set <code>USER</code>, which is why the script sets it. Apple{" "}
        <a href="https://developer.apple.com/library/archive/documentation/MacOSX/Conceptual/BPSystemStartup/Chapters/ScheduledJobs.html">recommends
        launchd over cron</a> for timed jobs on a Mac, and we haven't tested that route.
      </p>

      <h2 id="openpals">The same job from one message in Openpals</h2>
      <p>
        The script leaves its answer in a file you have to open. In Openpals the answer arrives as a chat message, and you don't
        write the check. This is what we sent to a new bot:
      </p>
      <blockquote>
        <p>
          Every 30 minutes, check whether anthropics/claude-code has published a new release on GitHub. Do the check with a
          script, without AI. On the first check, just remember the current version. When there is a new release, wake up, read
          the notes of every release since the last one, and tell me only what could affect claude -p runs started from a script.
          If nothing does, say so in one sentence.
        </p>
      </blockquote>
      <p>
        The bot wrote the script and saved the automation. Openpals then ran the script once as a test, which never wakes the
        bot. A new bot has full access, so this happens straight away. If you've set yours to ask first, it shows you the code
        and waits.
      </p>
      <p>
        Open <strong>Automations</strong> and click the job. You can read the script, see what the last check returned, and
        press <strong>Run now</strong> to check at once. We pressed it twice.
      </p>

      <figure className="shot shot-narrow">
        <img
          src={`${pictures}/quiet-checks.webp`}
          width={377}
          height={492}
          loading="lazy"
          decoding="async"
          alt="The script panel of an Openpals automation. It says the script runs on each check with no AI, shows the saved version v2.1.358 from the test run, and lists two recent runs marked Nothing new."
        />
        <figcaption>Two checks by hand. The bot didn't start for either.</figcaption>
      </figure>

      <p>To see a wake without waiting for a release, ask for a throwaway copy.</p>
      <blockquote>
        <p>
          Make a second automation called "Release test" with the same check, but start it as if the last version it saw was
          v2.1.351. I will press Run now once, then we delete it.
        </p>
      </blockquote>
      <p>
        Ours found the seven releases and posted a report 74 seconds later. Pressing <strong>Run now</strong> again found
        nothing new.
      </p>

      <figure className="shot">
        <img
          src={`${pictures}/release-report.webp`}
          width={700}
          height={425}
          loading="lazy"
          decoding="async"
          alt="A message in the bot's chat headed Release test. It says seven new releases were checked, v2.1.352 to v2.1.358, and starts a table with each version, its impact on claude -p scripts and what to do."
        />
        <figcaption>The top of the report. We compared its table with the release notes and the changes are there.</figcaption>
      </figure>

      <p>Our bot ran on Codex that day. The check has no AI in it, so it works the same for a bot on Claude Code.</p>

      <h2 id="problems">What can go wrong</h2>
      <p>
        <strong>The check fails.</strong> If GitHub doesn't answer, <code>curl</code> returns an error and the script stops
        there, so a failed check never looks like "no change". Read the log now and then. Openpals counts the failure on the
        automation and tries again at the next check.
      </p>
      <p>
        <strong>Claude fails after the check worked.</strong> The script saves the new version only when Claude has finished. We
        hit this for real: the Linux run found a release while that account was at its weekly limit. Claude stopped with an
        error, the old version stayed in the file, and the next check would have tried again. Save the version first and you
        lose that release. Another guide covers{" "}
        <a href={postPath(postBySlug("resume-claude-code-after-limit-reset"))}>what to do when Claude Code hits a limit</a>.
      </p>
      <p>
        <strong>You check too often.</strong> GitHub allows{" "}
        <a href="https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api">60 requests an hour</a>{" "}
        without signing in, counted per IP address. One check every 30 minutes uses two.
      </p>
      <p>
        <strong>The computer sleeps.</strong> Nothing runs. The next check compares against the last version you handled, so it
        still finds what came out meanwhile, up to the ten newest releases.
      </p>
      <p>
        <strong>It goes quiet for weeks.</strong> Silence can mean no news or a broken check. An Openpals script that has been
        quiet for seven days wakes its bot once anyway. It can also wake the bot at most 24 times a day, which limits the damage
        from a check that fires every time. The{" "}
        <a href={`${GITHUB_URL}/blob/main/apps/docs/content/docs/features/automation.mdx`}>automation docs</a> list the other
        limits.
      </p>

      <h2 id="other-checks">Watch something else</h2>
      <p>
        The check has to boil down to one value you can compare. A release tag works. So does the result of the last build, a
        price, the number of files in a folder, or a checksum of a page's text. Avoid whole web pages, because a rotating banner
        or a timestamp looks like a change every time. A git branch works too:{" "}
        <a href={`${postPath(postBySlug("make-codex-and-claude-code-work-together"))}#openpals`}>two bots can review it</a>{" "}
        only on days when it changed.
      </p>
      <p>
        If deciding needs judgement, such as whether a customer email is urgent, let the script check for new mail and let the
        AI read it.
      </p>
      <p>
        Some services can tell you the moment something happens. For those,{" "}
        <a href={postPath(postBySlug("run-claude-code-from-a-webhook"))}>run Claude Code from a webhook</a>.
      </p>
      <p>
        A job that has something to say on every run, like a Monday summary, doesn't need a check.{" "}
        <a href={postPath(postBySlug("run-claude-code-on-a-schedule"))}>Put it on a plain schedule</a>.
      </p>
      <p>
        To try the Openpals version, <a href={DOWNLOAD_URL}>download the app</a>, connect the AI you already use and send the
        first message above with your own repository in it.
      </p>
    </article>
  );
}
