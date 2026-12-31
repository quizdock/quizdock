import i18next from 'i18next';

const UNITS = ['byte', 'kilobyte', 'megabyte', 'gigabyte', 'terabyte'] as const;

/** A size for people: `2.4 MB`, `870 kB`, in the interface's language. */
export function formatBytes(bytes: number, locale: string): string {
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < UNITS.length - 1) {
    value /= 1000;
    unit++;
  }
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: UNITS[unit],
    // "608B" rather than "608 byte": the short form of a byte is the whole word in some languages.
    unitDisplay: unit === 0 ? 'narrow' : 'short',
    maximumFractionDigits: value < 10 && unit > 0 ? 1 : 0,
  }).format(value);
}

/**
 * Seconds as the language writes them (`12 s`, `12 Sek.`, `12秒`, `12 с`): the unit is never a
 * string of ours. `digits` fixes the decimals (`1.0 s`); otherwise whole seconds stay whole.
 */
export function formatSeconds(
  seconds: number,
  locale: string = i18next.language,
  digits?: number,
): string {
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: 'second',
    unitDisplay: 'short',
    ...(digits === undefined
      ? { maximumFractionDigits: 1 }
      : { minimumFractionDigits: digits, maximumFractionDigits: digits }),
  }).format(seconds);
}

/** A length as minutes and seconds (`3 min 05 s`), or seconds alone under a minute. */
export function formatMinutesSeconds(total: number, locale: string = i18next.language): string {
  const m = Math.floor(total / 60);
  const r = Math.round(total % 60);
  if (!m) return formatSeconds(r, locale);
  const minutes = new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: 'minute',
    unitDisplay: 'short',
  }).format(m);
  const seconds = new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: 'second',
    unitDisplay: 'short',
    minimumIntegerDigits: 2,
  }).format(r);
  return `${minutes} ${seconds}`;
}

/** A choice between items as the language writes it: `Paris, Lyon, or Nice`, `Paris, Lyon ou Nice`. */
export function formatOr(items: readonly string[], locale: string = i18next.language): string {
  return new Intl.ListFormat(locale, { type: 'disjunction' }).format(items);
}

/** Things together, in words: `pictures, sounds and explanations`. */
export function formatAnd(items: readonly string[], locale: string = i18next.language): string {
  return new Intl.ListFormat(locale, { type: 'conjunction' }).format(items);
}

/** Things one after the other, with no word between the last two: `a, b, c`. */
export function formatEach(items: readonly string[], locale: string = i18next.language): string {
  return new Intl.ListFormat(locale, { type: 'unit' }).format(items);
}

/** How long ago, in words: `23 minutes ago`, `yesterday`. */
export function formatAgo(iso: string, locale: string, now = Date.now()): string {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  const steps: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ['day', 86_400],
    ['hour', 3_600],
    ['minute', 60],
  ];
  const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  for (const [unit, size] of steps) {
    if (Math.abs(seconds) >= size) return format.format(Math.round(seconds / size), unit);
  }
  return format.format(seconds, 'second');
}

/** A number, its decimals marked as the language does. */
export function formatNumber(value: number, locale: string = i18next.language): string {
  return new Intl.NumberFormat(locale).format(value);
}

/** A share (0..1) as a whole percentage, as the language writes it (`45 %`, `45%`, `%45`). */
export function formatPercent(share: number, locale: string = i18next.language): string {
  return new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }).format(
    share,
  );
}

/** A date, or a time, in the instance's language rather than the browser's. */
export function formatDate(at: string | number | Date, locale: string = i18next.language): string {
  return new Date(at).toLocaleDateString(locale);
}
export function formatTime(at: string | number | Date, locale: string = i18next.language): string {
  return new Date(at).toLocaleTimeString(locale);
}
