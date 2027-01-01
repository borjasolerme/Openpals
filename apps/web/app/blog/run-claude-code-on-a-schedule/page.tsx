import { DayOfChecks, WhereItRuns } from "../../../components/blog/Diagrams";
import { PostDate } from "../../../components/blog/PostDate";
import { DOWNLOAD_URL, GITHUB_URL } from "../../../components/data";
import { BLOG, inlineJson, pageMetadata, postBySlug, postJsonLd, postPath } from "../../../components/site";

const post = postBySlug("run-claude-code-on-a-schedule");
const pictures = postPath(post);

export const metadata = pageMetadata({ title: post.title, description: post.description, path: postPath(post), article: post });

export default function RunClaudeCodeOnASchedule() {
  return (
    <article className="post">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: inlineJson(postJsonLd(post)) }} />
      <nav className="post-crumbs" aria-label="Breadcrumb">
        <a href={BLOG.path}>Blog</a>
        <PostDate value={post.published} />
      </nav>
      <h1>{post.heading}</h1>

      <p>
        Claude Code can already run on a schedule, and for one daily job you may not need anything else. Open the Claude desktop app, go to
        the Code tab, click Scheduled and create a task. It runs on your machine while the app is open and the computer is awake.
      </p>
      <p>
        You'll want something more when the job has to run with your laptop shut, when you'd like the answer on your phone, or when most
        runs find nothing and you'd rather not pay for them in usage. This guide covers the built-in options first, then how we do it in{" "}
        <a href="/">Openpals</a>, our free and open source app for running bots on the Claude Code plan you already have.
      </p>

      <nav className="post-toc" aria-labelledby="on-this-page">
        <p id="on-this-page">On this page</p>
        <ul>
          <li>
            <a href="#three-schedules">The three schedules Claude Code comes with</a>
          </li>
          <li>
            <a href="#desktop-task">Set up the job as a desktop task</a>
          </li>
          <li>
            <a href="#late-runs">Why a 9:00 job runs at 11:00</a>
          </li>
          <li>
            <a href="#clock-changes">Keep the same hour when the clocks change</a>
          </li>
          <li>
            <a href="#prompt">Write the prompt for a run nobody watches</a>
          </li>
          <li>
            <a href="#openpals">Set up a scheduled bot in Openpals</a>
          </li>
          <li>
            <a href="#results">Where the results go</a>
          </li>
          <li>
            <a href="#scripts">Checks that usually find nothing</a>
          </li>
          <li>
            <a href="#laptop-closed">Keep it running with the laptop closed</a>
          </li>
          <li>
            <a href="#missed-runs">If a scheduled run doesn't happen</a>
          </li>
          <li>
            <a href="#which-one">Which one should you use?</a>
          </li>
        </ul>
      </nav>

      <WhereItRuns />

      <h2 id="three-schedules">The three schedules Claude Code comes with</h2>
      <p>
        Anthropic's <a href="https://code.claude.com/docs/en/desktop-scheduled-tasks">comparison table</a> lists them. We checked it on 23
        December 2026.
      </p>
      <div className="post-table">
        <table>
          <thead>
            <tr>
              <td />
              <th scope="col">Cloud task</th>
              <th scope="col">Desktop task</th>
              <th scope="col">
                <code>/loop</code>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Runs with your computer off</th>
              <td>Yes</td>
              <td>No</td>
              <td>No</td>
            </tr>
            <tr>
              <th scope="row">Reads files on your computer</th>
              <td>No, it uses a fresh clone</td>
              <td>Yes</td>
              <td>Yes</td>
            </tr>
            <tr>
              <th scope="row">Needs an open session</th>
              <td>No</td>
              <td>No</td>
              <td>Yes</td>
            </tr>
            <tr>
              <th scope="row">Shortest interval</th>
              <td>1 hour</td>
              <td>1 minute if you ask Claude, 1 hour in the form</td>
              <td>1 minute</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        A nightly check of a GitHub repo suits a cloud task. A Friday summary of a folder on your Mac needs a desktop task.{" "}
        <code>/loop 5m check the deploy</code> is for the next half hour, while you're sitting there.
      </p>
      <p>
        You can also put <code>claude -p "your prompt"</code> in a cron job. The catch is permissions. Nobody is there to approve a command,
        so you have to list the allowed tools up front with <code>--allowedTools</code>. The{" "}
        <a href="https://code.claude.com/docs/en/headless">headless docs</a> show how.
      </p>

      <h2 id="desktop-task">Set up the job as a desktop task</h2>
      <p>We'll use one job for the whole guide. Every Friday, list the invoices that arrived in a folder during the week.</p>
      <ol>
        <li>In the Claude desktop app, open the Code tab and click Scheduled. Some versions call it Routines.</li>
        <li>Click New task, give it a name and paste the instructions.</li>
        <li>Under Advanced settings, choose Only on this computer and pick the invoices folder.</li>
        <li>
          In the Trigger card, choose Weekly, then Friday and the hour. Hourly, Daily and Weekdays are there too. For a cron expression,
          create the task and choose Custom in its Edit form.
        </li>
        <li>Click Create, then open the task and click Run now.</li>
      </ol>
      <p>
        Don't skip the last step. The first run is when Claude asks for permission to read files or run a command. Choose "always allow" for
        the ones this job needs, and most later runs won't stop to wait for you.
      </p>
      <p>
        The task can start a few minutes after the hour you chose. In the app's settings, "Keep computer awake" stops the machine from going
        to sleep by itself. Closing the lid still puts it to sleep.
      </p>

      <h2 id="late-runs">Why a 9:00 job runs at 11:00</h2>
      <p>
        A sleeping Mac runs nothing. When it wakes, Claude's desktop app looks back over the last seven days and starts one catch-up run for
        the most recent time it missed. So a report you scheduled for 9:00 can turn up at 11:00, or late at night.
      </p>
      <p>
        If that would make the report wrong, say so in the prompt. Anthropic suggests a line like "If it's after 5pm, skip the review and
        post a summary of what was missed."
      </p>
      <p>
        Openpals has the same limit when it runs on your laptop, because its schedule lives inside the app. While your computer is plugged
        in, it holds off idle sleep for the hour before a job and during the run. Shut the lid and it still sleeps. A job missed by up to 12
        hours gets one late run, and anything older is marked as missed. For several tasks in one night, see{" "}
        <a href={postPath(postBySlug("run-claude-code-overnight"))}>how to run Claude Code overnight</a>.
      </p>

      <h2 id="clock-changes">Keep the same hour when the clocks change</h2>
      <p>
        Most of Europe moves its clocks forward on Sunday 28 March 2027. A job saved in Openpals for Fridays at 16:00, Madrid time, still
        runs at 16:00 the Friday after. The same job saved as 15:00 UTC starts running at 17:00. Name the city when you ask for the
        schedule, and check the time zone on the card.
      </p>
      <p>
        Daily jobs in the small hours have a second problem. In Madrid, 2:30 doesn't exist on 28 March, and it happens twice on 31 October.
        We calculated what four schedulers do with a 2:30 job on days like those.
      </p>
      <div className="post-table">
        <table>
          <thead>
            <tr>
              <td />
              <th scope="col">Clocks go forward</th>
              <th scope="col">Clocks go back</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Openpals</th>
              <td>Runs at 3:30</td>
              <td>Runs once</td>
            </tr>
            <tr>
              <th scope="row">cron-parser 5.12.0</th>
              <td>Runs at 3:30</td>
              <td>Runs once</td>
            </tr>
            <tr>
              <th scope="row">systemd timer (257)</th>
              <td>Skips that day</td>
              <td>Runs once</td>
            </tr>
            <tr>
              <th scope="row">APScheduler 3.11.4</th>
              <td>Runs at 3:30</td>
              <td>Runs twice</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        A daily job at 4:30 avoids all of this. An hourly one doesn't: when the clocks go back, Openpals leaves a single two-hour gap that
        night. These are calculated times from 26 December 2026, and we didn't test Claude Code's own cloud or desktop tasks.
      </p>

      <h2 id="prompt">Write the prompt for a run nobody watches</h2>
      <p>
        When you're in the chat, a vague request costs you one more message. On a schedule, you find out on Friday evening. "Summarise the
        new invoices" leaves open what counts as new and what to do with a file that won't open.
      </p>
      <p>This version answers both.</p>
      <blockquote>
        <p>
          Look in ~/Documents/Invoices for PDFs added since last Friday at 4 pm. List the file name, the supplier and the total. If a total
          isn't readable, write "check by hand". If a file won't open, give me its name and carry on with the rest. If there's nothing new,
          say "No new invoices" and stop. Don't move, rename or delete anything.
        </p>
      </blockquote>
      <p>
        "Since last Friday at 4 pm" is there because of late runs. If the job runs on Sunday and the prompt says "the last 7 days", invoices
        that arrived between Friday evening and Sunday of the week before are left out of both lists.
      </p>
      <p>
        Say what the job may not touch as well. Reading a folder is harmless, and a job that tidies it while you're out can lose a file you
        need.
      </p>

      <h2 id="openpals">Set up a scheduled bot in Openpals</h2>
      <p>
        You need a Mac with Apple silicon or a Linux PC (the Linux app is in beta), and Claude Code installed and signed in. Download the app
        from the <a href={DOWNLOAD_URL}>latest release</a>, open it and create a bot. Openpals starts the Claude Code you already have, so
        runs count against your own plan.
      </p>
      <p>Before you schedule anything, send the job once as a normal message. Say you keep invoices in a folder and want to know what arrived.</p>
      <blockquote>
        <p>
          Look in ~/Documents/Invoices. List the PDFs added in the last 7 days with the file name, the supplier and the total. Don't move or
          rename anything. If a total isn't readable, write "check by hand".
        </p>
      </blockquote>
      <p>
        Open two of the PDFs and compare. If the bot took the net amount for the total, correct it now. A mistake you fix today is one you
        won't get every Friday.
      </p>
      <p>Then tell it when.</p>
      <blockquote>
        <p>Do this every Friday at 4 pm, Madrid time. If there are no new invoices, don't message me.</p>
      </blockquote>
      <p>
        The bot creates the automation and shows a card with the schedule and the first run. Check the day, the hour and the time zone
        there. You can edit, pause or undo it from the same card.
      </p>

      <figure className="shot">
        <img
          src={`${pictures}/automation-card.webp`}
          width={800}
          height={520}
          loading="lazy"
          decoding="async"
          alt="An Openpals chat. Under the bot's table of four invoices, the person asks for the check every Friday at 4 pm, Madrid time. The bot's card reads: Weekly on Friday at 16:00 Spain time, first run Friday 4:00 PM, with Pause, Edit and Undo."
        />
      </figure>

      <h2 id="results">Where the results go</h2>
      <p>
        Each run works in its own conversation. You get one message in the bot's chat with the result, and you can reply to it. "Which of
        these is over €500?" works, because the bot knows what the run found.
      </p>
      <p>
        If a run finds nothing, you hear nothing, and the card says "Nothing new". When a run needs a permission it stops and asks in the
        chat. If you haven't answered by the time the next run is due, the new run takes its place.
      </p>
      <p>
        By default a run doesn't remember the previous one. Turn on "Remember the last run" if you want Friday's list to leave out what you
        saw the week before.
      </p>

      <figure className="shot">
        <img
          src={`${pictures}/result-message.webp`}
          width={710}
          height={495}
          loading="lazy"
          decoding="async"
          alt="A message in the bot's chat headed Weekly invoice check, 9:30 AM. It lists four invoices with file name, supplier and total, and marks one as check by hand."
        />
        <figcaption>A run we started by hand at 9:30 AM to test the job. Scheduled runs arrive the same way, at the hour you set.</figcaption>
      </figure>

      <h2 id="scripts">Checks that usually find nothing</h2>
      <p>
        Say you want to know when a build fails. Asking Claude every five minutes is 288 runs a day, and nearly all of them say the build is
        fine.
      </p>
      <p>In Openpals you can ask for a script instead.</p>
      <blockquote>
        <p>Check CI on this repo every 5 minutes. Wake up only when it fails, then tell me which test broke.</p>
      </blockquote>
      <p>
        The bot writes a short script and shows you the code before it's saved, unless you've given that bot full access. The script runs
        without any AI. When it finds a failure, it wakes the bot, and that's when your plan gets used. A script can wake its bot up to 24
        times a day, and after seven quiet days it wakes it once anyway, so you know the check still works. The{" "}
        <a href={`${GITHUB_URL}/blob/main/apps/docs/content/docs/features/automation.mdx`}>automation docs</a> list the other limits.
        We built and tested one step by step in{" "}
        <a href={postPath(postBySlug("run-claude-code-only-when-something-changes"))}>Run Claude Code only when something changes</a>.
        If the other service can call you,{" "}
        <a href={postPath(postBySlug("run-claude-code-from-a-webhook"))}>start Claude Code from a webhook</a> and skip the checking.
      </p>

      <DayOfChecks />

      <h2 id="laptop-closed">Keep it running with the laptop closed</h2>
      <p>
        Put Openpals on a machine that stays on. A Mac mini at home works, and so does a small Linux server. For the server,{" "}
        <a href={`${GITHUB_URL}/blob/main/docs/deploy-vps.md`}>our guide</a> suggests 2 CPUs and 4 GB of RAM. You sign in to Claude Code there
        once, then pair your phone's browser with a link.
      </p>
      <p>
        Two things to know before you move. Bots on the server are separate from the ones on your laptop, so you set the job up again there.
        And the server only sees its own files. The invoice job above would need that folder on the server, or a connected app such as Google
        Drive.
        A conversation you started in the terminal{" "}
        <a href={postPath(postBySlug("move-claude-code-session-to-another-computer"))}>can move to the server as well</a>, and{" "}
        <a href={postPath(postBySlug("run-claude-code-24-7"))}>tmux can keep it open there</a>.
      </p>
      <p>
        Keep the server's port 8799 off the public internet. Anything that reaches it directly has full control of your bots, including the
        commands they can run. The guide sets up HTTPS through your own domain or a private Tailscale network.
      </p>

      <h2 id="missed-runs">If a scheduled run doesn't happen</h2>
      <p>
        <strong>Desktop task.</strong> Open the task and look at History. Hover over a skipped run to see the reason, such as the computer
        being asleep or the previous run still going. If a run started and never finished, open its session. It's often waiting for you to
        approve something, and <a href={postPath(postBySlug("claude-code-notifications"))}>a notification</a> tells you when that
        happens.
      </p>
      <p>
        <strong>
          <code>/loop</code>.
        </strong>{" "}
        It lives in the session where you typed it. Close that session and the checks stop. A loop that paces itself has to be typed again
        when you come back, so use a desktop task for anything you need tomorrow.
      </p>
      <p>
        <strong>Openpals.</strong> If the computer was off for less than 12 hours, one late run starts when the app is back. After that you
        get a note saying the run was missed. If the bot is waiting for a permission, you'll find the question in its chat.
      </p>
      <p>
        <strong>Any of them.</strong> Check that Claude Code is still signed in and that you haven't reached your plan's limit. A run that
        hits the limit can't finish until it resets. Here is{" "}
        <a href={postPath(postBySlug("resume-claude-code-after-limit-reset"))}>how to resume Claude Code after a limit reset</a>.
      </p>

      <h2 id="which-one">Which one should you use?</h2>
      <p>
        Use a desktop task for one or two jobs on a computer that's awake at the right time. Use a cloud task if the work lives in a GitHub
        repo. Openpals makes sense once you have several jobs, want to answer them from your phone, or want one bot on Claude Code and another
        on Codex. We tested{" "}
        <a href={postPath(postBySlug("make-codex-and-claude-code-work-together"))}>Codex and Claude Code working together</a>{" "}
        on a code review. For Codex alone, see{" "}
        <a href={postPath(postBySlug("run-codex-on-a-schedule"))}>how to run Codex on a schedule</a>.
      </p>
      <p>
        Start with a job you already do by hand every week, since you'll know straight away if the answer is wrong.{" "}
        <a href={DOWNLOAD_URL}>Download Openpals</a> and send it that one first.
      </p>
    </article>
  );
}
