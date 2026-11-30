const LOCALE_MAP: Record<string, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  bn: 'bn-IN',
}

export function formatLocalizedDate(isoString: string | undefined, language: string): string {
  if (!isoString) return '—'
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return isoString
  const locale = LOCALE_MAP[language] ?? 'en-IN'
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

export function formatLocalizedNumber(value: number, language: string): string {
  const locale = LOCALE_MAP[language] ?? 'en-IN'
  return new Intl.NumberFormat(locale).format(value)
}
