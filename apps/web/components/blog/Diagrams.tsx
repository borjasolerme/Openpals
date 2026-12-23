const PLACES = [
  { name: "Cloud", asleep: "Runs", files: "No, a fresh clone" },
  { name: "Claude desktop", asleep: "Catches up later", files: "Yes" },
  { name: "/loop", asleep: "Pauses", files: "Yes" },
  { name: "Openpals", asleep: "Runs on a server", files: "Yes" },
];

export function WhereItRuns() {
  return (
    <figure className="diagram">
      <figcaption>Where does it run?</figcaption>
      <div className="where">
        {PLACES.map((place) => (
          <section key={place.name} className={place.name === "Openpals" ? "where-card ours" : "where-card"}>
            <h3>{place.name}</h3>
            <dl>
              <dt>Mac asleep</dt>
              <dd>{place.asleep}</dd>
              <dt>Can read local files</dt>
              <dd>{place.files}</dd>
            </dl>
          </section>
        ))}
      </div>
    </figure>
  );
}

const CHECKS_PER_DAY = 288;
const WAKE_AT = 171;

export function DayOfChecks() {
  return (
    <figure className="diagram">
      <figcaption>One day of checks every five minutes</figcaption>
      <div
        className="checks"
        role="img"
        aria-label="288 checks in a day. The script finds nothing 287 times and wakes the bot once, at 14:15."
      >
        {Array.from({ length: CHECKS_PER_DAY }, (_, index) => (
          <span key={index} className={index === WAKE_AT ? "wake" : undefined} />
        ))}
      </div>
      <div className="checks-key" aria-hidden="true">
        <span>00:00</span>
        <span>
          <i className="wake" /> Bot wakes up
        </span>
        <span>24:00</span>
      </div>
    </figure>
  );
}
