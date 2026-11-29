import { formatMoney } from '@/lib/money';

export { formatMoney };

/** Today's calendar date in Sri Lanka ("2026-11-29"), independent of the server time zone. */
export function colomboToday(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Adds whole days to a "YYYY-MM-DD" calendar date without any time-zone conversion. */
export function addCalendarDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// en-GB gives a stable day-first order across Node and browser ICU builds.
const colomboInstant = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Colombo',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/**
 * Statement booking dates are calendar dates ("2026-11-01"), not instants: they are
 * formatted from their parts ("1 Nov 2026") with no time-zone conversion, identically
 * on the server and in the browser.
 */
export function formatCalendarDate(value: string | null) {
  if (!value) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value;
  return `${Number(match[3])} ${MONTHS[Number(match[2]) - 1]} ${match[1]}`;
}

/** Instants (import and review times) are stored in UTC and shown in Sri Lanka time. */
export function formatColomboInstant(iso: string | null) {
  if (!iso) return '—';
  return `${colomboInstant.format(new Date(iso))} SLST`;
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}
