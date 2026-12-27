/** Lets callers of one slow read share it. A caller never gets a read that began before it asked, so it always sees what
 * was saved by then: while one runs, everyone who asks waits for a single next one. */
export function shareReads<Input, Found>(read: (input: Input) => Promise<Found>, keyOf: (input: Input) => string): (input: Input) => Promise<Found> {
  const running = new Map<string, Promise<Found>>(), next = new Map<string, Promise<Found>>();
  const start = (key: string, input: Input): Promise<Found> => {
    const found = read(input);
    running.set(key, found);
    const ended = () => { if (running.get(key) === found) running.delete(key); };
    found.then(ended, ended);
    return found;
  };
  return (input) => {
    const key = keyOf(input), current = running.get(key);
    if (!current) return start(key, input);
    const waiting = next.get(key);
    if (waiting) return waiting;
    const begin = () => { next.delete(key); return start(key, input); };
    const queued = current.then(begin, begin);
    next.set(key, queued);
    return queued;
  };
}
