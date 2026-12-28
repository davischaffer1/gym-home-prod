export function localDay(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}
export function offset(date: Date, days: number) {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + days,
    12
  );
}
export function streak(timestamps: number[], today = new Date()) {
  const days = new Set(timestamps.map((t) => localDay(new Date(t))));
  let cursor = days.has(localDay(today)) ? today : offset(today, -1);
  let count = 0;
  while (days.has(localDay(cursor))) {
    count++;
    cursor = offset(cursor, -1);
  }
  return count;
}
export const dayMonth = (d: Date) =>
  d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' });
