import { randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { awayNotice, deviceWord, droppedMomentsAgo, lendScreenSteps, LENT_PLATFORMS, reconnectingText, type LentComputers, type LentPlatform } from "./lent-computers.ts";
export { LentComputers } from "./lent-computers.ts";

const folder = z.object({ id: z.string().uuid(), name: z.string().min(1).max(120), write: z.boolean() }).strict();
export const sharedComputerRegistration = z.object({
  id: z.string().uuid(), name: z.string().min(1).max(120), environmentId: z.string().uuid(),
  folders: z.array(folder).max(20), terminal: z.boolean(), computer: z.boolean(),
  /** Sent only to a server that advertises lendingDetails; older servers refuse unknown fields. */
  platform: z.enum(LENT_PLATFORMS).optional(),
  /** Its internet connection, for the bots' browsers; sent only to a server that advertises deviceLink. */
  internet: z.boolean().optional(),
  /** Its person's real Chrome is connected for the bots' browser tools (agent-browser attached to it), without the mouse. */
  chrome: z.boolean().optional(),
  /** It takes and honours run_command's timeout_seconds; sent only to a server that advertises commandTimeouts. Older
   * desktops refuse a job with a field they do not know, and stop every command at 30 seconds. */
  commandTimeouts: z.literal(true).optional(),
  /** It runs a command for up to 900 seconds, not 240; sent only to a server that advertises longCommands. */
  longCommands: z.literal(true).optional(),
  /** It takes edit_file, append_file and delete_file; sent only to a server that advertises fileEdits. */
  fileEdits: z.literal(true).optional(),
  /** Its apps and screen can be used now: macOS allowed Accessibility and Screen Recording, and control is running. */
  screenReady: z.boolean().optional(),
}).strict();
export const sharedComputerOperation = z.object({
  computer_id: z.string().uuid(),
  action: z.enum(["list_files", "read_file", "write_file", "edit_file", "append_file", "delete_file", "run_command", "computer_tools", "computer_call", "browser_tools", "browser_call"]),
  folder_id: z.string().uuid().optional(), path: z.string().max(2048).optional(),
  content: z.string().max(350_000).optional(), encoding: z.enum(["utf8", "base64"]).optional(),
  old_text: z.string().min(1).max(350_000).optional(), new_text: z.string().max(350_000).optional(),
  expected_sha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  command: z.string().max(8000).optional(), timeout_seconds: z.number().int().min(1).max(900).optional(), tool_name: z.string().max(100).optional(),
  arguments: z.record(z.string(), z.unknown()).optional(),
  /** browser_tools / browser_call: whose tabs in the person's Chrome these are (the bot), so two bots don't share one. */
  browser_session: z.string().regex(/^[A-Za-z0-9-]{1,64}$/).optional(),
}).strict();
type Registration = z.infer<typeof sharedComputerRegistration>;
type Operation = z.infer<typeof sharedComputerOperation>;
export type SharedComputerOperation = Operation;
const COMMAND_SECONDS = 120;
const OLD_MAX_COMMAND_SECONDS = 240;
/** A browser action there (open a page and wait for it) answers within agent-browser's own two-minute limit. */
const BROWSER_CALL_MS = 135_000;
/** A command's deadline is its own limit on the desktop plus time for the result to come back. */
const jobDeadlineMs = (registration: Registration, operation: Operation) =>
  operation.action === "run_command" && registration.commandTimeouts ? (operation.timeout_seconds ?? COMMAND_SECONDS) * 1000 + 15_000
    : operation.action === "browser_call" ? BROWSER_CALL_MS : 45_000;
/** The registering session alone may poll, answer and disconnect; only that person's bot turns may see or use it. */
export type SharedComputerOwner = { session: string; person: string };
export type SharedComputerStatus = {
  id: string; name: string; online: boolean; busy: boolean; lastSeenAt: number;
  scopes: { folders: { id: string; name: string; write: boolean }[]; terminal: boolean; screen: boolean; internet: boolean; chrome: boolean };
};
/** A computer lent now or before: what the server's page shows, online or not, across restarts. */
export type KnownLentComputer = {
  id: string; name: string; platform: "darwin" | "win32" | "linux" | null; online: boolean; busy: boolean; lent: boolean; paused: boolean;
  /** Online and lending its screen: whether the screen can be used now; null when offline or not lending it. */
  screenReady: boolean | null;
  lastSeenAt: number; lastUsedAt: number | null; scopes: { folders: number; terminal: boolean; screen: boolean; internet: boolean; chrome: boolean };
};
type Job = {
  id: string; operation: Operation; active: () => boolean; sent: boolean; leased: boolean; resolve: (result: unknown) => void; reject: (error: Error) => void;
  timer: NodeJS.Timeout; delivery?: NodeJS.Timeout;
};
type Computer = { registration: Registration; owner: SharedComputerOwner; secret: string; seen: number; jobs: Map<string, Job>; wake?: () => void; polls: number };
const failure = (message: string, status = 409) => Object.assign(new Error(message), { status });
const TOTAL = 100;
const RETAIN_MS = 14 * 24 * 60 * 60_000;
/** The desktop leases a job before it runs it, so a job not leased by then went to a poll whose answer never arrived. */
const DELIVERY_MS = 10_000;
/** How long a request waits for a computer seen this recently to finish reconnecting. */
const RECONNECTING_MS = 60_000;
const RECONNECT_WAIT_MS = 15_000;
/** How long a call waits for the job before it on the same computer. */
const BUSY_WAIT_MS = 20_000;
const OFFLINE = "This shared computer is offline. Keep its desktop app open; do not substitute files on the server.";
const RESTARTING = "This server is restarting. Lending resumes by itself once it is back.";
const lentButOffline = (name: string, seen: number, device: "PC" | "Mac" | "computer" = "computer") => `${name} is lent but has been offline for ${Math.max(1, Math.round((Date.now() - seen) / 60_000))} min: Openpals on it is closed, or the ${device} is asleep or locked. Tell the person in one sentence to open Openpals on that ${device}; do not substitute files on the server.`;

/** Aborts when the client of a long poll goes away before it is answered. */
export function responseGone(res: { once(event: "close", listener: () => void): unknown; readonly writableEnded: boolean }): AbortSignal {
  const gone = new AbortController();
  res.once("close", () => { if (!res.writableEnded) gone.abort(); });
  return gone.signal;
}

/** The desktop's grant is the authority and checks every operation again; the server just never queues work outside what it lends. */
export function sharedComputerScopeRefusal(registration: Registration, operation: Pick<Operation, "action" | "folder_id">): string | null {
  switch (operation.action) {
    case "run_command":
      return registration.terminal ? null : `${registration.name} does not lend its terminal, so commands cannot run there. Do not try to run the command another way or anywhere else; use its folders, or tell the person in one sentence what to run themselves, or that they can let bots run commands from the Openpals icon in that ${deviceWord(registration.platform)}'s menu bar or taskbar.`;
    case "computer_tools":
    case "computer_call":
      return registration.computer ? null : `Apps and screen are not lent to this server. ${lendScreenSteps(deviceWord(registration.platform))}`;
    case "browser_tools":
    case "browser_call":
      return registration.chrome ? null : chromeNotConnected(registration.name, deviceWord(registration.platform));
    case "list_files":
    case "read_file":
    case "write_file":
    case "edit_file":
    case "append_file":
    case "delete_file": {
      const lent = registration.folders.find(entry => entry.id === operation.folder_id);
      if (!lent) return "This folder has not been shared with this server.";
      if (operation.action === "list_files" || operation.action === "read_file") return null;
      if (!lent.write) return "This folder is read-only.";
      return operation.action === "write_file" || registration.fileEdits ? null
        : `${registration.name} runs an older Openpals that only writes whole files: read the file and write it whole with write_file, and tell the person that updating Openpals there lets you change files by a passage.`;
    }
  }
}

/** What a bot says when the person's Chrome on a lent computer isn't connected for its browser tools. */
export function chromeNotConnected(name: string, device: "PC" | "Mac" | "computer" = "computer"): string {
  return `The person's Chrome on ${name} isn't connected for your browser tools now. If you haven't yet, tell the person once, in one sentence, that they can turn it on: in Openpals on that ${device}, open Settings → Computer and turn on "Use my Chrome without the mouse".`;
}

/** The person behind a request proven for this exact turn generation, not stopped, from a person's message; anything else is nobody. */
export function provenRequestPerson(
  request: { messageId?: string; generations: ReadonlySet<string>; stopped?: boolean } | undefined,
  generation: string,
  personOf: (messageId: string) => string | undefined,
): string | null {
  if (!request?.messageId || request.stopped || !request.generations.has(generation)) return null;
  return personOf(request.messageId) ?? null;
}

/** In-memory rendezvous: authority stays on the desktop, and restart/disconnect never replays an operation with an unknown outcome.
 * Keyed by registering session and desktop id, so no other session takes over an id and a turn sees only its person's computers. */
export class SharedComputers {
  private computers = new Map<string, Computer>();
  private closed = false;
  private sessionLive: (id: string) => boolean;
  private lent: LentComputers | undefined;
  /** A computer connected, changed what it lends, or stopped. */
  changed: () => void = () => {};
  constructor(sessionLive: (id: string) => boolean, lent?: LentComputers) {
    this.sessionLive = sessionLive; this.lent = lent;
  }
  private static key(session: string, id: string) { return `${session}\n${id}`; }
  register(registration: Registration, owner: SharedComputerOwner, secret: string) {
    if (this.closed) throw failure(RESTARTING, 503);
    if (!/^[a-f0-9]{64}$/.test(secret)) throw failure("Invalid computer credential", 400);
    const key = SharedComputers.key(owner.session, registration.id);
    const old = this.computers.get(key);
    if (old) {
      this.authorize(registration.id, owner.session, secret);
      old.registration = registration; old.seen = Date.now();
      this.remember(registration, old.owner.person);
      this.changed();
      return;
    }
    this.reap();
    // A new id from the same session replaces its entry; no other session can reach, replace or squat this key.
    for (const [stale, entry] of this.computers) {
      // The same session's older grant, or this same computer under an older pairing of the same person.
      const sameComputer = entry.owner.person === owner.person && entry.registration.id === registration.id;
      if (entry.owner.session !== owner.session && !sameComputer) continue;
      this.computers.delete(stale); entry.wake?.();
      for (const job of entry.jobs.values()) this.finish(entry, job, failure("This computer's access changed. An in-flight action may have completed; inspect before retrying."));
    }
    if (this.computers.size >= TOTAL) throw failure("Too many shared computers");
    this.computers.set(key, { registration, owner: { ...owner }, secret, seen: Date.now(), jobs: new Map(), polls: 0 });
    this.remember(registration, owner.person);
    this.changed();
  }
  private remember(registration: Registration, person: string) {
    this.lent?.connected(person, { id: registration.id, name: registration.name, platform: registration.platform,
      folders: registration.folders.length, terminal: registration.terminal, screen: registration.computer, internet: registration.internet === true, chrome: registration.chrome === true });
  }
  private reap() {
    for (const [key, entry] of this.computers) {
      if (entry.jobs.size === 0 && (!this.sessionLive(entry.owner.session) || Date.now() - entry.seen > RETAIN_MS)) { this.computers.delete(key); }
    }
  }
  private online(entry: Computer) { return this.sessionLive(entry.owner.session) && Date.now() - entry.seen < 40_000; }
  /** The desktop takes a 401 or 403 for a lost sign-in and signs in again, so a stopping server answers 503. */
  private authorize(id: string, session: string, secret: string) {
    if (this.closed) throw failure(RESTARTING, 503);
    const entry = this.computers.get(SharedComputers.key(session, id));
    if (!entry || !this.sessionLive(session) || !/^[a-f0-9]{64}$/.test(secret) || !timingSafeEqual(Buffer.from(secret), Buffer.from(entry.secret))) throw failure("Shared computer is disconnected or not authorized", 403);
    return entry;
  }
  list(principal: string | null) {
    if (!principal) return [];
    return [...this.computers.values()].filter(entry => entry.owner.person === principal && this.online(entry)).map(({ registration: { platform, ...rest } }) => ({ ...rest, ...(platform ? { device: deviceWord(platform) } : {}) }));
  }
  /** What each of this person's online computers lends: its apps and screen, its terminal. */
  lendingNow(principal: string | null): { id: string; name: string; platform?: LentPlatform; computer: boolean; terminal: boolean }[] {
    if (!principal) return [];
    return [...this.computers.values()].filter(entry => entry.owner.person === principal && this.online(entry))
      .map(({ registration: { id, name, platform, computer, terminal } }) => ({ id, name, ...(platform ? { platform } : {}), computer, terminal }));
  }
  /** Every computer this person lent, now or before, newest first: online, offline since, or no longer lent. */
  known(principal: string | null): KnownLentComputer[] {
    if (!principal) return [];
    const live = [...this.computers.values()].filter(entry => entry.owner.person === principal);
    return (this.lent?.list(principal) ?? []).map(record => {
      const entry = live.find(candidate => candidate.registration.id === record.id);
      const online = entry ? this.online(entry) : false;
      const screenReady = online && entry?.registration.computer ? entry.registration.screenReady ?? null : null;
      return { id: record.id, name: record.label ?? record.name, platform: record.platform, online, busy: (entry?.jobs.size ?? 0) > 0, screenReady,
        lent: record.stoppedAt === null, paused: !online && record.stoppedAt === null && typeof record.pausedAt === "number", lastSeenAt: entry ? Math.max(entry.seen, record.lastSeenAt) : record.lastSeenAt, lastUsedAt: record.lastUsedAt,
        scopes: { folders: record.folders, terminal: record.terminal, screen: record.screen, internet: record.internet === true, chrome: record.chrome === true } };
    });
  }
  /** For a bot: which known computer is offline and since when, and the sentence to say; nothing while one is online. */
  away(principal: string | null) {
    if (!principal) return {};
    const online = this.list(principal);
    return awayNotice(this.lent?.list(principal) ?? [], new Set(online.map(registration => registration.id)));
  }
  /** For a bot: how the person lends apps and screen, when an online computer of theirs lends neither. */
  screenNotLent(principal: string | null): { screen?: string } {
    if (!principal) return {};
    const entry = [...this.computers.values()].find(candidate => candidate.owner.person === principal && this.online(candidate) && !candidate.registration.computer);
    if (!entry) return {};
    return { screen: `${entry.registration.name} does not lend its apps and screen. ${lendScreenSteps(deviceWord(entry.registration.platform))}` };
  }
  status(principal: string | null): SharedComputerStatus[] {
    if (!principal) return [];
    this.reap();
    return [...this.computers.values()].filter(entry => entry.owner.person === principal).map(entry => ({
      id: entry.registration.id, name: entry.registration.name, online: this.online(entry), busy: entry.jobs.size > 0, lastSeenAt: entry.seen,
      scopes: {
        folders: entry.registration.folders.map(({ id, name, write }) => ({ id, name, write })),
        terminal: entry.registration.terminal, screen: entry.registration.computer, internet: entry.registration.internet === true, chrome: entry.registration.chrome === true,
      },
    }));
  }
  /** The newest poll wins: one whose client dropped never takes the next job, and the reconnecting desktop is not refused. */
  async poll(id: string, session: string, secret: string, gone?: AbortSignal) {
    const entry = this.authorize(id, session, secret);
    const mine = ++entry.polls;
    entry.wake?.();
    entry.seen = Date.now();
    this.lent?.seen(entry.owner.person, id);
    const next = () => {
      if (entry.polls !== mine || gone?.aborted) return null;
      for (const job of entry.jobs.values()) {
        if (!job.active()) { this.finish(entry, job, failure("The requesting turn ended")); continue; }
        if (!job.sent) { this.send(entry, job); return { id: job.id, operation: job.operation }; }
      }
      return null;
    };
    const queued = next();
    if (queued) return queued;
    await new Promise<void>(resolve => {
      const wake = () => { clearTimeout(timer); gone?.removeEventListener("abort", wake); if (entry.wake === wake) entry.wake = undefined; resolve(); };
      const timer = setTimeout(wake, 20_000);
      gone?.addEventListener("abort", wake, { once: true });
      entry.wake = wake;
    });
    this.authorize(id, session, secret);
    entry.seen = Date.now();
    this.lent?.seen(entry.owner.person, id);
    return next();
  }
  private send(entry: Computer, job: Job) {
    job.sent = true;
    job.delivery = setTimeout(() => {
      if (job.leased || entry.jobs.get(job.id) !== job) return;
      entry.jobs.delete(job.id);
      job.id = randomUUID(); job.sent = false;
      entry.jobs.set(job.id, job); entry.wake?.();
    }, DELIVERY_MS);
  }
  liveJob(id: string, session: string, secret: string, jobId: string) {
    const entry = this.authorize(id, session, secret);
    entry.seen = Date.now();
    const job = entry.jobs.get(jobId);
    if (job?.sent !== true) return false;
    job.leased = true; clearTimeout(job.delivery);
    return job.active();
  }
  complete(id: string, session: string, secret: string, jobId: string, result: unknown) {
    const entry = this.authorize(id, session, secret);
    const job = entry.jobs.get(jobId);
    if (!job || !job.sent) throw failure("This computer operation expired; it will not be replayed");
    this.lent?.used(entry.owner.person, id);
    this.finish(entry, job, job.active() ? null : failure("The requesting turn ended"), result);
  }
  /** `paused`: its owner paused lending there; it is still lent and comes back on Resume, so it reads as paused, not as
   * no longer lent. */
  disconnect(id: string, session: string, secret: string, paused = false) {
    const entry = this.authorize(id, session, secret);
    if (paused) this.lent?.paused(entry.owner.person, id); else this.lent?.stopped(entry.owner.person, id);
    this.computers.delete(SharedComputers.key(session, id)); entry.wake?.();
    for (const job of entry.jobs.values()) this.finish(entry, job, failure("Computer disconnected. An in-flight action may have completed; inspect before retrying."));
    this.changed();
  }
  /** Another person's computer answers exactly like one that does not exist. */
  async request(operation: Operation, principal: string | null, active: () => boolean): Promise<unknown> {
    if (!principal) throw failure("This conversation cannot use a shared computer: only a conversation started by the person who shared it can.", 403);
    const lent = () => [...this.computers.values()].find(candidate => candidate.registration.id === operation.computer_id && candidate.owner.person === principal);
    for (const deadline = Date.now() + RECONNECT_WAIT_MS; ;) {
      const known = lent();
      if (known && this.online(known)) break;
      if (!known || Date.now() - known.seen > RECONNECTING_MS || Date.now() >= deadline || !active()) {
        const why = known && this.sessionLive(known.owner.session)
          ? lentButOffline(known.registration.name, known.seen, deviceWord(known.registration.platform))
          : this.offline(principal, operation.computer_id);
        throw failure(why);
      }
      await new Promise(resolve => setTimeout(resolve, 250));
    }
    const entry = lent()!;
    const refusal = sharedComputerScopeRefusal(entry.registration, operation);
    if (refusal) throw failure(refusal, 403);
    if (operation.action === "run_command" && entry.registration.commandTimeouts && !entry.registration.longCommands && (operation.timeout_seconds ?? 0) > OLD_MAX_COMMAND_SECONDS) {
      throw failure(`${entry.registration.name} runs an older Openpals that stops a command after at most ${OLD_MAX_COMMAND_SECONDS} seconds. Give timeout_seconds of ${OLD_MAX_COMMAND_SECONDS} or less, or run longer jobs in the background with output to a file.`, 400);
    }
    const listing = operation.action === "computer_tools" || operation.action === "browser_tools";
    for (const deadline = Date.now() + (listing ? 0 : BUSY_WAIT_MS); entry.jobs.size >= 1 && active() && Date.now() < deadline;) await new Promise(resolve => setTimeout(resolve, 100));
    if (entry.jobs.size >= 1) throw failure("This shared computer is busy. Wait for its current action to finish.");
    if (!active()) throw failure("The requesting turn ended", 401);
    const { timeout_seconds: _timeout, ...withoutTimeout } = operation;
    const timed = entry.registration.commandTimeouts ? operation : withoutTimeout;
    const { old_text: _old, new_text: _new, ...withoutEdits } = timed;
    const forDesktop = entry.registration.fileEdits ? timed : withoutEdits;
    return new Promise((resolve, reject) => {
      const id = randomUUID();
      const job: Job = { id, operation: forDesktop, active, sent: false, leased: false, resolve, reject, timer: setTimeout(() => this.finish(entry, job, failure("Computer action timed out. Its outcome is unknown; inspect before retrying.")), jobDeadlineMs(entry.registration, operation)) };
      entry.jobs.set(id, job); entry.wake?.();
    });
  }
  /** The person who lent this computer, online or not; null for one never lent here. */
  ownerOf(id: string): string | null {
    const live = [...this.computers.values()].find(entry => entry.registration.id === id);
    if (live) return live.owner.person;
    return this.lent?.ownerOf(id) ?? null;
  }
  /** Names the computer and its kind when it is known, so a bot says "your PC" to a Windows user, never "your Mac". */
  private offline(principal: string, id: string): string {
    const known = this.lent?.list(principal).find(computer => computer.id === id);
    if (!known) return OFFLINE;
    const device = deviceWord(known.platform);
    if (known.stoppedAt === null && typeof known.pausedAt === "number") {
      return `${known.label ?? known.name} is paused: its owner paused lending from Openpals on that ${device}. Tell the person in one sentence that they can choose Resume there (menu bar or Settings → This computer); do not substitute files on the server.`;
    }
    if (known.stoppedAt === null && droppedMomentsAgo(known.lastSeenAt)) return `${reconnectingText(known.name, device)} Do not substitute files on the server.`;
    return known.stoppedAt === null
      ? `${known.name} is offline: Openpals on that ${device} is closed, or the ${device} is asleep or off. Ask them to open it; it reconnects by itself. Do not substitute files on the server.`
      : `${known.name} is no longer lent: lending was turned off on that ${device}. Do not substitute files on the server.`;
  }
  close() {
    this.closed = true;
    for (const entry of this.computers.values()) {
      entry.wake?.();
      for (const job of entry.jobs.values()) this.finish(entry, job, failure("Workspace stopped. Inspect any in-flight action before retrying."));
    }
    this.computers.clear();
  }
  private finish(entry: Computer, job: Job, error: Error | null, result?: unknown) {
    clearTimeout(job.timer); clearTimeout(job.delivery); entry.jobs.delete(job.id);
    if (error) job.reject(error); else job.resolve(result);
  }
}
