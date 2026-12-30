import { CodeBlock } from "../../../components/blog/CodeBlock";
import { PostDate } from "../../../components/blog/PostDate";
import { DOWNLOAD_URL, GITHUB_URL } from "../../../components/data";
import { BLOG, inlineJson, pageMetadata, postBySlug, postJsonLd, postPath } from "../../../components/site";
import claudeReview from "./claude-review?raw";
import pair from "./pair.sh?raw";
import reviewSchema from "./review.schema.json?raw";

const post = postBySlug("make-codex-and-claude-code-work-together");
const pictures = postPath(post);

export const metadata = pageMetadata({ title: post.title, description: post.description, path: postPath(post), article: post });

export default function MakeCodexAndClaudeCodeWorkTogether() {
  return (
    <article className="post">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: inlineJson(postJsonLd(post)) }} />
      <nav className="post-crumbs" aria-label="Breadcrumb">
        <a href={BLOG.path}>Blog</a>
        <PostDate value={post.published} />
      </nav>
      <h1>{post.heading}</h1>

      <p>
        To make Codex and Claude Code work together, let one write the code and the other review it. Both have a
        command that runs without a window, so a short script can pass the review from one to the other.
      </p>
      <p>
        The review is the easy half. Our first loop never ended, because the reviewer found something new every
        round. The version below ends, and it works with the Claude and ChatGPT plans you already have. If you'd
        rather not keep a script, <a href="/">Openpals</a> does the same with two bots.
      </p>
      <p>
        We ran everything here on 27 December 2026 on Linux, with Claude Code 2.1.355 and Codex CLI 0.178.0.
      </p>

      <nav className="post-toc" aria-labelledby="on-this-page">
        <p id="on-this-page">On this page</p>
        <ul>
          <li>
            <a href="#pick">Pick who writes and who reviews</a>
          </li>
          <li>
            <a href="#codex-reviews">Codex reviews, Claude Code fixes</a>
          </li>
          <li>
            <a href="#stop">Why the second review is smaller</a>
          </li>
          <li>
            <a href="#claude-reviews">Claude Code reviews, Codex fixes</a>
          </li>
          <li>
            <a href="#openpals">The same review with two Openpals bots</a>
          </li>
          <li>
            <a href="#problems">What can go wrong</a>
          </li>
        </ul>
      </nav>

      <h2 id="pick">Pick who writes and who reviews</h2>
      <div className="post-table">
        <table>
          <thead>
            <tr>
              <th scope="col">You want</th>
              <th scope="col">Use</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Codex to review, Claude Code to fix, nobody watching</th>
              <td><a href="#codex-reviews">The loop script</a></td>
            </tr>
            <tr>
              <th scope="row">To work in Codex and get Claude's opinion</th>
              <td><a href="#claude-reviews">A review command for Codex</a></td>
            </tr>
            <tr>
              <th scope="row">To work in Claude Code and ask Codex now and then</th>
              <td><a href="https://github.com/openai/codex-plugin-cc">OpenAI's plugin for Claude Code</a></td>
            </tr>
            <tr>
              <th scope="row">Both on a schedule, with the result in a chat</th>
              <td><a href="#openpals">Two Openpals bots</a></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        We didn't test the plugin. It adds commands such as <code>/codex:review</code> to Claude Code. It also
        has an optional review gate that keeps Claude working until Codex is satisfied, and its own page warns
        that the gate "may drain usage limits quickly".
      </p>
      <p>
        Our test project was a small shop cart on a branch called <code>discounts</code>. We put two bugs in it:
      </p>
      <CodeBlock label="Cart total with two bugs" code={`// The total is a whole number of cents and never goes below zero.
export function total(items, coupon) {
  const sum = subtotal(items);
  if (!coupon) return sum;
  if (coupon.type === "percent") return sum - sum * (coupon.value / 100);
  return sum - coupon.value;
}`} />
      <p>
        Ten percent off 999 cents gives 899.1, and a 500-cent coupon on a 100-cent cart gives -400. The project's
        three tests passed anyway.
      </p>

      <h2 id="codex-reviews">Codex reviews, Claude Code fixes</h2>
      <p>
        You need both tools installed and signed in, plus <code>jq</code>. Save this as{" "}
        <code>review.schema.json</code> in your project. It makes Codex answer in a form the script can read:
      </p>
      <CodeBlock label="review.schema.json" code={reviewSchema} copy />
      <p>Save this next to it as <code>pair.sh</code>:</p>
      <CodeBlock label="pair.sh" code={pair} copy />
      <p>
        Change <code>npm test</code> in both places if your project uses another command. Add{" "}
        <code>.review/</code> to <code>.gitignore</code>, then run it from your branch:
      </p>
      <CodeBlock label="Run the review loop" code={`chmod +x pair.sh
./pair.sh main 3`} copy />
      <CodeBlock label="Review results" code={`Round 1: changes, 2 finding(s)
Round 2: approve, 0 finding(s)`} />
      <p>
        Between those two lines, Claude prints what it fixed and what it skipped. We ran this version six times
        on fresh copies. Each run ended with an approval in round 2, after 49 to 65 seconds, with both bugs
        fixed and a test for each.
      </p>
      <p>
        <a href="https://learn.chatgpt.com/docs/non-interactive-mode">Codex runs in a read-only sandbox</a>, so
        the reviewer can't change your files. Claude can edit files in the project and run <code>npm test</code>.
        Nothing is committed, so you read the diff before it goes anywhere.
      </p>
      <p>
        The script ends with code 0 when Codex approves, 1 when the tests fail and 2 when something is still
        open after the last round.
      </p>

      <h2 id="stop">Why the second review is smaller</h2>
      <p>
        Our first version asked for a full review in every round. We ran it six times with a limit of three
        rounds, and Codex never approved.
      </p>
      <p>
        It found both planted bugs in round 1 each time. In two runs, round 2 caught a useful one as well:
        Claude's fix rounded 55% off 50 cents the wrong way. After that, the inputs became less and less likely
        in a shop:
      </p>
      <ul>
        <li>35.4% off 250 cents</li>
        <li>0.41 of an item</li>
        <li>a cart worth 90 trillion dollars</li>
      </ul>
      <p>
        Claude fixed these one after another, and the code got harder to read. Writing the valid coupon values
        into the comment didn't stop it.
      </p>
      <p>
        So the script asks two different questions. Round 1 is the full review. Later rounds get the earlier
        findings and check only whether each one is fixed, or whether the fix made one worse.
      </p>
      <p>
        The cost is that a new bug in Claude's fix can get through, such as that rounding error. The tests and
        your own look at the diff have to catch that. For a risky change, run <code>./pair.sh</code> again and
        get a fresh full review.
      </p>

      <h2 id="claude-reviews">Claude Code reviews, Codex fixes</h2>
      <p>
        Going the other way, Codex runs Claude as a command. Save this outside the project, for example as{" "}
        <code>~/bin/claude-review</code>, so that Codex can't edit its own reviewer:
      </p>
      <CodeBlock label="claude-review" code={claudeReview} copy />
      <p>
        Make it executable with <code>chmod +x ~/bin/claude-review</code>. Claude gets three tools that read and
        none that write or run commands.{" "}
        <a href="https://code.claude.com/docs/en/permission-modes"><code>dontAsk</code></a> refuses anything
        else.
      </p>
      <p>Then start Codex in your project:</p>
      <CodeBlock label="Run Claude Code from Codex" code={String.raw`codex exec --sandbox workspace-write \
  -c sandbox_workspace_write.network_access=true \
  "Run $HOME/bin/claude-review once and wait for it. It asks Claude Code to review this branch.
Check each finding against the code. Fix the real ones and add a test for each.
Run npm test, then run $HOME/bin/claude-review a second time and stop there. Do not commit.
End with what Claude found, what you changed and what is still open. If the review command fails, stop and say so." \
  < /dev/null`} copy />
      <p>Four runs took between 83 and 107 seconds. Claude found both bugs every time and Codex fixed them.</p>
      <p>
        The words "and stop there" came from the first of those runs. Claude approved the second time but
        mentioned coupons like 2.3%. Codex went on to write a fix for those, and nobody reviewed it.
      </p>

      <h3 id="network">Codex blocks the network by default</h3>
      <p>
        Without the <code>network_access</code> line, Claude can't reach its own service.{" "}
        <a href="https://learn.chatgpt.com/docs/agent-approvals-security">Codex keeps the network off</a> for the
        commands it runs. In our test Claude tried for three minutes and gave up:
      </p>
      <CodeBlock label="Claude Code network error" code={`API Error: Can't reach the API server — check your internet or DNS (EAI_AGAIN)`} />
      <p>
        Codex still ended with code 0, so a script that checks only the exit code would call that a success.
        That's why the prompt tells Codex to stop and say so.
      </p>
      <p>
        The setting opens the network for every command in that run, and not only for Claude. Leave it off for
        code you don't trust.
      </p>

      <h2 id="openpals">The same review with two Openpals bots</h2>
      <p>
        <a href="/">Openpals</a> is our free, open source app for running bots on your Claude and ChatGPT plans.
        Each bot has its own engine, and bots can hand work to each other.
      </p>
      <p>We made two: Builder on Claude Code, and Reviewer on Codex. Then we sent Builder this:</p>
      <CodeBlock label="Message to Builder" wrap code={`Work in /tmp/shop, on the branch that is checked out.
Ask Reviewer to review the changes against main. Tell it to report only bugs that give a wrong result, each with an input that shows it, and not to edit files.
Check each finding against the code. Fix the real ones and add a test for each, then run npm test.
Then ask Reviewer to check only those findings again. Stop after that second check, and do not commit.
End with what Reviewer found, what you changed and what is still open.`} copy />

      <figure className="shot shot-wide" tabIndex={0} role="region" aria-label="Builder and Reviewer working together in Openpals" style={{ maxWidth: 630, marginInline: "auto" }}>
        <img
          src={`${pictures}/handoff.webp`}
          width={1260}
          height={738}
          loading="lazy"
          decoding="async"
          alt="Builder's chat in Openpals: it sends the branch to Reviewer, Reviewer replies that it confirmed two bugs, and Builder sends its fixes back for a second check"
        />
      </figure>

      <p>
        Two runs took 78 and 91 seconds and fixed both bugs. You can open each "Sent to Reviewer" and "Reviewer
        replied" line to read what the bots told each other.
      </p>
      <p>Then we asked for the same thing on a schedule:</p>
      <CodeBlock label="Schedule the review" wrap code={`Do this same job every weekday at 7 PM, for the branch that is checked out in /tmp/shop at that time. If it has no changes against main, or you already reviewed the same changes, say nothing.`} copy />
      <p>
        Builder wrote a small check that runs before any AI does. We started the job by hand twice to try it.
        With nothing new on the branch, it ended in about a second without starting a bot. Then we added a file
        with a shipping bug, and the report was in the chat 93 seconds later:
      </p>

      <figure className="shot shot-wide" tabIndex={0} role="region" aria-label="Report from the scheduled review" style={{ maxWidth: 565, marginInline: "auto" }}>
        <img
          src={`${pictures}/scheduled-review.webp`}
          width={1130}
          height={716}
          loading="lazy"
          decoding="async"
          alt="Report from the scheduled review: an order of exactly 5,000 cents was charged shipping, the comparison was fixed, a test was added and all 8 tests pass"
        />
      </figure>

      <p>
        We gave both bots full access so that nobody had to approve commands. In that mode, "don't edit files" is
        an instruction to Reviewer and nothing enforces it. It kept to it in our runs, but the scripts above are
        stricter.
      </p>
      <p>
        <a href={DOWNLOAD_URL}>Download Openpals</a> or read <a href={GITHUB_URL}>the code on GitHub</a>. It has
        to be running on a computer that is awake at 7 PM.
      </p>

      <h2 id="problems">What can go wrong</h2>
      <ul>
        <li>
          <strong>New files are missing from Claude's review.</strong> <code>git diff</code> leaves out files git
          doesn't track yet. Run <code>git add -N .</code> before you start Codex.
        </li>
        <li>
          <strong><code>npm: command not found</code>.</strong> Our first loop stopped here, because the shell
          that ran it hadn't loaded nvm. The script reports that as failing tests, so look in{" "}
          <code>.review/round-1-tests.log</code>. Here is{" "}
          <a href={`${postPath(postBySlug("run-codex-on-a-schedule"))}#script`}>how to set the path in a scheduled script</a>.
        </li>
        <li>
          <strong>The diff is huge.</strong> Claude Code accepts{" "}
          <a href="https://code.claude.com/docs/en/headless">up to 10 MB on stdin</a>. A smaller branch also gets
          a better review.
        </li>
        <li>
          <strong>One of the plans runs out.</strong> Each review counts towards your ChatGPT plan and each fix
          towards your Claude plan. The loop stops with an error if either one refuses. Here is{" "}
          <a href={postPath(postBySlug("resume-claude-code-after-limit-reset"))}>how to resume Claude Code after
          a limit reset</a>.
        </li>
        <li>
          <strong>Your code goes to two companies.</strong> OpenAI and Anthropic both see the parts their tool
          reads. Check that you're allowed to do that with a client's code.
        </li>
      </ul>
      <p>
        To run <code>pair.sh</code> every night, start it from cron as in our guide to{" "}
        <a href={postPath(postBySlug("run-claude-code-on-a-schedule"))}>running Claude Code on a schedule</a>,
        and put <a href={postPath(postBySlug("run-claude-code-only-when-something-changes"))}>a check in front of
        it</a> so quiet days cost nothing. For a list of different tasks, use{" "}
        <a href={postPath(postBySlug("run-claude-code-overnight"))}>the overnight script</a>. To start it when a pull request arrives, use{" "}
        <a href={postPath(postBySlug("run-claude-code-from-a-webhook"))}>a webhook</a>.
      </p>
    </article>
  );
}
