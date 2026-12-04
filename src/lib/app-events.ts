// Automations that start when something happens in a connected app, as the Automations page shows and edits them.
import { triggerLabel, type AppEventConfigValue, type AppEventField, type AppEventSchedule, type AppEventTriggerType } from "../../shared/app-events";
import { t } from "@/lib/i18n";
import { api } from "@/state/store";

export type { AppEventField, AppEventSchedule, AppEventTriggerType };

/** Names Composio's slugs do not spell the way people do. */
const APP_NAMES: Record<string, string> = {
  github: "GitHub", gitlab: "GitLab", gmail: "Gmail", googlecalendar: "Google Calendar", googledrive: "Google Drive",
  googlesheets: "Google Sheets", googledocs: "Google Docs", hubspot: "HubSpot", posthog: "PostHog", twitter: "X",
};

export function appName(slug: string, known?: string): string {
  if (known?.trim()) return known.trim();
  return APP_NAMES[slug] ?? slug.charAt(0).toUpperCase() + slug.slice(1).replace(/[_-]+/g, " ");
}

export function eventName(schedule: Pick<AppEventSchedule, "trigger" | "toolkit" | "eventName">): string {
  return schedule.eventName || triggerLabel(schedule.trigger, schedule.toolkit);
}

/** "When “Pull request event” happens in GitHub". */
export function appEventWhen(schedule: AppEventSchedule, knownAppName?: string): string {
  return t("automations.event.when", { event: eventName(schedule), app: appName(schedule.toolkit, knownAppName) });
}

const triggerRequests = new Map<string, Promise<AppEventTriggerType[]>>();

/** The events one connected app can report; a failed read is asked again next time. */
export function loadAppTriggers(toolkit: string): Promise<AppEventTriggerType[]> {
  let request = triggerRequests.get(toolkit);
  if (!request) {
    request = api(`/api/app-events/triggers?toolkit=${encodeURIComponent(toolkit)}`).then((response: { triggers?: AppEventTriggerType[] }) => response.triggers ?? []);
    request.catch(() => triggerRequests.delete(toolkit));
    triggerRequests.set(toolkit, request);
  }
  return request;
}

/** The form's text for each field back to the values Composio takes: blank fields left out, numbers and yes/no read. */
export function configFromForm(fields: readonly AppEventField[], values: Record<string, string>): Record<string, AppEventConfigValue> {
  const config: Record<string, AppEventConfigValue> = {};
  for (const field of fields) {
    const raw = (values[field.key] ?? "").trim();
    if (!raw) continue;
    if (field.type === "boolean") config[field.key] = raw === "true";
    else if (field.type === "number") {
      const value = Number(raw);
      if (Number.isFinite(value)) config[field.key] = value;
    } else config[field.key] = raw;
  }
  return config;
}

/** A required field the form still lacks, or null. */
export function missingField(fields: readonly AppEventField[], values: Record<string, string>): AppEventField | null {
  return fields.find((field) => field.required && !(values[field.key] ?? "").trim()) ?? null;
}
