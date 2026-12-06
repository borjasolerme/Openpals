import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { RoutineRunCardData } from "../../shared/routine-run";
import type { Message } from "@/state/store-types";
import { RoutineRunCard, RoutineRunList } from "./RoutineRunCard";

function message(
  status: RoutineRunCardData["status"],
  patch: Partial<RoutineRunCardData> = {},
): Message {
  return {
    id: "routine-run-card",
    role: "bot",
    kind: "routine.run",
    at: 1,
    text: "Morning brief routine update",
    routineRun: {
      runId: "run-1",
      routineId: "routine-1",
      routineName: "Morning brief",
      status,
      executionThreadId: "execution-thread",
      ...patch,
    },
  };
}

describe("RoutineRunCard", () => {
  it("dates the receipt by its scheduled occurrence, with a legacy message-time fallback", () => {
    const at = Date.UTC(2026, 8, 9, 9);
    const dated = renderToStaticMarkup(createElement(RoutineRunCard, { message: message("completed", { scheduledFor: at }) }));
    expect(dated).toContain(`dateTime="${new Date(at).toISOString()}"`);
    const legacy = renderToStaticMarkup(createElement(RoutineRunCard, { message: message("completed") }));
    expect(legacy).toContain('dateTime="1970-01-01T00:00:00.001Z"');
  });
  it("shows a compact completion receipt with no way into the run's own thread", () => {
    const markup = renderToStaticMarkup(createElement(RoutineRunCard, {
      message: message("completed", { summary: "The brief is ready with three follow-ups." }),
    }));

    expect(markup).toContain("Morning brief");
    expect(markup).toContain("Completed");
    expect(markup).toContain("The brief is ready with three follow-ups.");
    expect(markup).not.toContain("Open run");
    expect(markup).toContain('aria-label="Morning brief routine run: Completed"');
  });

  it("keeps a long dated report available behind a collapsed disclosure", () => {
    const summary = `The brief is ready. ${"Detailed result. ".repeat(25)}\nFinal follow-up.`;
    const markup = renderToStaticMarkup(createElement(RoutineRunCard, {
      message: message("completed", { summary }),
    }));

    expect(markup).toContain("Show report");
    expect(markup).toContain(summary);
    expect(markup).toContain("<details ");
    expect(markup).not.toContain("<details open");
  });

  it("keeps a terminal team-goal outcome distinct from scheduler completion", () => {
    const markup = renderToStaticMarkup(createElement(RoutineRunCard, {
      message: message("completed", { goalStatus: "blocked", summary: "The team needs a missing credential." }),
    }));

    expect(markup).toContain("Blocked");
    expect(markup).not.toContain(">Completed<");
    expect(markup).toContain("The team needs a missing credential.");
  });

  it("labels a queued run held behind a busy target as deferred", () => {
    const markup = renderToStaticMarkup(createElement(RoutineRunCard, {
      message: message("queued", { deferredAt: Date.UTC(2026, 8, 14, 12) }),
    }));

    expect(markup).toContain("Deferred: target busy");
    expect(markup).not.toContain("Queued");
    expect(markup).toContain('aria-label="Morning brief routine run: Deferred: target busy"');
  });

  it("keeps the plain queued label when no deferral was recorded", () => {
    const markup = renderToStaticMarkup(createElement(RoutineRunCard, { message: message("queued") }));

    expect(markup).toContain("Queued");
    expect(markup).not.toContain("Deferred: target busy");
  });

  it("does not describe delegated work as a question or approval", () => {
    const markup = renderToStaticMarkup(createElement(RoutineRunCard, {
      message: message("waiting", { summary: "Waiting for work it handed on to finish." }),
    }));

    expect(markup).toContain("Waiting for work it handed on to finish.");
    expect(markup).not.toContain("Needs your input");
    expect(markup).not.toContain("Review");
  });

  it("says when a team goal needs the person's input", () => {
    const markup = renderToStaticMarkup(createElement(RoutineRunCard, {
      message: message("waiting", { goalStatus: "needs-input", summary: "Which region should I use?" }),
    }));
    expect(markup).toContain("Needs your input");
  });

  it("shows a concise error without dumping a verbose run log into chat", () => {
    const verbose = `Provider failed ${"trace-line ".repeat(100)}`;
    const markup = renderToStaticMarkup(createElement(RoutineRunCard, {
      message: message("failed", { error: verbose }),
    }));

    expect(markup).toContain("Failed");
    expect(markup).toContain("Provider failed");
    expect(markup).toContain("…");
    expect(markup).not.toContain(verbose);
  });

  it("keeps a concise text fallback visible for an incomplete or newer payload", () => {
    const legacy: Message = {
      id: "legacy-run",
      role: "bot",
      kind: "routine.run",
      at: 1,
      text: "Morning brief completed.",
    };

    const markup = renderToStaticMarkup(createElement(RoutineRunCard, { message: legacy }));
    expect(markup).toContain("Morning brief completed.");
  });
});

describe("RoutineRunList", () => {
  const several = [
    { ...message("missed", { error: "This computer was offline." }), id: "first" },
    { ...message("completed", { routineName: "Stock watch", summary: "Nothing changed." }), id: "second" },
    { ...message("running", { routineName: "Board upkeep" }), id: "third" },
  ];

  it("lists several runs as lines of one card, each folded over what happened", () => {
    const markup = renderToStaticMarkup(createElement(RoutineRunList, { runs: several }));

    expect(markup.match(/<section /g)).toHaveLength(1);
    expect(markup.match(/<li/g)).toHaveLength(3);
    expect(markup).toContain('aria-label="Morning brief routine run: Missed"');
    expect(markup).toContain('aria-label="Stock watch routine run: Completed"');
    expect(markup.match(/<details class="group\/run"/g)).toHaveLength(2);
    expect(markup).not.toContain("<details open");
    expect(markup).toContain("This computer was offline.");
  });

  it("marks a failed or missed run with the danger dot and a finished one with the success dot", () => {
    const markup = renderToStaticMarkup(createElement(RoutineRunList, { runs: several }));

    expect(markup).toMatch(/rounded-full bg-danger"><\/span><h3[^>]*>Morning brief/);
    expect(markup).toMatch(/rounded-full bg-success"><\/span><h3[^>]*>Stock watch/);
    expect(markup).toMatch(/animate-spin[^>]*>(?:<path[^>]*><\/path>)*<\/svg><h3[^>]*>Board upkeep/);
  });

  it("anchors every line after the first to its own message, so a jump to it lands on the line", () => {
    const markup = renderToStaticMarkup(createElement(RoutineRunList, { runs: several }));

    expect(markup).not.toContain('data-mid="first"');
    expect(markup).toContain('data-mid="second"');
    expect(markup).toContain('data-mid="third"');
  });

  it("shows one run unfolded", () => {
    const markup = renderToStaticMarkup(createElement(RoutineRunList, { runs: several.slice(0, 1) }));

    expect(markup).not.toContain("<details");
    expect(markup).toContain("This computer was offline.");
  });
});
