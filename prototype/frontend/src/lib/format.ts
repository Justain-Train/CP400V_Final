// Money and time formatters. Money is CAD, times are shown in Toronto time whatever the device's zone.
const TZ = "America/Toronto";

const money = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });
const timeFmt = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
const timePartsFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ,
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});
const dayFmt = new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "short", day: "numeric" });
const dayKeyFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });

/** 1299 -> "$12.99" */
export function formatMoney(cents: number): string {
  return money.format(cents / 100);
}

/** ISO timestamp -> "6:31 pm" (Toronto) */
export function formatTime(iso: string | Date): string {
  return timeFmt.format(new Date(iso)).replace(/\s?([AP])M$/i, (_m, p: string) => ` ${p.toLowerCase()}m`);
}

/** Two timestamps -> "7:05–7:15 pm", or "11:50 am–12:05 pm" when the halves differ */
export function formatTimeRange(fromIso: string, toIso: string): string {
  const a = timePartsFmt.formatToParts(new Date(fromIso));
  const b = timePartsFmt.formatToParts(new Date(toIso));
  const hm = (p: Intl.DateTimeFormatPart[]) =>
    `${p.find((x) => x.type === "hour")?.value}:${p.find((x) => x.type === "minute")?.value}`;
  const half = (p: Intl.DateTimeFormatPart[]) => (p.find((x) => x.type === "dayPeriod")?.value ?? "").toLowerCase();
  return half(a) === half(b) ? `${hm(a)}–${hm(b)} ${half(b)}` : `${hm(a)} ${half(a)}–${hm(b)} ${half(b)}`;
}

/** ISO -> "Dec 10, 6:31 pm", or just "6:31 pm" when it is today in Toronto */
export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  const sameDay = dayKeyFmt.format(d) === dayKeyFmt.format(new Date());
  return sameDay ? formatTime(d) : `${dayFmt.format(d)}, ${formatTime(d)}`;
}

/** 25, 35 -> "25–35 min" */
export function formatEta(minMinutes: number, maxMinutes: number): string {
  return `${minMinutes}–${maxMinutes} min`;
}

/** Order UUID -> short reference shown to people, e.g. "A21F" */
export function shortOrderId(id: string): string {
  return id.replace(/-/g, "").slice(0, 4).toUpperCase();
}

/** 1 -> "1 item", 3 -> "3 items" */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}
