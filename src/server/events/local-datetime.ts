const LOCAL_DATETIME_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
const MINUTE_MS = 60_000;

interface LocalParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

function partsInZone(instant: Date, timeZone: string): LocalParts {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const parts = Object.fromEntries(formatter.formatToParts(instant).map((part) => [part.type, part.value]));
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
  };
}

function asUtcMs({ year, month, day, hour, minute }: LocalParts): number {
  return Date.UTC(year, month - 1, day, hour, minute);
}

function zoneOffsetMs(instant: Date, timeZone: string): number {
  const truncated = Math.floor(instant.getTime() / MINUTE_MS) * MINUTE_MS;
  return asUtcMs(partsInZone(new Date(truncated), timeZone)) - truncated;
}

function sameParts(a: LocalParts, b: LocalParts): boolean {
  return a.year === b.year && a.month === b.month && a.day === b.day && a.hour === b.hour && a.minute === b.minute;
}

export function localDateTimeToUtc(value: string, timeZone: string): Date | null {
  const match = LOCAL_DATETIME_PATTERN.exec(value);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const wanted: LocalParts = { year, month, day, hour, minute };
  const wallClockMs = asUtcMs(wanted);

  const firstGuess = wallClockMs - zoneOffsetMs(new Date(wallClockMs), timeZone);
  const instant = new Date(wallClockMs - zoneOffsetMs(new Date(firstGuess), timeZone));
  return sameParts(partsInZone(instant, timeZone), wanted) ? instant : null;
}

export function utcToLocalDateTime(instant: Date, timeZone: string): string {
  const { year, month, day, hour, minute } = partsInZone(instant, timeZone);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${String(year).padStart(4, "0")}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}`;
}

function formatOffset(offsetMs: number): string {
  const sign = offsetMs < 0 ? "-" : "+";
  const totalMinutes = Math.abs(offsetMs) / MINUTE_MS;
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${sign}${pad(Math.floor(totalMinutes / 60))}:${pad(totalMinutes % 60)}`;
}

export function utcToOffsetIso(instant: Date, timeZone: string): string {
  const offsetMs = zoneOffsetMs(instant, timeZone);
  const wallClock = new Date(instant.getTime() + offsetMs).toISOString().slice(0, 19);
  return `${wallClock}${formatOffset(offsetMs)}`;
}
