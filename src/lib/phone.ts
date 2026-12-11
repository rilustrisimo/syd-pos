// Phone numbers in one form: 09XXXXXXXXX. Same rule as syd-shop/lib/phone.ts
// and the database's normalize_ph_phone() (migration 00122), so a number
// typed any way ("+63 945…", "0945-…", "945…") matches the same customer.

export function normalizePhone(raw: string): string {
  const digits = (raw ?? '').replace(/\D/g, '')
  if (digits.startsWith('63') && digits.length === 12) return '0' + digits.slice(2)
  if (digits.length === 10 && digits.startsWith('9')) return '0' + digits
  return digits
}

export const isPhMobile = (raw: string) => /^09\d{9}$/.test(normalizePhone(raw))

/** "09458013640" → "0945 801 3640" */
export function formatPhone(raw: string): string {
  const n = normalizePhone(raw)
  return /^09\d{9}$/.test(n) ? `${n.slice(0, 4)} ${n.slice(4, 7)} ${n.slice(7)}` : raw
}

/**
 * Opens the phone's texting app with the message filled in (fallback when
 * the store phone bridge can't send). Android reads "?body=", iPhone "&body=".
 */
export function smsLink(number: string, message: string): string {
  const n = normalizePhone(number)
  const ios = typeof navigator !== 'undefined' && /iPhone|iPad/.test(navigator.userAgent)
  return `sms:${n}${ios ? '&' : '?'}body=${encodeURIComponent(message)}`
}
