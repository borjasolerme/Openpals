import type { AppState, Action } from "../store-types";

type ServerStatusAction = Extract<Action, {
  type:
    | "instances" | "configStatus" | "liveCall" | "liveCallLookup" | "profileSaved" | "connected"
    | "dataSheet"
}>;

export function reduceServerStatus(state: AppState, action: ServerStatusAction): AppState {
  switch (action.type) {
    case "instances":
      return { ...state, instances: action.instances };
    case "configStatus":
      return { ...state, config: action.config };
    case "liveCall":
      return { ...state, liveCall: action.call, liveCallVersion: state.liveCallVersion + 1 };
    case "liveCallLookup":
      return action.since === state.liveCallVersion && action.seq > state.liveCallLookupSeq
        ? { ...state, liveCall: action.call, liveCallLookupSeq: action.seq }
        : state;
    case "profileSaved":
      return state.config ? {
        ...state,
        config: { ...state.config, profile: { name: "", email: "", ...state.config.profile, ...action.profile } },
      } : state;
    case "connected":
      return { ...state, connected: action.value };
    case "dataSheet":
      return {
        ...state,
        dataSheets: { ...state.dataSheets, [action.sheet.botId]: action.sheet },
        ...(action.tables ? { dataTables: { ...state.dataTables, [action.sheet.botId]: action.tables } } : {}),
      };
  }
}
