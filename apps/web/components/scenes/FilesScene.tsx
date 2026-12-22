"use client";

import type { ReactNode } from "react";
import { AppBubble, AppFileThumb, type AppFileKind } from "../app/AppUi";
import { Pal } from "../Pal";
import { part, useScene } from "../useScene";

const VENUES = [
  ["Quinta do Vale", "Sintra", "18", "€165"],
  ["Casa da Ribeira", "Cascais", "22", "€190"],
  ["Monte Alto", "Arrábida", "16", "€140"],
  ["Casa do Lago", "Sintra", "20", "€175"],
];

const FILES: Array<{ kind: AppFileKind; name: string; ask: string; answer: string; page: ReactNode }> = [
  {
    kind: "sheet",
    name: "offsite-venues.xlsx",
    ask: "Which venue is cheapest?",
    answer: "Monte Alto, €140 a night.",
    page: (
      <table>
        <thead>
          <tr>
            <th>Venue</th>
            <th>Town</th>
            <th>Rooms</th>
            <th>Night</th>
          </tr>
        </thead>
        <tbody>
          {VENUES.map((row) => (
            <tr className={row[0] === "Monte Alto" ? "found" : undefined} key={row[0]}>
              {row.map((cell) => (
                <td key={cell}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    ),
  },
  {
    kind: "pdf",
    name: "office-lease.pdf",
    ask: "When does our lease renew?",
    answer: "On 18 January.",
    page: (
      <>
        <h4>Office lease</h4>
        <p>The tenant rents the second floor, with four desks and one meeting room.</p>
        <p>
          The term is twelve months. <mark className="found">It renews on 18 January</mark> unless either side gives thirty days' notice.
        </p>
        <p>Rent is due on the first day of each month. The deposit is two months' rent, returned when the keys are.</p>
      </>
    ),
  },
  {
    kind: "document",
    name: "offsite-invite.docx",
    ask: "Make the opening warmer.",
    answer: "Done.",
    page: (
      <>
        <h4>Team offsite</h4>
        <p className="reworded">
          <span>Attendance is requested.</span>
          <mark className="found">We'd love to have you with us!</mark>
        </p>
        <p>We meet on Thursday 4 March at Monte Alto, fifty minutes from the airport.</p>
        <p>Bring walking shoes. Dinner is on the terrace, and Friday morning is free for a swim before we head back.</p>
      </>
    ),
  },
];

const PHASES = [1300, 2600, 420];
const ASKED = 0;
const ANSWERED = 1;
const LEAVING = 2;
const BEATS = FILES.flatMap(() => PHASES);

/** Three files take turns on top of the pile. Each gets a question, and the answer lights up on its page. */
export function FilesScene() {
  const { ref, step } = useScene<HTMLDivElement>(BEATS, ANSWERED);
  const top = Math.floor(step / PHASES.length);
  const phase = step % PHASES.length;
  return (
    <div className="files" ref={ref} aria-hidden="true">
      {FILES.map((file, index) => {
        const place = (index - top + FILES.length) % FILES.length;
        const current = place === 0;
        return (
          <div className="files-turn" key={file.name}>
            <div className={part("beat files-ask", current && phase !== LEAVING)}>
              <AppBubble mine>{file.ask}</AppBubble>
            </div>
            <div className={part("say files-answer", current && phase === ANSWERED)}>{file.answer}</div>
            <div className={`files-page at-${current && phase === LEAVING ? "away" : place}${current && phase !== ASKED ? " answered" : ""}`}>
              <span className="files-name">
                <AppFileThumb kind={file.kind} height={26} />
                {file.name}
              </span>
              {file.page}
            </div>
          </div>
        );
      })}
      <Pal
        name="researcher"
        pose={{
          lookX: phase === ASKED ? 0.9 : 0.3,
          lookY: phase === ASKED ? -0.6 : 0.9,
          tilt: phase === LEAVING ? 10 : 0,
          mood: phase === ANSWERED ? "happy" : "awake",
        }}
      />
    </div>
  );
}
