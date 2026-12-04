import { appEventScheduleIn } from "../app-event-routines.ts";
import { routineRunVisible, routineVisible, type VisibleSet } from "../bot-visibility.ts";
import type { Phones } from "../host/phones.ts";
import { ownerOrAdmin, type RequestAuth } from "../request-auth.ts";
import { routineModelRefusal, type RoutineModelChecks } from "../routine-input.ts";
import { routineRunsFor } from "../routine-run-window.ts";
import type { Routine, RoutineManager } from "../routines.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface RoutineRouteDeps {
  routines(): RoutineManager | null;
  phones: Pick<Phones, "routineAuthors" | "routineEdited">;
  ownerStartedRoutineRuns: Set<string>;
  routineModelChecks: RoutineModelChecks;
  visibleFor(auth: RequestAuth): VisibleSet;
  hiddenRoutineTarget(body: unknown, visible: VisibleSet): string | null;
}

export function createRoutineRoutes(deps: RoutineRouteDeps): RouteHandler {
  const { phones, ownerStartedRoutineRuns, routineModelChecks, visibleFor, hiddenRoutineTarget } = deps;
  return async ({ req, res, url, path, method, auth, json, readBody }) => {
    const routines = deps.routines(), visible = visibleFor(auth);
    if (path === "/api/routines" && method === "GET") {
      return json(res, 200, {
        routines: routines!.listRoutines().filter((routine) => routineVisible(routine, visible)),
        runs: routineRunsFor((from, to) => routines!.listRuns(from, to), url.searchParams).filter((run) => routineRunVisible(run, visible)),
      });
    }
    const routineBodyRefusal = (body: unknown, existing?: Routine): { status: number; error: string } | null => {
      const hidden = hiddenRoutineTarget(body, visible);
      if (!hidden && !ownerOrAdmin(auth) && appEventScheduleIn(body, existing)) return { status: 403, error: "Only the owner can start an automation from a connected app's events" };
      return hidden ? { status: 404, error: hidden } : routineModelRefusal(body, routineModelChecks, existing);
    };
    if (path === "/api/routines" && method === "POST") {
      const body = await readBody(req);
      const refused = routineBodyRefusal(body); if (refused) return json(res, refused.status, { error: refused.error });
      const routine = routines!.create(body);
      if (ownerOrAdmin(auth)) phones.routineAuthors.record(routine.id, routine);
      return json(res, 201, { routine });
    }
    if (path === "/api/routines/wake" && method === "GET") {
      return json(res, 200, routines!.wakeHold());
    }
    let routineMatch = path.match(/^\/api\/routines\/([\w-]+)\/run$/);
    if (routineMatch && method === "POST") {
      const run = routines!.runNow(routineMatch[1]);
      if (run && ownerOrAdmin(auth)) ownerStartedRoutineRuns.add(run.id);
      return run ? json(res, 201, { run }) : json(res, 404, { error: "no such routine" });
    }
    routineMatch = path.match(/^\/api\/routines\/([\w-]+)$/);
    if (routineMatch && method === "PATCH") {
      const body = await readBody(req);
      const refused = routineBodyRefusal(body, routines!.listRoutines().find((candidate) => candidate.id === routineMatch![1])); if (refused) return json(res, refused.status, { error: refused.error });
      const before = routines!.listRoutines().find((candidate) => candidate.id === routineMatch![1]);
      const wasOwners = Boolean(before && phones.routineAuthors.authored(before.id, before));
      const routine = routines!.update(routineMatch![1], body);
      // Anyone else's edit, of any field, makes the routine no longer the owner's phones' until the owner rewrites it.
      if (routine) phones.routineEdited(auth, routine, wasOwners || Boolean(body && typeof body === "object" && "prompt" in body));
      return routine ? json(res, 200, { routine }) : json(res, 404, { error: "no such routine" });
    }
    if (routineMatch && method === "DELETE") {
      const removed = routines!.remove(routineMatch[1]);
      if (removed) phones.routineAuthors.forget(routineMatch[1]);
      return removed ? json(res, 200, { ok: true }) : json(res, 404, { error: "no such routine" });
    }
    if (path === "/api/routine-runs/seen-all" && method === "POST") {
      return json(res, 200, { runs: routines!.markAllSeen((run) => routineVisible(run, visible)) });
    }
    const runMatch = path.match(/^\/api\/routine-runs\/([\w-]+)\/(cancel|seen)$/);
    if (runMatch && method === "POST") {
      const run = runMatch[2] === "cancel"
        ? await routines!.cancelRun(runMatch[1])
        : routines!.markSeen(runMatch[1]);
      return run ? json(res, 200, { run }) : json(res, 404, { error: "no such active run" });
    }
    return PASS;
  };
}
