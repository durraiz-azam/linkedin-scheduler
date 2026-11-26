export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + days));
  const y = next.getUTCFullYear();
  const m = String(next.getUTCMonth() + 1).padStart(2, "0");
  const d = String(next.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function todayInZone(timeZone: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function zoneOffset(instant: Date, timeZone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(instant)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );
  let hour = Number(parts.hour);
  if (hour === 24) hour = 0;
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    hour,
    Number(parts.minute),
    Number(parts.second),
  );
  return asUtc - instant.getTime();
}

export function zonedTimeToUtc(
  date: string,
  hour: number,
  minute: number,
  timeZone: string,
): Date {
  const [year, month, day] = date.split("-").map(Number);
  const guess = new Date(Date.UTC(year, month - 1, day, hour, minute, 0));
  const corrected = new Date(guess.getTime() - zoneOffset(guess, timeZone));
  return new Date(guess.getTime() - zoneOffset(corrected, timeZone));
}

export function assertTimeZone(timeZone: string): string {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone }).format(new Date());
    return timeZone;
  } catch {
    throw new Error("Choose a valid timezone");
  }
}

export function cadence(count: number, days: number): string {
  if (count <= 0) return "Add photos to build the run";
  if (count === 1) return "The single post goes out on the start date";
  if (count <= days) {
    const gap = (days - 1) / (count - 1);
    if (gap < 1.25) return "One post a day";
    const rounded = Math.max(2, Math.round(gap));
    return `About one post every ${rounded} days`;
  }
  const perDay = count / Math.max(days, 1);
  const label = perDay >= 10 ? String(Math.round(perDay)) : perDay.toFixed(1);
  return `About ${label} posts a day`;
}

export function planDates(
  count: number,
  days: number,
  startDate: string,
  hour: number,
  timeZone: string,
): Date[] {
  if (count <= 0) return [];
  const span = Math.min(Math.max(Math.floor(days), 1), 3660);
  const groups: number[][] = Array.from({ length: span }, () => []);

  if (count <= span) {
    for (let i = 0; i < count; i += 1) {
      const day = count === 1 ? 0 : Math.round((i * (span - 1)) / (count - 1));
      groups[day].push(i);
    }
  } else {
    const base = Math.floor(count / span);
    let extra = count % span;
    let index = 0;
    for (let day = 0; day < span; day += 1) {
      const amount = base + (extra > 0 ? 1 : 0);
      if (extra > 0) extra -= 1;
      for (let slot = 0; slot < amount; slot += 1) groups[day].push(index++);
    }
  }

  const dates: Date[] = new Array(count);
  groups.forEach((indexes, day) => {
    indexes.forEach((postIndex, slot) => {
      let slotHour = hour;
      let slotMinute = 0;
      if (indexes.length > 1) {
        const step = Math.floor((14 * 60) / (indexes.length - 1));
        const total = hour * 60 + slot * step;
        slotHour = Math.floor(total / 60) % 24;
        slotMinute = total % 60;
      }
      dates[postIndex] = zonedTimeToUtc(addDays(startDate, day), slotHour, slotMinute, timeZone);
    });
  });
  return dates;
}

export function formatWhen(iso: string | null, timeZone: string): string {
  if (!iso) return "Not scheduled";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}
