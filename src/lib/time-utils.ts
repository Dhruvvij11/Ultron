export interface LocalDateTimeContext {
  timeZone: string;
  humanLocal: string;
  localIsoWithOffset: string;
}

export function resolveValidTimeZone(timeZone?: string): string {
  const candidate = timeZone?.trim() || "Asia/Kolkata";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: candidate });
    return candidate;
  } catch {
    return "Asia/Kolkata";
  }
}

export function formatLocalDateTimeContext(
  requestedTimeZone?: string,
  date = new Date()
): LocalDateTimeContext {
  const timeZone = resolveValidTimeZone(requestedTimeZone);

  const humanLocal = new Intl.DateTimeFormat("en-IN", {
    timeZone,
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
    timeZoneName: "short",
  }).format(date);

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    timeZoneName: "longOffset",
  }).formatToParts(date);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value || "";

  const tzPart = get("timeZoneName"); // e.g. "GMT+05:30" or "GMT"
  const offsetMatch = tzPart.match(/GMT([+-]\d{2}:\d{2})/);
  const offset = offsetMatch ? offsetMatch[1] : "+00:00";

  const localIsoWithOffset = `${get("year")}-${get("month")}-${get("day")}T${get(
    "hour"
  )}:${get("minute")}:${get("second")}${offset}`;

  return {
    timeZone,
    humanLocal,
    localIsoWithOffset,
  };
}
