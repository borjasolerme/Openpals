# Team escalations: a parked run reaches the person

Off by default. Turn it on with `"features": { "chiefEscalations": true }` in
`config.json`, or `PATCH /api/config {"features":{"chiefEscalations":true}}`.
The key keeps its older name so saved configs stay valid. While it is off
nothing below happens: no notification, and `raise_escalation` is not
mounted.

A healthy run can park on a gate only a person can lift. Three ways it
happens:

- a **peer-communication approval card** lands and waits — a bot with
  `approvePeerComms` asked to contact, delegate to, or post in something,
  and the person has not answered the card in that bot's thread;
- a teammate's turn ends on a **`NEEDS INPUT:` question** the person has
  not answered;
- a bot raises the flag itself with **`raise_escalation`** — a permission
  or decision its work is parked on that it cannot proceed without.

When a bot parks on a gate, Openpals tells the person directly: a
notification ("Clive hit a problem") carrying a chip that names the gate and
the one-line reason — the question asked, the message the card carries, or
the bot's own words — linked to the gated thread. The notification assigns
nothing and no bot answers a gate in the person's place; the gated thread
continues on its own once the person lifts the gate. When the gate's own
surface already buzzed the person (an approval card's banner does), no second
notification is sent: a person is never buzzed twice for one gate.

`raise_escalation` takes one `reason` line and answers with what to do:
say plainly that the work stopped at this gate and why, end the turn and
wait; do not retry the gated work until the person lifts the gate. The
flag does not interrupt the turn. It is not for failures (those report
themselves), not for a credential or sign-in (`request_credential` and
`request_sign_in` resume the bot), and not for a question the bot could ask
by ending its turn on it.

Limits, so a bot that keeps parking is not a storm: after three
escalations on one thread in an hour the thread is muted until the hour
passes — a fourth `raise_escalation` is refused with that reason. Group-room
turns and room posts never raise escalations: a room's question stays in the
room. A `NEEDS INPUT:` question in a thread a teammate assigned goes to that
assigner, which the runtime already tells, not to the person.
