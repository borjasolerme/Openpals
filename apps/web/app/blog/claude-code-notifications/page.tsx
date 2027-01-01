import { CodeBlock } from "../../../components/blog/CodeBlock";
import { PostDate } from "../../../components/blog/PostDate";
import { DOWNLOAD_URL } from "../../../components/data";
import { BLOG, inlineJson, pageMetadata, postBySlug, postJsonLd, postPath } from "../../../components/site";
import claudeNotify from "./claude-notify.sh?raw";
import hooks from "./hooks.json?raw";

const post = postBySlug("claude-code-notifications");
const pictures = postPath(post);

export const metadata = pageMetadata({ title: post.title, description: post.description, path: postPath(post), article: post });

export default function ClaudeCodeNotifications() {
  return (
    <article className="post">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: inlineJson(postJsonLd(post)) }} />
      <nav className="post-crumbs" aria-label="Breadcrumb">
        <a href={BLOG.path}>Blog</a>
        <PostDate value={post.published} />
      </nav>
      <h1>{post.heading}</h1>

      <p>
        To get a Claude Code notification when it's done, add a hook: a small script that Claude Code runs
        at the end of every answer. The same script can tell you when Claude is waiting for your
        permission, or has stopped with an error. That matters most when{" "}
        <a href={postPath(postBySlug("run-claude-code-24-7"))}>Claude Code runs all day on another machine</a>.
      </p>
      <p>
        Ours is below. It keeps quiet about answers that took less than a minute, and it can also send the
        message to your phone. We tested it on 1 January 2027 with Claude Code 2.1.358 on a Mac and
        2.1.355 on Debian. The times in this guide come from those sessions.
      </p>
      <p>
        If you have several jobs going at once, <a href="#openpals">Openpals bots</a> send these
        notifications without a script.
      </p>

      <nav className="post-toc" aria-labelledby="on-this-page">
        <p id="on-this-page">On this page</p>
        <ul>
          <li>
            <a href="#when">When Claude Code can tell you something</a>
          </li>
          <li>
            <a href="#script">The notification script</a>
          </li>
          <li>
            <a href="#hooks">Connect it to Claude Code</a>
          </li>
          <li>
            <a href="#phone">Get it on your phone</a>
          </li>
          <li>
            <a href="#ssh">Claude Code on a server</a>
          </li>
          <li>
            <a href="#nothing">When nothing shows up</a>
          </li>
          <li>
            <a href="#openpals">Notifications from several bots in Openpals</a>
          </li>
        </ul>
      </nav>

      <h2 id="when">When Claude Code can tell you something</h2>
      <p>
        Claude Code runs <a href="https://code.claude.com/docs/en/hooks">hooks</a> at fixed moments. These
        are the ones that help here, with the delay we measured:
      </p>
      <div className="post-table">
        <table>
          <thead>
            <tr>
              <th scope="col">What happens</th>
              <th scope="col">Hook</th>
              <th scope="col">When it runs</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Claude finishes an answer</th>
              <td><code>Stop</code></td>
              <td>At once, after every answer</td>
            </tr>
            <tr>
              <th scope="row">Claude wants permission or asks a question</th>
              <td><code>Notification</code>, type <code>permission_prompt</code></td>
              <td>6 seconds after the question appears</td>
            </tr>
            <tr>
              <th scope="row">The answer is ready and you don't type</th>
              <td><code>Notification</code>, type <code>idle_prompt</code></td>
              <td>61 seconds after the answer</td>
            </tr>
            <tr>
              <th scope="row">The login has expired, or the API returns an error</th>
              <td><code>StopFailure</code></td>
              <td>At once. <code>Stop</code> doesn't run</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        The six seconds are there in case you're still at the keyboard, and each key you press starts the
        wait again. If you want the signal at once, use the <code>PermissionRequest</code> hook. In our
        test it ran 6 seconds earlier.
      </p>
      <p>
        You may see fewer permission questions than before. Our sessions started in{" "}
        <a href="https://code.claude.com/docs/en/permission-modes">auto mode</a>, which Claude Code now
        calls its default. We had to choose the older mode to get a permission question at all.
      </p>
      <p>
        A <code>Stop</code> hook on its own has two problems. It fires after one-word answers too. It also
        fires while a subagent is still working: in our test, 3 seconds into a job that took 25. Claude had
        started the subagent and ended its turn.
      </p>

      <h2 id="script">The notification script</h2>
      <p>
        Save this as <code>~/bin/claude-notify.sh</code>. If you don't have that folder yet, run{" "}
        <code>mkdir -p ~/bin</code> first.
      </p>
      <CodeBlock label="claude-notify.sh" code={claudeNotify} copy />
      <p>
        It needs <code>jq</code>. Recent versions of macOS include it, and on Debian or Ubuntu you can
        install it with <code>sudo apt install jq</code>. For banners on a Linux desktop, add{" "}
        <code>libnotify-bin</code>. Then make the script executable:
      </p>
      <CodeBlock label="Make the script executable" code={`chmod +x ~/bin/claude-notify.sh`} copy />
      <p>
        When you send a message, the script writes down the time. When Claude stops, it works out how long
        that took and says nothing if it was under a minute. Change <code>min_seconds</code> if that's too
        long for you. The time includes any minutes Claude spent waiting for your answer.
      </p>
      <p>
        With subagents, it waits for the last one. Our first version got this wrong. When a subagent hands
        back its work, Claude Code runs <code>UserPromptSubmit</code> again, as if you had typed something.
        That reset our clock, and the end of a long job looked like a one-second answer. The{" "}
        <code>.more</code> file is the fix.
      </p>

      <h2 id="hooks">Connect it to Claude Code</h2>
      <p>
        Add this to <code>~/.claude/settings.json</code> and it works in every project. If the file already
        has a <code>hooks</code> section, add these entries to it instead of replacing it:
      </p>
      <CodeBlock label="~/.claude/settings.json" code={hooks} copy />
      <p>
        Open a new session and try both cases. For the first one, set <code>min_seconds</code> to 5 for a
        moment and send:
      </p>
      <CodeBlock label="Test the finished message" code={`Run exactly this shell command in the foreground, then reply done: sleep 9`} copy wrap />
      <p>
        We got "Finished after 0 min 11 s", with the name of the project folder as the title. For the
        second, start Claude Code with <code>claude --permission-mode default</code> and ask it to create a
        file. Leave the question on the screen without touching the keyboard. "Claude needs your
        permission" should arrive after about six seconds.
      </p>
      <p>
        We left out <code>idle_prompt</code>, because it would repeat the finished message a minute later.
        If you only want a reminder when you've walked away, do it the other way round: remove the{" "}
        <code>Stop</code> entry and add <code>idle_prompt</code> to the matcher.
      </p>

      <h2 id="phone">Get it on your phone</h2>
      <p>
        The script can send the same text through <a href="https://docs.ntfy.sh/">ntfy</a>, a free and open
        source notification service. Install its app on your phone and subscribe to a topic with a name you
        make up. Put the same name in <code>ntfy_topic</code>.
      </p>
      <p>
        There is no password on a topic. Anyone who knows the name can read it, so use a long random one:
      </p>
      <CodeBlock label="Make a topic name" code={`echo "claude-$(openssl rand -hex 12)"`} copy />
      <p>
        That's also why the script sends the folder name and the time, and leaves Claude's answer out. In
        our test the messages reached ntfy, and we read them back from its server. We didn't test the
        last step, to a real phone.
      </p>
      <p>
        Claude Code has its own way too.{" "}
        <a href="https://code.claude.com/docs/en/remote-control">Remote Control</a> can send notifications
        to the Claude app, and you can answer from there. Turn it on in the session, then run{" "}
        <code>/config</code> and enable "Push when actions required". The other switch, "Push when Claude
        decides", leaves it to Claude whether a finished task is worth a message. If you want to hear
        about every long one, keep the script. We haven't tested Remote Control for this guide.
      </p>

      <h2 id="ssh">Claude Code on a server</h2>
      <p>
        A server can't show a banner on your laptop. When you're connected over SSH, the script rings the
        terminal bell instead, and your own terminal decides what to do with it. On our Debian server
        the bell reached the terminal when the login had expired. Inside tmux it did too, and tmux marked
        the window.
      </p>
      <p>
        Hooks can't write to the terminal themselves, so an <code>echo</code> with a bell in it does
        nothing. The script gives the bell to Claude Code in a field called{" "}
        <a href="https://code.claude.com/docs/en/hooks"><code>terminalSequence</code></a>, and Claude Code
        rings it.
      </p>
      <p>
        With no terminal connected, a bell reaches nobody. For{" "}
        <a href={postPath(postBySlug("run-claude-code-on-a-schedule"))}>scheduled runs</a> and{" "}
        <a href={postPath(postBySlug("run-claude-code-overnight"))}>overnight work</a>, set the ntfy topic.
        The hooks also run with <code>claude -p</code>: our test run sent its message after 10 seconds.
      </p>

      <h2 id="nothing">When nothing shows up</h2>
      <p>First run the script by hand, without Claude Code:</p>
      <CodeBlock label="Send a test notification" code={`echo '{"hook_event_name":"StopFailure","session_id":"test","error":"just a test"}' | ~/bin/claude-notify.sh`} copy wrap />
      <ul>
        <li>
          <strong>No banner on a Mac.</strong> macOS sends the message through Script Editor and doesn't ask you
          to allow it. Open System Settings, then Notifications, find Script Editor and turn on "Allow
          Notifications". Until then there is no banner and no error. A Focus mode can hide it too.
        </li>
        <li>
          <strong>The test works, but Claude Code stays quiet.</strong> Type <code>/hooks</code> in a
          session to see whether your four entries are there. Then check how long the answer took. Under a
          minute, silence is correct.
        </li>
        <li>
          <strong>You stopped Claude yourself.</strong> <code>Stop</code> doesn't run when you press Esc.
        </li>
        <li>
          <strong>"Stopped with an error: authentication_failed".</strong> Sign in again with{" "}
          <code>/login</code>. If the error is a usage limit, we have a guide to{" "}
          <a href={postPath(postBySlug("resume-claude-code-after-limit-reset"))}>resuming after the reset</a>.
        </li>
        <li>
          <strong>You get two.</strong> Ghostty, Kitty and iTerm2 can show{" "}
          <a href="https://code.claude.com/docs/en/terminal-config">a notification from Claude Code itself</a>,
          and hooks don't replace it. Set <code>preferredNotifChannel</code> to{" "}
          <code>"notifications_disabled"</code> in the same settings file to keep only yours.
        </li>
      </ul>

      <h2 id="openpals">Notifications from several bots in Openpals</h2>
      <p>
        With one terminal, a banner that says "shop" is enough. With four, you still have to find the right
        one. <a href="/">Openpals</a> is our free, open source app for running bots on the Claude or ChatGPT
        plan you already have, and each notification there opens the chat it came from.
      </p>
      <p>
        We gave three bots a job at the same moment and kept a fourth chat open. These arrived:
      </p>
      <ul>
        <li>"Release notes has a question: Should the release notes be in English or Spanish?" after 6 seconds</li>
        <li>"Invoices needs approval", with the command it wanted to run, after 6 seconds</li>
        <li>"Shop finished: The 19 shop tests pass." after 20 seconds</li>
      </ul>

      <figure className="shot" style={{ maxWidth: 279, marginInline: "auto" }}>
        <img
          src={`${pictures}/waiting.webp`}
          width={558}
          height={472}
          loading="lazy"
          decoding="async"
          alt="Openpals bot list: Release notes and Invoices are marked Waiting for you, and Shop shows its result, The 19 shop tests pass"
        />
      </figure>

      <p>
        The chat you're looking at stays quiet. When our Claude login was missing, the bots said so in a
        notification too. To switch them on, go to Settings and turn on "Notifications on this device".
      </p>
      <p>
        Openpals has to be open on that device. Close it and the bots keep working on the computer they run
        on, but no banner appears, and a closed phone browser gets nothing. If you need to hear from a job
        while the app is closed, the script with ntfy is the better choice today.
      </p>
      <p>
        For jobs that repeat, you can also cut the number of messages. A bot can{" "}
        <a href={postPath(postBySlug("run-claude-code-only-when-something-changes"))}>run only when something has changed</a>{" "}
        and say nothing the rest of the time. <a href={DOWNLOAD_URL}>Download Openpals</a> and try it with
        one job you keep checking on.
      </p>
    </article>
  );
}
