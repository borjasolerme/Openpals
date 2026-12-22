import type { Group } from "@/state/store-types";

export function simpleRoomHeader({ advanced, group, setupPending }: {
  advanced: boolean;
  group: Pick<Group, "dm">;
  setupPending: boolean;
}): boolean {
  return !advanced && !group.dm && !setupPending;
}
