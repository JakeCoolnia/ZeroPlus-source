/**
 * Hides email addresses and phone numbers in text people paste into public places (GitHub
 * issues, support chats). Dates, times, IP and MAC addresses, versions and speeds are left alone.
 */

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
// International: +61 412 345 678, +1 (813) 300-0182, +447700900123
const INTL_PHONE = /(?<![\w+])\+\d(?:[\s().-]{0,2}\d){6,14}(?![\w])/g;
// Local formats with separators: (555) 123-4567, 0412 345 678, 07700 900123, 813-300-0182
const LOCAL_PHONE = /(?<![\w.:/-])(?:(?:\(\d{2,5}\)\s?|\d{2,5}[\s-])\d{3,4}[\s-]\d{3,4}|0\d{3,4}\s\d{6})(?![\w.:/-])/g;
// Keys whose values are personal whatever they look like.
const PERSONAL_KEY = /^(email|e-mail|phone|phone_number|mobile|login|identifier|user_?name|full_?name|first_?name|last_?name)$/i;

export function redactText(text: string): string {
  return String(text)
    .replace(EMAIL, '[email hidden]')
    .replace(INTL_PHONE, '[phone hidden]')
    .replace(LOCAL_PHONE, '[phone hidden]');
}

/** Copies a value with every string redacted and personal fields (email, phone, …) blanked. */
export function redactValue<T>(value: T): T {
  const walk = (v: unknown, key?: string): unknown => {
    if (key && PERSONAL_KEY.test(key) && v != null && v !== '') return '[hidden]';
    if (typeof v === 'string') return redactText(v);
    if (Array.isArray(v)) return v.map((x) => walk(x));
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)]));
    return v;
  };
  return walk(value) as T;
}
