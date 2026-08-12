export type RelativeTimeLabels = {
  justNow: string;
  minutesAgo: string;
  hoursAgo: string;
  unknown: string;
};

export function formatRelativeTime(
  value: string | Date | null | undefined,
  labels: RelativeTimeLabels,
  locale: string,
): string {
  if (!value) return labels.unknown;

  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return labels.unknown;

  const elapsedMs = Math.max(0, Date.now() - timestamp);
  const minuteMs = 60 * 1000;
  const hourMs = 60 * minuteMs;
  const dayMs = 24 * hourMs;

  if (elapsedMs < minuteMs) return labels.justNow;
  if (elapsedMs < hourMs) {
    return `${Math.floor(elapsedMs / minuteMs)} ${labels.minutesAgo}`;
  }
  if (elapsedMs < dayMs) {
    return `${Math.floor(elapsedMs / hourMs)} ${labels.hoursAgo}`;
  }

  return new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-US', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(timestamp));
}
