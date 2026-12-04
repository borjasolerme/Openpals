import type { WireGroup } from "../../shared/wire.ts";
import type { CalendarCall, CalendarCallManager } from "../calendar-calls.ts";
import type { GroupRecord, Store } from "../store.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface CalendarCallRouteDeps {
  store: Pick<Store, "messagesFor">;
  calendarCalls(): CalendarCallManager | null;
  calendarAudienceConflict(body: unknown): string | null;
  ensureCalendarCallRoom(call: CalendarCall): GroupRecord;
  publicGroupState(record: GroupRecord): WireGroup;
}

export function createCalendarCallRoutes(deps: CalendarCallRouteDeps): RouteHandler {
  const { store, calendarAudienceConflict, ensureCalendarCallRoom, publicGroupState } = deps;
  return async ({ req, res, path, method, json, readBody }) => {
    const calendarCalls = deps.calendarCalls();
    if (path === "/api/calendar-calls" && method === "GET") {
      return json(res, 200, { calls: calendarCalls!.list() });
    }
    if (path === "/api/calendar-calls" && method === "POST") {
      try {
        const body = await readBody(req);
        const conflict = calendarAudienceConflict(body);
        if (conflict) return json(res, 400, { error: conflict });
        return json(res, 201, { call: calendarCalls!.create(body) });
      } catch (error) {
        throw Object.assign(error instanceof Error ? error : new Error(String(error)), { status: 400 });
      }
    }
    const calendarCallRoomMatch = path.match(/^\/api\/calendar-calls\/([\w-]+)\/room$/);
    if (calendarCallRoomMatch && method === "POST") {
      const call = calendarCalls!.get(calendarCallRoomMatch[1]);
      if (!call) return json(res, 404, { error: "no such scheduled call" });
      if (call.botIds.length < 2) {
        return json(res, 400, { error: "single-bot events open that bot's chat directly" });
      }
      const group = ensureCalendarCallRoom(call);
      return json(res, 200, { group: { ...publicGroupState(group), messages: store.messagesFor(group.threadId) } });
    }
    const calendarCallMatch = path.match(/^\/api\/calendar-calls\/([\w-]+)$/);
    if (calendarCallMatch && method === "PATCH") {
      if (!calendarCalls!.get(calendarCallMatch[1])) return json(res, 404, { error: "no such scheduled call" });
      try {
        const body = await readBody(req);
        const conflict = calendarAudienceConflict(body);
        if (conflict) return json(res, 400, { error: conflict });
        return json(res, 200, { call: calendarCalls!.update(calendarCallMatch[1], body) });
      } catch (error) {
        throw Object.assign(error instanceof Error ? error : new Error(String(error)), { status: 400 });
      }
    }
    if (calendarCallMatch && method === "DELETE") {
      return calendarCalls!.remove(calendarCallMatch[1])
        ? json(res, 200, { ok: true })
        : json(res, 404, { error: "no such scheduled call" });
    }
    return PASS;
  };
}
