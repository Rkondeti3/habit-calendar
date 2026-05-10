export function todayKey(date = new Date()) {
  return toDateKey(date);
}

export function toDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function addDays(dateKey: string, days: number) {
  const date = parseDateKey(dateKey);
  date.setDate(date.getDate() + days);
  return toDateKey(date);
}

export function parseDateKey(dateKey: string) {
  const [year = "1970", month = "1", day = "1"] = dateKey.split("-");
  return new Date(Number(year), Number(month) - 1, Number(day), 0, 0, 0, 0);
}

export function combineDateAndTime(dateKey: string, timeOfDay: string) {
  const [hour = "8", minute = "0"] = timeOfDay.split(":");
  const date = parseDateKey(dateKey);
  date.setHours(Number(hour), Number(minute), 0, 0);
  return date.toISOString();
}

export function formatDateTime(iso: string, timeOnly = false) {
  const date = new Date(iso);
  const time = date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (timeOnly) {
    return time;
  }
  return `${toDateKey(date)} ${time}`;
}

export function isSameLocalDay(iso: string, dateKey: string) {
  return toDateKey(new Date(iso)) === dateKey;
}

export function daysBetween(startDateKey: string, endDateKey: string) {
  const start = parseDateKey(startDateKey).getTime();
  const end = parseDateKey(endDateKey).getTime();
  return Math.round((end - start) / 86400000);
}
