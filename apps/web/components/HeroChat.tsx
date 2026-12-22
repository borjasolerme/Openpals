import { Mascot, type MascotName } from "./Mascot";

const BOTS: Array<{ name: string; mascot: MascotName; preview: string; time: string }> = [
  { name: "Planner", mascot: "planner", preview: "Here's your morning brief. Today 10:00…", time: "08:00" },
  { name: "Researcher", mascot: "researcher", preview: "Here are three that fit 30 people…", time: "22:53" },
  { name: "Writer", mascot: "writer", preview: "Here's a first draft. It's 240 words…", time: "21:10" },
  { name: "Developer", mascot: "developer", preview: "Fixed. The test waited for a button…", time: "02:14" },
  { name: "Inbox", mascot: "inbox", preview: "Two things need you today…", time: "17:30" },
  { name: "Travel", mascot: "travel", preview: "The 08:05 from Oriente gets you to…", time: "18:00" },
  { name: "Designer", mascot: "designer", preview: "Three palettes are ready in the…", time: "Mon" },
];

const VENUES = [
  ["Quinta do Vale", "Sintra", "35 min", "€165"],
  ["Casa da Ribeira", "Cascais", "40 min", "€190"],
  ["Monte Alto", "Arrábida", "50 min", "€140"],
];

/** The desktop app, drawn in HTML: the bot list and one chat that plays out as the page loads. */
export function HeroChat() {
  return (
    <div
      className="app-window"
      role="img"
      aria-label="Openpals: a list of bots and a chat where the Researcher answers with a table of venues"
    >
      <aside className="app-sidebar" aria-hidden="true">
        <div className="app-search">Search</div>
        <div className="app-label">Bots</div>
        {BOTS.map((bot) => (
          <div className={bot.name === "Researcher" ? "app-bot selected" : "app-bot"} key={bot.name}>
            <Mascot name={bot.mascot} size={34} />
            <div className="app-bot-text">
              <div className="app-bot-top">
                <strong>{bot.name}</strong>
                <span>{bot.time}</span>
              </div>
              <span className="app-bot-preview">{bot.preview}</span>
            </div>
          </div>
        ))}
      </aside>

      <div className="app-chat" aria-hidden="true">
        <div className="app-chat-head">
          <span className="app-chip">
            <Mascot name="researcher" size={20} />
            Researcher
          </span>
          <span className="app-chip app-model">Claude Sonnet 5</span>
        </div>

        <div className="app-messages">
          <div className="bubble-user play" style={{ animationDelay: "0.5s" }}>
            Find three venues for a 30-person offsite near Lisbon in March.
          </div>
          <div className="typing play-out" style={{ animationDelay: "1.2s" }}>
            <i />
            <i />
            <i />
          </div>
          <div className="bot-reply play" style={{ animationDelay: "2.6s" }}>
            <p>Here are three that fit 30 people and have a meeting room:</p>
            <table>
              <thead>
                <tr>
                  <th>Venue</th>
                  <th>Town</th>
                  <th>From the airport</th>
                  <th>Per night</th>
                </tr>
              </thead>
              <tbody>
                {VENUES.map((row, index) => (
                  <tr className="play" style={{ animationDelay: `${2.9 + index * 0.18}s` }} key={row[0]}>
                    {row.map((cell) => (
                      <td key={cell}>{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="play" style={{ animationDelay: "3.6s" }}>
              Quinta do Vale is my pick: closest to the airport, with a kitchen for the team dinner.
            </p>
            <span className="file-link play" style={{ animationDelay: "3.9s" }}>
              offsite-venues.xlsx
            </span>
          </div>
        </div>

        <div className="app-composer">Message Researcher</div>
      </div>
    </div>
  );
}
