const colomboDateTime = new Intl.DateTimeFormat('en-LK', {
  timeZone: 'Asia/Colombo',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const colomboTime = new Intl.DateTimeFormat('en-LK', {
  timeZone: 'Asia/Colombo',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

export function formatColomboDateTime(iso: string | null) {
  if (!iso) return 'Not available';
  return `${colomboDateTime.format(new Date(iso))} SLST`;
}

export function formatColomboCompact(iso: string | null) {
  if (!iso) return 'Not available';
  return colomboDateTime.format(new Date(iso));
}

export function formatColomboTime(iso: string | null) {
  if (!iso) return 'Not available';
  return `${colomboTime.format(new Date(iso))} SLST`;
}
