import { CodeBlock } from "../../../components/blog/CodeBlock";
import { PostDate } from "../../../components/blog/PostDate";
import { DOWNLOAD_URL, GITHUB_URL } from "../../../components/data";
import { BLOG, inlineJson, pageMetadata, postBySlug, postJsonLd, postPath } from "../../../components/site";
import pullClaudeSession from "./pull-claude-session.sh?raw";

const post = postBySlug("move-claude-code-session-to-another-computer");
const pictures = postPath(post);

export const metadata = pageMetadata({ title: post.title, description: post.description, path: postPath(post), article: post });

export default function MoveClaudeCodeSessionToAnotherComputer() {
  return (
    <article className="post">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: inlineJson(postJsonLd(post)) }} />
      <nav className="post-crumbs" aria-label="Breadcrumb">
        <a href={BLOG.path}>Blog</a>
        <PostDate value={post.published} />
      </nav>
      <h1>{post.heading}</h1>

      <p>
        To move a Claude Code session to another computer, copy its <code>.jsonl</code> file into the
        folder Claude Code uses for the same project there. Then run <code>claude --resume</code> with the
        session's ID. The two computers can have different usernames and project paths.
      </p>
      <p>
        Your code travels separately, through git. Below are the steps by hand and a script that does the
        copying over SSH. We tested both on 29 December 2026 between a Linux server and a Mac, with Claude
        Code 2.1.355 and 2.1.328.
      </p>

      <nav className="post-toc" aria-labelledby="on-this-page">
        <p id="on-this-page">On this page</p>
        <ul>
          <li>
            <a href="#options">Pick the right way to continue</a>
          </li>
          <li>
            <a href="#by-hand">Move the session by hand</a>
          </li>
          <li>
            <a href="#by-path">Why not resume the file from Downloads?</a>
          </li>
          <li>
            <a href="#script">Bring it over SSH with a script</a>
          </li>
          <li>
            <a href="#left-behind">What stays on the old computer</a>
          </li>
          <li>
            <a href="#private">The file can contain passwords</a>
          </li>
          <li>
            <a href="#openpals">Or keep the conversation in one place</a>
          </li>
          <li>
            <a href="#problems">What can go wrong</a>
          </li>
        </ul>
      </nav>

      <h2 id="options">Pick the right way to continue</h2>
      <div className="post-table">
        <table>
          <thead>
            <tr>
              <th scope="col">You want to</th>
              <th scope="col">Use</th>
              <th scope="col">What moves</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Work in the terminal of another computer</th>
              <td>The session file, as described here</td>
              <td>The conversation. Code goes through git</td>
            </tr>
            <tr>
              <th scope="row">Steer a session from a phone or browser</th>
              <td><code style={{ whiteSpace: "nowrap" }}>/remote-control</code></td>
              <td>Nothing. The first computer has to stay on</td>
            </tr>
            <tr>
              <th scope="row">Bring a web session to your terminal</th>
              <td><code style={{ whiteSpace: "nowrap" }}>claude --teleport</code></td>
              <td>A copy of the conversation, plus its branch</td>
            </tr>
            <tr>
              <th scope="row">Give someone the text to read</th>
              <td><code>/export</code></td>
              <td>Plain text</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        <a href="https://code.claude.com/docs/en/remote-control">Remote Control</a> is the least work if
        the first computer can stay on. We show how to{" "}
        <a href={postPath(postBySlug("run-claude-code-24-7"))}>keep Claude Code running there</a>.{" "}
        <a href="https://code.claude.com/docs/en/claude-code-on-the-web#move-tasks-between-terminal-and-cloud">Teleport</a>{" "}
        only goes from the cloud to a terminal. Copy the file when you're changing computers, or when the
        old one is about to be switched off.
      </p>

      <h2 id="by-hand">Move the session by hand</h2>
      <p>
        <strong>1. Push your unfinished code.</strong> Close Claude Code on the old computer, then put the
        work on a branch:
      </p>
      <CodeBlock label="Push the work branch" code={`cd ~/code/shop
git switch -c wip/discount
git add -A
git commit -m "WIP: discount"
git push -u origin wip/discount`} copy />
      <p>
        <strong>2. Find the session file.</strong> Claude Code names each project folder after the
        project's path and turns every character that isn't a letter or a number into a dash.{" "}
        <code>/home/dev/code/shop</code> becomes <code>-home-dev-code-shop</code>. Run this in the project
        to get its newest session:
      </p>
      <CodeBlock label="Find the newest session" code={`ls -t ~/.claude/projects/"$(pwd -P | sed 's/[^A-Za-z0-9]/-/g')"/*.jsonl | head -1`} copy />
      <p>
        The file name is the session ID. Ours was <code>887d334f-fee0-400f-b8e9-70b6d2f4e936.jsonl</code>.
      </p>
      <p>
        <strong>3. Copy that file to the new computer.</strong> Use <code>scp</code>, a USB stick or
        AirDrop. It can contain passwords, so <a href="#private">read this first</a> if you were going to
        email it.
      </p>
      <p>
        <strong>4. Put it in the new project's folder.</strong> On the new computer, clone the project if
        you haven't yet. Then get the branch and move the file, which we assume is in Downloads:
      </p>
      <CodeBlock label="Move and resume the session" code={`cd ~/work/shop
git fetch
git switch wip/discount
dir=~/.claude/projects/"$(pwd -P | sed 's/[^A-Za-z0-9]/-/g')"
mkdir -p "$dir"
mv ~/Downloads/887d334f-fee0-400f-b8e9-70b6d2f4e936.jsonl "$dir"/
claude --resume 887d334f-fee0-400f-b8e9-70b6d2f4e936`} copy />
      <p>
        In our test we had agreed on a discount rule in the chat and kept it out of the code. On the Mac we
        asked Claude to finish the function "with the rule we agreed". It wrote the right rule, in the
        Mac's copy of the file, although the earlier messages were full of Linux paths.
      </p>

      <h2 id="by-path">Why not resume the file from Downloads?</h2>
      <p>
        You can. Claude Code also{" "}
        <a href="https://code.claude.com/docs/en/sessions#resume-a-session">accepts the full path of a session file</a>:
      </p>
      <CodeBlock label="Resume from Downloads" code={`cd ~/work/shop
claude --resume ~/Downloads/887d334f-fee0-400f-b8e9-70b6d2f4e936.jsonl`} copy />
      <p>
        That's handy for one quick question. In our test the new messages were then saved in Downloads too,
        next to the copied file, and the normal commands couldn't find the session afterwards:
      </p>
      <ul>
        <li><code>claude --continue</code> said "No conversation found to continue".</li>
        <li>
          <code>claude --resume</code> with the ID said "No conversation found with session ID", even though
          Claude Code suggests that command when you exit.
        </li>
      </ul>
      <p>
        With the file in the project's folder, the ID, <code>--continue</code> and the list of sessions all
        worked.
      </p>

      <h2 id="script">Bring it over SSH with a script</h2>
      <p>
        If you can reach the old computer over SSH, this does steps 2 to 4 from the new one. On a Mac, SSH
        is off until you{" "}
        <a href="https://support.apple.com/guide/mac-help/allow-a-remote-computer-to-access-your-mac-mchlp1066/mac">turn on Remote Login</a>.
        Save the script as <code>~/bin/pull-claude-session.sh</code>:
      </p>
      <CodeBlock label="pull-claude-session.sh" code={pullClaudeSession} copy />
      <p>
        Close Claude Code on the old computer and run the script inside your copy of the project. The
        second value is the project's path on the old computer:
      </p>
      <CodeBlock label="Pull the session over SSH" code={`chmod +x ~/bin/pull-claude-session.sh
cd ~/work/shop
~/bin/pull-claude-session.sh dev@old-computer /home/dev/code/shop`} copy />
      <p>This is what we got the first time, before we had pushed the code:</p>
      <CodeBlock label="Script output" code={`Files changed on the old computer and not committed:
 M prices.py

Session is here. Continue with:  claude --resume c05a3c63-3fec-4025-ac0c-9be37b184942`} />
      <p>
        <code>M prices.py</code> means that change is still only on the old computer. Commit and push it
        there before you go on.
      </p>
      <p>
        The script takes the session you used last in that project. For an older one, add its ID as a third
        value. It also copies the folder with the subagents' conversations if there is one. It connects
        several times, so set up an SSH key unless you want to type your password each time.
      </p>
      <p>
        To go back later, run it the other way round. The older copy stays in the folder under a name with
        the date, and Claude picks up what you did on the second computer. Work on one computer at a time,
        because two copies that both have new messages can't be merged.
      </p>

      <h2 id="left-behind">What stays on the old computer</h2>
      <ul>
        <li>
          <strong>Files that git ignores</strong>, such as <code>.env</code>. Set them up again on the new
          computer.
        </li>
        <li>
          <strong>Your settings.</strong> <code>~/.claude/settings.json</code>, your personal{" "}
          <code>CLAUDE.md</code>, plugins and MCP servers belong to each computer.
        </li>
        <li>
          <strong>Claude's notes about the project.</strong> They are in the <code>memory</code> folder,
          usually{" "}
          <a href="https://code.claude.com/docs/en/memory#storage-location">next to the session files</a>.
          Copy that folder too if you use it.
        </li>
        <li>
          <strong>Undo for file changes.</strong> Claude Code keeps the snapshots for that{" "}
          <a href="https://code.claude.com/docs/en/claude-directory">in another folder</a>,{" "}
          <code>~/.claude/file-history</code>, and the script leaves them there.
        </li>
        <li>
          <strong>Options from the command line.</strong> If you started with <code>--add-dir</code> or{" "}
          <code>--mcp-config</code>,{" "}
          <a href="https://code.claude.com/docs/en/sessions#flags-to-pass-again-when-you-resume">type them again</a>.
        </li>
      </ul>

      <h2 id="private">The file can contain passwords</h2>
      <p>
        A session file is plain text. It holds your messages, Claude's answers and whatever Claude read
        along the way.
      </p>
      <p>
        We put a made-up payment key in <code>.env</code> and asked Claude which currency the file
        mentioned. Its answer gave only the currency. The key was in the session file all the same, along
        with our account's email address and the text of our personal <code>CLAUDE.md</code>.
      </p>
      <p>To check your own file for a key, search for part of it:</p>
      <CodeBlock label="Check for a key" code={`grep -c "part-of-your-key" 887d334f-fee0-400f-b8e9-70b6d2f4e936.jsonl`} copy />
      <p>
        Any number above 0 means it's in there. Send the file straight from one computer to the other, and
        don't commit it to the project or attach it to a public issue.
      </p>

      <h2 id="openpals">Or keep the conversation in one place</h2>
      <p>
        If you change computers every day, moving files gets old. <a href="/">Openpals</a> is our free,
        open source app for running bots on the Claude or ChatGPT plan you already have. It runs on one
        computer or server, and you open the same chat in a browser from the others.
      </p>
      <p>
        We repeated the discount test there. Openpals ran on the Linux server. We told a bot the rule from
        Chrome on the Mac, then opened the chat in a browser on the Linux computer and asked it to finish:
      </p>

      <figure className="shot shot-wide" tabIndex={0} role="region" aria-label="The same Openpals chat on two computers" style={{ maxWidth: 585, marginInline: "auto" }}>
        <img
          src={`${pictures}/same-chat.webp`}
          width={1280}
          height={928}
          loading="lazy"
          decoding="async"
          alt="The same Openpals chat used from two computers: the discount rule is agreed in the first message, and the bot finishes the function after a message sent from the other one"
        />
      </figure>

      <p>
        There was nothing to copy, and unfinished code wasn't left behind either, because the project is on
        the server too. The server has to stay on, and the bot only sees the files that are there. A
        session you already have in the terminal stays in the terminal, so use the steps above for that
        one.
      </p>
      <p>
        We connected through an SSH tunnel for the test. For daily use, the{" "}
        <a href={`${GITHUB_URL}/blob/main/docs/deploy-vps.md`}>server guide</a> sets up a private Tailscale
        address or your own domain. You can <a href={DOWNLOAD_URL}>download Openpals</a> or read{" "}
        <a href={GITHUB_URL}>the code on GitHub</a>.
      </p>

      <h2 id="problems">What can go wrong</h2>
      <ul>
        <li>
          <strong>"No conversation found with session ID."</strong> The file isn't in the folder for the path
          you're in. Run the <code>ls</code> command from step 2 in the project and see if it lists the file.
        </li>
        <li>
          <strong><code>--continue</code> doesn't find a session that was started by a script.</strong>{" "}
          Claude Code{" "}
          <a href="https://code.claude.com/docs/en/sessions#use-the-session-picker">leaves out sessions made with <code>claude -p</code></a>.
          Use the ID. This applies to the ones from our{" "}
          <a href={postPath(postBySlug("run-claude-code-overnight"))}>overnight script</a>.
        </li>
        <li>
          <strong>The script finds no session.</strong> Give it the real path of the project, without{" "}
          <code>~</code> or a shortcut folder. If the old computer sets <code>CLAUDE_CONFIG_DIR</code>,
          change <code>.claude</code> in the <code>from=</code> line to that folder.
        </li>
        <li>
          <strong>The path is very long.</strong> Over 200 characters, Claude Code shortens the folder name
          and the <code>sed</code> command no longer matches. Open Claude Code once in the project and look
          for the newest folder in <code>~/.claude/projects</code>.
        </li>
        <li>
          <strong>The two versions are far apart.</strong> Anthropic says{" "}
          <a href="https://code.claude.com/docs/en/sessions#where-transcripts-are-stored">the file format can change between versions</a>.
          Update both computers first. Ours were 2.1.355 and 2.1.328, and it worked in both directions.
        </li>
        <li>
          <strong>The session is more than 30 days old.</strong> Claude Code{" "}
          <a href="https://code.claude.com/docs/en/claude-directory">deletes old sessions</a> after 30 days
          unless you change <code>cleanupPeriodDays</code>. Move the ones you need before then.
        </li>
      </ul>
      <p>
        We haven't tested Windows, or moving a session between two unrelated Claude accounts. Our two
        computers were signed in with different email addresses in the same organization.
      </p>
      <p>
        If you only wanted to change computers because a job takes hours, you can also{" "}
        <a href={postPath(postBySlug("run-claude-code-on-a-schedule"))}>run it on a schedule</a> on the
        machine that stays on, or let it{" "}
        <a href={postPath(postBySlug("resume-claude-code-after-limit-reset"))}>wait for your limit to reset</a>.
      </p>
    </article>
  );
}
