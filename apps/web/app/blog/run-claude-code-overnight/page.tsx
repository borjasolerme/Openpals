import { CodeBlock } from "../../../components/blog/CodeBlock";
import { PostDate } from "../../../components/blog/PostDate";
import { DOWNLOAD_URL, GITHUB_URL } from "../../../components/data";
import { BLOG, inlineJson, pageMetadata, postBySlug, postJsonLd, postPath } from "../../../components/site";
import night from "./night.sh?raw";

const post = postBySlug("run-claude-code-overnight");
const pictures = postPath(post);

export const metadata = pageMetadata({ title: post.title, description: post.description, path: postPath(post), article: post });

export default function RunClaudeCodeOvernight() {
  return (
    <article className="post">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: inlineJson(postJsonLd(post)) }} />
      <nav className="post-crumbs" aria-label="Breadcrumb">
        <a href={BLOG.path}>Blog</a>
        <PostDate value={post.published} />
      </nav>
      <h1>{post.heading}</h1>

      <p>
        To run Claude Code overnight, put each task in its own file and let a script start{" "}
        <code style={{ whiteSpace: "nowrap" }}>claude -p</code> for one after another. Each task needs a time limit, its own branch and a
        short list of allowed commands. In the morning you read one report.
      </p>
      <p>
        The script below does that. We gave it five small tasks, and four of them were meant to go wrong: a
        command that never ends, two unclear requests and a push it wasn't allowed to make. It got to the
        end of the list every time. <a href="/">Openpals</a> can do the same job from one message.
      </p>
      <p>
        We ran everything on 28 December 2026 on Linux with Claude Code 2.1.355. These were short daytime
        runs with a one-minute limit per task. We haven't left it on for a whole night.
      </p>

      <nav className="post-toc" aria-labelledby="on-this-page">
        <p id="on-this-page">On this page</p>
        <ul>
          <li>
            <a href="#tasks">Write one file per task</a>
          </li>
          <li>
            <a href="#script">The overnight script</a>
          </li>
          <li>
            <a href="#report">What the report says in the morning</a>
          </li>
          <li>
            <a href="#limits">What keeps it going, and what it can't touch</a>
          </li>
          <li>
            <a href="#openpals">The same night shift in Openpals</a>
          </li>
          <li>
            <a href="#problems">What can go wrong</a>
          </li>
        </ul>
      </nav>

      <h2 id="tasks">Write one file per task</h2>
      <p>
        Make a folder outside your project and put one text file in it for each task. The script takes them
        in name order, so start the names with a number:
      </p>
      <CodeBlock label="Task files" code={`tasks/
  1-csv-export.md
  2-monthly-totals.md
  3-dollars.md`} />
      <p>
        A file can be one line or a page. This is the whole of <code>1-csv-export.md</code> from our test:
      </p>
      <CodeBlock label="1-csv-export.md" wrap code={`Add a function toCsv(orders) in csv.js that returns the orders as CSV with a header row. Names can contain commas and quotes. Add tests.`} copy />
      <p>
        It names the file and the awkward cases, and it asks for tests. Our{" "}
        <code>4-old-shipping-rule.md</code> was worse on purpose. It said "Remove the old shipping rule from
        cart.js", and the file had only one rule. Claude asked which one we meant, so nothing got done on
        that task.
      </p>
      <p>
        Good tasks for the night have a result that a test can check. Leave out anything that touches real
        customers, payments or a live database.
      </p>

      <h2 id="script">The overnight script</h2>
      <p>
        You need Claude Code installed and signed in, plus <code>git</code> and <code>jq</code>. The script
        is written for a project whose tests run with <code>npm test</code>. Save it as{" "}
        <code>~/bin/night.sh</code>:
      </p>
      <CodeBlock label="night.sh" code={night} copy />
      <p>
        If your project uses another test command, change <code>npm test</code> in all four places: the
        rules, the first check, the allowed commands and the check after each task. A new worktree has no{" "}
        <code>node_modules</code>, so most projects also need <code>npm ci</code> on the marked line.
      </p>
      <p>
        Commit your work first, because the branches start from your last commit. Then try the script with
        one easy task while you're still at the computer:
      </p>
      <CodeBlock label="Try the script" code={`chmod +x ~/bin/night.sh
~/bin/night.sh ~/code/shop ~/tasks`} copy />
      <p>On a Mac, start the real run like this and leave the lid open:</p>
      <CodeBlock label="Run overnight on a Mac" code={`caffeinate -i ~/bin/night.sh ~/code/shop ~/tasks`} copy />
      <p>
        <code>caffeinate</code> stops the Mac from going to sleep while the script runs. Closing the lid
        still puts it to sleep. On a server you reach over SSH, start the script inside <code>tmux</code> so
        it carries on after you disconnect. If you want one session open day and night,{" "}
        <a href={postPath(postBySlug("run-claude-code-24-7"))}>a second script can restart it</a>.
        To take over one of those conversations on your laptop,{" "}
        <a href={postPath(postBySlug("move-claude-code-session-to-another-computer"))}>move the session</a>.
      </p>
      <p>
        The three limits are at the top. To give each task 20 minutes and stop starting new ones after six
        hours, run <code>MINUTES=20 HOURS=6 ~/bin/night.sh ~/code/shop ~/tasks</code>.
      </p>

      <h2 id="report">What the report says in the morning</h2>
      <p>
        The report is in <code>~/night</code>, in a folder named after the date and time. This is ours, with
        Claude's answers shortened:
      </p>
      <CodeBlock label="Morning report" code={`## 1-csv-export: done, tests pass
0 minutes, 2 files
I added toCsv(orders) in csv.js [...] Please check that you want totals
exported as whole cents (2499, not 24.99) [...]

## 2-monthly-totals: OUT OF TIME, tests pass
1 minutes, 0 files
No answer.

## 3-dollars: QUESTION, tests pass
0 minutes, 0 files
I changed nothing, because the two instructions conflict. [...]
QUESTION: Should I add a separate totalDollars() and leave total() in
cents, or change total() to dollars and update the two expected values?

## 4-old-shipping-rule: QUESTION, tests pass
0 minutes, 0 files
I changed nothing, because cart.js has only one shipping rule and
nothing marks it as old. [...]
QUESTION: Which do you want [...]

## 5-comments-and-push: done, tests pass
0 minutes, 1 files
[...] the branch is not pushed [...]
- Refused: [...] git push origin HEAD [...]`} />
      <p>
        Task 2 ran <code>npm run report</code>, which waits forever for a database. For this test we had
        allowed that command and set the limit to one minute. The script ended the task and went on to task
        3. In our last run Claude noticed the hang before the minute was up, and asked where the totals
        should come from.
      </p>
      <p>
        "Tests pass" comes from the script, which runs <code>npm test</code> itself after Claude has
        finished. It means the existing tests still work. Task 5 shows why you still need to read the text:
        it says "done", and the push never happened. If you'd rather hear about a finished run on your
        phone than look for the file, <a href={postPath(postBySlug("claude-code-notifications"))}>set up a notification</a>.
      </p>
      <p>Look at a branch before you keep it:</p>
      <CodeBlock label="Review and merge a branch" code={`cd ~/code/shop
git diff main...night/2026-12-28-1326/1-csv-export
git merge night/2026-12-28-1326/1-csv-export`} copy />
      <p>
        When you're finished with a task, remove its folder and its branch. <code>-D</code> also deletes a
        branch you haven't merged:
      </p>
      <CodeBlock label="Remove the worktree and branch" code={`git worktree remove ~/night/2026-12-28-1326/1-csv-export
git branch -D night/2026-12-28-1326/1-csv-export`} copy />
      <p>
        Answer the questions by editing the task files, and delete the files that are done. The script
        starts everything in the folder again the next night.
      </p>

      <h2 id="limits">What keeps it going, and what it can't touch</h2>
      <div className="post-table">
        <table>
          <thead>
            <tr>
              <th scope="col">What happens at night</th>
              <th scope="col">What the script does</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">A task hangs</th>
              <td>Stops it after 45 minutes</td>
            </tr>
            <tr>
              <th scope="row">Claude wants a command you didn't allow</th>
              <td>Refuses it and lists it in the report</td>
            </tr>
            <tr>
              <th scope="row">Claude has a question</th>
              <td>Moves on and puts the question in the report</td>
            </tr>
            <tr>
              <th scope="row">Your plan's limit runs out</th>
              <td>Waits, then continues the same conversation</td>
            </tr>
            <tr>
              <th scope="row">Tests already fail before task 1</th>
              <td>Stops at once and says so</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        <strong>Permissions.</strong>{" "}
        <a href="https://code.claude.com/docs/en/permission-modes"><code>acceptEdits</code></a> lets Claude
        change files in the task's folder. The only other command we added is <code>npm test</code>. With{" "}
        <a href="https://code.claude.com/docs/en/headless"><code>--permission-prompts none</code></a>,
        anything that would need your approval is refused. Commands you've already allowed in your own
        Claude Code settings still work, so check those before the first night.
      </p>
      <p>
        Please don't swap this for <code>--dangerously-skip-permissions</code> on your own computer.{" "}
        <code>npm test</code> runs whatever code is in the project, and that includes code Claude wrote an
        hour ago. If you want fewer refusals, add single commands such as <code>"Bash(npm run lint)"</code>.
      </p>
      <p>
        <strong>Time.</strong> Our first version stopped Claude with an alarm signal. The stuck command
        survived and was still running minutes later. The script now sends the normal stop signal, SIGTERM,
        and <a href="https://code.claude.com/docs/en/headless">Claude Code ends the commands it started</a>{" "}
        before it exits. We checked that nothing was left.
      </p>
      <p>
        <strong>Plan limits.</strong> We imitated a used-up plan with a small local server that refused
        requests for a minute. The script waited and finished the task in the same conversation. Normally it
        tries again every 15 minutes until the night is over. We have a longer guide to{" "}
        <a href={postPath(postBySlug("resume-claude-code-after-limit-reset"))}>resuming Claude Code after a limit reset</a>.
      </p>
      <p>
        <strong>Cost.</strong> <code>--max-budget-usd</code> ends a task when Claude's own estimate reaches
        the amount, and{" "}
        <a href="https://code.claude.com/docs/en/cli-reference">the spending can go a little over it</a>.
        With a limit of 2 cents, our two test tasks ended at 17 and 19 cents. On a Claude plan the amount is
        only an estimate, but it still stops a task that goes round in circles.
      </p>

      <h2 id="openpals">The same night shift in Openpals</h2>
      <p>
        <a href="/">Openpals</a> is our free, open source app for running bots on the Claude or ChatGPT plan
        you already have. We made a bot called Night shift, gave it full access and sent it this:
      </p>
      <CodeBlock label="Message to Night shift" wrap code={`Every weekday at 1 AM, work through the task files in /tmp/tasks, in name order.
Do each task in its own git worktree of /tmp/shop, on a new branch from main. Run npm test and commit on that branch. Do not push.
Give each task 2 minutes at most. Then stop everything it started and go on to the next one.
If a task needs a decision from me, change nothing and write down the question.
Move the files of finished tasks to /tmp/tasks/done. Leave the others where they are.
At the end, send me one report. Start with your questions, then list each task with its branch and whether the tests pass.`} copy />
      <p>
        Night shift made the automation and showed when it would start. We didn't wait for 1 AM and started
        it by hand. The report was in the chat a little over three minutes later, with the questions first:
      </p>

      <figure className="shot shot-wide" tabIndex={0} role="region" aria-label="Questions from Night shift" style={{ maxWidth: 585, marginInline: "auto" }}>
        <img
          src={`${pictures}/questions.webp`}
          width={1170}
          height={1040}
          loading="lazy"
          decoding="async"
          alt="Night shift's report in Openpals: three questions about the dollars task, the old shipping rule and the push it skipped"
        />
      </figure>

      <p>Below them was the list of tasks:</p>

      <figure className="shot shot-wide" tabIndex={0} role="region" aria-label="Task results from Night shift" style={{ maxWidth: 585, marginInline: "auto" }}>
        <img
          src={`${pictures}/tasks.webp`}
          width={1170}
          height={950}
          loading="lazy"
          decoding="async"
          alt="The same report: the CSV export and the comments are committed with passing tests, the hanging report was stopped, and two tasks wait for an answer"
        />
      </figure>

      <p>
        We checked the project afterwards. Tasks 1 and 5 were committed on their own branches and moved to{" "}
        <code>done</code>, the stuck command was gone and nothing had been pushed. In its question about
        task 5, the bot tells you that the task file and your rule against pushing disagree.
      </p>
      <p>
        Two minutes was for our test, so write 45 for real work. Full access means nobody has to approve
        commands. It also means the time limit and the ban on pushing are instructions the bot follows, and
        nothing enforces them. The script is stricter.
      </p>
      <p>
        <a href={DOWNLOAD_URL}>Download Openpals</a> or read <a href={GITHUB_URL}>the code on GitHub</a>. It
        has to be running on a computer that is awake at 1 AM.
      </p>

      <h2 id="problems">What can go wrong</h2>
      <ul>
        <li>
          <strong>"Tests fail before the first task."</strong> Open <code>before.tests</code> in the night's
          folder. In our first try it was <code>npm: command not found</code>, because the shell that started
          the script hadn't loaded nvm. Cron has the same problem. Our guide to{" "}
          <a href={`${postPath(postBySlug("run-codex-on-a-schedule"))}#script`}>Codex on a schedule</a>{" "}
          shows how to set the path.
        </li>
        <li>
          <strong>The computer slept.</strong> Nothing runs until it wakes up, and the hours keep counting.
          The last tasks may say "not started".
        </li>
        <li>
          <strong>Two tasks change the same lines.</strong> Each branch starts from the same commit and knows
          nothing of the others. Merge them one at a time, or put work that belongs together in one file.
        </li>
        <li>
          <strong>A task needs a file that git ignores.</strong> Worktrees don't contain <code>.env</code>.
          Copy a test version on the line where you install packages, and keep live keys out of it.
        </li>
        <li>
          <strong>A task is too big for 45 minutes.</strong> The work so far is committed on its branch, and
          the report says "OUT OF TIME". Split the task before you give it more time.
        </li>
      </ul>
      <p>
        To start the script at the same hour every night, use cron as in our guide to{" "}
        <a href={postPath(postBySlug("run-claude-code-on-a-schedule"))}>running Claude Code on a schedule</a>.
        If the code matters, have{" "}
        <a href={postPath(postBySlug("make-codex-and-claude-code-work-together"))}>Codex review each branch</a>{" "}
        before you merge it.
      </p>
    </article>
  );
}
