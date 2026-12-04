# Team incidents: a broken run reaches the person

A bot's run can fail (the engine exits before a result), stall (no activity
for twenty minutes), fail to start (a setting, a missing engine), or a
scheduled routine can fail.

**One automatic retry.** A run that failed outside a group chat is retried
once by Openpals before anyone is told: the thread resumes where it stopped
(same conversation, same files) with a line saying Openpals retried it. Never
retried automatically: a stall the turn watchdog stopped, a run the person
stopped, a refusal or a cap, a run that was itself a retry, and a thread
whose person wrote again after the failure.

**Then the person hears.** When the retry fails too, or the run was not one
to retry, Openpals tells the person directly: a notification ("Ada hit a
problem") carrying a chip that names what broke, linked to the broken thread.
A run that could not start and a failed routine already notified, and are
never announced twice; neither is a failure the person already heard of
another way (a usage limit's own notice).

**Any bot can retry a teammate.** `retry_thread` resumes a teammate's thread
whose last run failed, stalled or could not start, exactly where it stopped;
the teammate gets a line saying who asked and why, with an optional note.
It is refused for a thread that is still running, still shutting down or
waiting for a slot, and for one that has finished a run since it was last
reported (a late report, or a second retry, would redo finished work). The
retried thread keeps its own approval level, and its result stays in that
thread, findable with `list_threads` or `session_search`.

Limits, so a crash loop is one incident and not a storm: a thread may be
retried twice; after five incidents in an hour the thread is muted until the
hour passes. A thread running an assignment another bot is waiting on
(`coordinate_bots`, docs/runtime-contract.md §2) is that bot's to handle — the
failure is reported to it and resumes it — so it raises no incident. Failures
in a group chat are reported to the person without an automatic retry. A
read-and-draft run's failures never become a notification, since its prompt
and reply carry mail and invite text.
