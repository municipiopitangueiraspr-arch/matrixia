// Pitangueiras / PR. Calendário civil sem dependência do fuso do aparelho.
const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
export function municipalMinute(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(+date)) return "";
  const p = Object.fromEntries(
    clock.formatToParts(date).map((x) => [x.type, x.value]),
  );
  return p.year + "-" + p.month + "-" + p.day + "T" + p.hour + ":" + p.minute;
}
export function municipalInstant(value: string) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) return "";
  const nominal = Date.parse(value + ":00Z");
  if (!Number.isFinite(nominal)) return "";
  // Testar deslocamentos reais dos dois lados de uma eventual transição.
  const offsets = new Set(
    [-36, 0, 36].map((h) => {
      const t = nominal + h * 3600000;
      return (
        t - Date.parse(municipalMinute(new Date(t).toISOString()) + ":00Z")
      );
    }),
  );
  const candidates = [...offsets]
    .filter(Number.isFinite)
    .map((offset) => new Date(nominal + offset).toISOString())
    .filter((s) => municipalMinute(s) === value);
  return candidates.length === 1 ? candidates[0].replace(".000Z", "Z") : "";
}
