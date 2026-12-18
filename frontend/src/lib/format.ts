const KST_MS = 9 * 3_600_000;

export function kstStamp(ms: number) {
  const iso = new Date(ms + KST_MS).toISOString();
  return { day: iso.slice(0, 10), time: iso.slice(11, 16) };
}

export function shortStamp(ms: number) {
  const { day, time } = kstStamp(ms);
  return `${day.slice(5)} ${time}`;
}
