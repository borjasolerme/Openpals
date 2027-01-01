import { CodeBlock } from "../../../components/blog/CodeBlock";
import { PostDate } from "../../../components/blog/PostDate";
import { DOWNLOAD_URL, GITHUB_URL } from "../../../components/data";
import { BLOG, inlineJson, pageMetadata, postBySlug, postJsonLd, postPath } from "../../../components/site";
import keepClaude from "./keep-claude.sh?raw";
import keepPlist from "./local.keep-claude.plist?raw";

const post = postBySlug("run-claude-code-24-7");
const pictures = postPath(post);

export const metadata = pageMetadata({ title: post.title, description: post.description, path: postPath(post), article: post });

export default function RunClaudeCodeAroundTheClock() {
  return (
    <article className="post">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: inlineJson(postJsonLd(post)) }} />
      <nav className="post-crumbs" aria-label="Breadcrumb">
        <a href={BLOG.path}>Blog</a>
        <PostDate value={post.published} />
      </nav>
      <h1>{post.heading}</h1>

      <p>
        To run Claude Code 24/7 on a Mac mini or a VPS, start it inside <code>tmux</code> and let the
        computer check every minute that it's still there. If it's gone,{" "}
        <code>claude --continue</code> opens the last conversation again and a short message tells it to
        carry on.
      </p>
      <p>
        The script below does that. We killed Claude Code in the middle of a task list and it finished
        the list. We also restarted a small Linux container twice, and the conversation was back within a
        minute. Two things still stopped it: a question nobody answered, and a login that had expired.
      </p>
      <p>
        We tested on 31 December 2026 with Claude Code 2.1.355 on Debian and 2.1.328 on a Mac. If you'd
        rather not look after a terminal, <a href="#openpals">a bot in Openpals</a> can work through the
        same list.
      </p>

      <nav className="post-toc" aria-labelledby="on-this-page">
        <p id="on-this-page">On this page</p>
        <ul>
          <li>
            <a href="#stops">What stops Claude Code, and what brings it back</a>
          </li>
          <li>
            <a href="#first">Start it once by hand</a>
          </li>
          <li>
            <a href="#script">The script that keeps it running</a>
          </li>
          <li>
            <a href="#linux">Check every minute on a VPS</a>
          </li>
          <li>
            <a href="#mac">Check every minute on a Mac mini</a>
          </li>
          <li>
            <a href="#test">Break it on purpose</a>
          </li>
          <li>
            <a href="#stuck">When it's running and nothing happens</a>
          </li>
          <li>
            <a href="#openpals">The same list with an Openpals bot</a>
          </li>
        </ul>
      </nav>

      <h2 id="stops">What stops Claude Code, and what brings it back</h2>
      <div className="post-table">
        <table>
          <thead>
            <tr>
              <th scope="col">What happens</th>
              <th scope="col">Claude Code on its own</th>
              <th scope="col">With tmux and the script</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">The SSH connection drops</th>
              <td>Ends</td>
              <td>Keeps working</td>
            </tr>
            <tr>
              <th scope="row">Claude Code crashes</th>
              <td>Ends</td>
              <td>Back within a minute, same conversation</td>
            </tr>
            <tr>
              <th scope="row">The computer restarts</th>
              <td>Ends</td>
              <td>Back within a minute of cron starting. A Mac has to log in first</td>
            </tr>
            <tr>
              <th scope="row">Claude asks for permission</th>
              <td>Waits for you</td>
              <td>Waits for you. Auto mode asks less</td>
            </tr>
            <tr>
              <th scope="row">The login expires</th>
              <td>Stops answering</td>
              <td>Stops answering until you sign in</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        If your plan's limit runs out, that's a different wait. We have a separate guide to{" "}
        <a href={postPath(postBySlug("resume-claude-code-after-limit-reset"))}>resuming after a limit reset</a>.
      </p>
      <p>
        You may not need any of this. For a job that runs every morning, or a list that ends before
        breakfast, <a href={postPath(postBySlug("run-claude-code-on-a-schedule"))}>a schedule</a> or{" "}
        <a href={postPath(postBySlug("run-claude-code-overnight"))}>an overnight script</a> is simpler,
        because every run starts fresh. Keep one session open when you want to come back to the same
        conversation all week.
      </p>

      <h2 id="first">Start it once by hand</h2>
      <p>
        Sign in to Claude Code on the machine and install <code>tmux</code>:{" "}
        <code>sudo apt install tmux</code> on Debian and Ubuntu, <code>brew install tmux</code> on a Mac.
        Use a normal account rather than root. Then open your project:
      </p>
      <CodeBlock label="First start" code={`cd ~/code/shop
tmux new -s claude "claude --permission-mode auto"`} copy />
      <p>
        Claude Code asks whether you trust the folder. The selected answer is "No, exit", so move down
        to "Yes" before you press Enter. The script can't answer this for you, which is why the first
        start is by hand.
      </p>
      <p>
        Give Claude its work. We put ours in a <code>TASKS.md</code> with a box to tick for each task,
        and asked for a commit after every one. Claude can then see where it was after a crash, even if
        the last minute is missing from the conversation.
      </p>
      <p>
        Press <code>Ctrl+B</code>, then <code>D</code> to leave it running. You can close the terminal
        now. To look in later, connect again and run <code>tmux attach -t claude</code>.
      </p>
      <p>
        In <a href="https://code.claude.com/docs/en/permission-modes">auto mode</a>, a second model
        checks each action and most of them go ahead without a question. We tried{" "}
        <code>acceptEdits</code> first. Claude got to its first commit, asked for permission and sat
        there. The script saw a running session and had nothing to restart.
      </p>

      <h2 id="script">The script that keeps it running</h2>
      <p>
        Save this as <code>~/bin/keep-claude.sh</code> and change the project folder in the third line:
      </p>
      <CodeBlock label="keep-claude.sh" code={keepClaude} copy />
      <p>Make it executable:</p>
      <CodeBlock label="Make the script executable" code={`chmod +x ~/bin/keep-claude.sh`} copy />
      <p>
        If the session exists, the script ends without doing anything. If not, it starts a new one with{" "}
        <a href="https://code.claude.com/docs/en/cli-reference"><code>--continue</code></a>, which picks
        the latest conversation in that folder. The message matters too. Without one, Claude opens the
        old conversation and waits.
      </p>
      <p>
        Give this session a folder of its own. If you also open Claude Code there for something else,
        that becomes the latest conversation, and the script continues the wrong one. A{" "}
        <a href="https://git-scm.com/docs/git-worktree">git worktree</a> is enough.
      </p>
      <p>
        Every restart sends a message and uses some of your plan, so the script gives up after five
        starts in an hour. To stop Claude yourself, pause the script first, or it will be back a minute
        later:
      </p>
      <CodeBlock label="Pause, and switch on again" code={`touch ~/.keep-claude/pause
tmux kill-session -t claude

rm ~/.keep-claude/pause`} copy />

      <h2 id="linux">Check every minute on a VPS</h2>
      <p>
        On Linux, cron can do it. Run <code>crontab -e</code> as the user who signed in to Claude Code
        and add:
      </p>
      <CodeBlock label="Crontab entry" code={`* * * * * $HOME/bin/keep-claude.sh`} copy />
      <p>
        Cron starts with the machine, so the same line covers a reboot. It doesn't read your shell
        settings, though. Run <code>command -v claude</code>, and if the folder it prints isn't in the{" "}
        <code>PATH</code> line of the script, add it there. With nvm it won't be.
      </p>
      <p>
        For the VPS itself,{" "}
        <a href="https://code.claude.com/docs/en/setup">Claude Code asks for 4 GB of memory</a> and
        Ubuntu 20.04, Debian 10 or newer. The model runs at Anthropic, so a bigger server only helps with
        your own tests and builds.
      </p>

      <h2 id="mac">Check every minute on a Mac mini</h2>
      <p>
        On a Mac, launchd does the job of cron. Save this as{" "}
        <code>~/Library/LaunchAgents/local.keep-claude.plist</code>, with your own user name in the path:
      </p>
      <CodeBlock label="local.keep-claude.plist" code={keepPlist} copy />
      <p>Then load it:</p>
      <CodeBlock label="Load the launch agent" code={`launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/local.keep-claude.plist`} copy />
      <p>
        The Mac also has to stay awake and come back after a power cut. These two settings do that, and{" "}
        <code>man pmset</code> explains both:
      </p>
      <CodeBlock label="Stay awake, start after a power cut" code={`sudo pmset -a sleep 0
sudo pmset -a autorestart 1`} copy />
      <p>
        A launch agent runs after you log in. If the Mac restarts at 3 AM and stops at the password
        screen, Claude Code stays off until someone types it. Automatic login avoids that, but{" "}
        <a href="https://support.apple.com/en-us/102316">it isn't available while FileVault is on</a>.
        For a Mac with private files on it, we'd keep FileVault and accept the wait.
      </p>
      <p>
        To remove the job, run{" "}
        <code>launchctl bootout gui/<span style={{ whiteSpace: "nowrap" }}>$(id -u)</span>/local.keep-claude</code> and
        delete the file. That leaves the open session alone.
      </p>

      <h2 id="test">Break it on purpose</h2>
      <p>
        Do this before you trust it with real work. Give Claude a code word and a few small tasks, wait
        until it's busy, then kill it:
      </p>
      <CodeBlock label="Kill Claude Code" code={`kill -9 $(tmux list-panes -t claude -F '#{pane_pid}')`} copy />
      <p>
        Within a minute, <code>tmux attach -t claude</code> should show the old conversation with the
        restart message under it. On our Debian server we killed Claude Code three times during a list of
        six tasks and ran the script after each one. All six were finished and committed, with 19 tests
        passing. Then we asked for the code word, which we'd mentioned once, before the first kill.
        Claude still had it.
      </p>
      <p>
        Whatever Claude hadn't saved yet is lost. Our first two kills came before the first commit, so
        it wrote that task again.
      </p>
      <p>
        For the restart we used a small Linux container, once with a clean restart and once by cutting it
        off. Both times cron opened the conversation again at the next full minute. On the Mac, launchd
        brought it back 43 seconds after a kill. In the container and on the Mac a stand-in server
        answered instead of Claude, so those runs only show that the conversation returns. We didn't
        restart a physical Mac mini.
      </p>

      <h2 id="stuck">When it's running and nothing happens</h2>
      <p>
        The script only knows whether Claude Code is open. You can see the last lines from another
        computer without attaching:
      </p>
      <CodeBlock label="Look at the session from another computer" code={`ssh my-server "tmux capture-pane -p -t claude | grep . | tail -15"`} copy />
      <ul>
        <li>
          <strong>"Do you want to proceed?"</strong> Claude is waiting for permission. Attach and answer.
          Auto mode can end up here as well: after several blocked actions{" "}
          <a href="https://code.claude.com/docs/en/permission-modes">it goes back to asking</a>.
        </li>
        <li>
          <strong>"Login reached its time limit · Please run /login".</strong> This was real. The login
          on our server had run out, and Claude Code stayed open and answered every message with that
          line. Run <code>claude auth status --text</code> now and then to see when yours ends. Working
          every day{" "}
          <a href="https://code.claude.com/docs/en/authentication">doesn't extend it</a>.
        </li>
        <li>
          <strong>There is no session.</strong> Look in <code>~/.keep-claude</code>. Five files from the
          last hour mean Claude Code keeps closing. Run <code>claude --continue</code> by hand in the
          project folder to see the error.
        </li>
        <li>
          <strong>It started without your conversation.</strong> If you use{" "}
          <code>CLAUDE_CONFIG_DIR</code>, set it in the script. If tmux was already open, close it with{" "}
          <code>tmux kill-server</code> first, because new sessions copy the settings it started with.
          Ours looked in the wrong folder until we did.
        </li>
      </ul>
      <p>
        To answer from your phone, turn on{" "}
        <a href="https://code.claude.com/docs/en/remote-control">Remote Control</a> in the session. It
        still needs Claude Code to be running on the machine, so it goes together with the script. We
        didn't test the two together. If a message is enough, this script sends{" "}
        <a href={postPath(postBySlug("claude-code-notifications"))}>a notification when Claude is done or needs you</a>.
      </p>

      <h2 id="openpals">The same list with an Openpals bot</h2>
      <p>
        <a href="/">Openpals</a> is our free, open source app for running bots on the Claude or ChatGPT
        plan you already have. It keeps the conversation and the schedule itself, so there is no terminal
        to bring back. We gave a bot a project with three small tasks and sent it this:
      </p>
      <CodeBlock label="Message to the Openpals bot" code={`Every 5 minutes, do the next open task in ~/shop/TASKS.md. One task per run: write it with a test, run npm test, tick the box and commit. If git status shows half-finished work, finish that first. Reply with one line per task. When no task is open, say nothing.`} copy wrap />
      <p>
        It did the first task and set up nothing for the rest. A second message fixed that: "Set this up
        as an automation that runs every 5 minutes, so it carries on without me."
      </p>
      <p>
        Five minutes later the bot started on task 2. We killed Openpals while it was writing the code.
        The system started Openpals again, the bot repeated the run it had lost, and task 2 was committed
        35 seconds after the kill. Task 3 followed on the next run:
      </p>

      <figure className="shot shot-wide" tabIndex={0} role="region" aria-label="An Openpals bot working through the list" style={{ maxWidth: 566, marginInline: "auto" }}>
        <img
          src={`${pictures}/automation.webp`}
          width={1132}
          height={730}
          loading="lazy"
          decoding="async"
          alt="The bot says the automation runs every 5 minutes until you pause it, then reports task 2 at 2:13 PM and task 3 at 2:18 PM, both tested and committed"
        />
      </figure>

      <p>
        A task you start from the chat is handled with more care. If the bot was already at a commit when
        Openpals went down, it doesn't repeat the work. The chat says "Interrupted by an Openpals
        restart", and you tell it to carry on. We got that message three times. When we stopped it earlier in a
        task, it resumed without us.
      </p>
      <p>
        Every five minutes was for our test. Each run uses your plan, also when the list is empty, so
        every 30 minutes is a better start. Pause the automation when the list is done.
      </p>
      <p>
        <a href={DOWNLOAD_URL}>Download Openpals</a> for a Mac that stays on. For a VPS, the{" "}
        <a href={`${GITHUB_URL}/blob/main/docs/deploy-vps.md`}>server guide</a> installs it as a service
        that starts with the machine. The bots still need a valid Claude or ChatGPT login there.
      </p>
    </article>
  );
}
