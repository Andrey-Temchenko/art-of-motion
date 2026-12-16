import type {Locale} from 'date-fns';
import {formatInTimeZone} from 'date-fns-tz';

import {KYIV_TIMEZONE} from './kyivTime';

/**
 * Formats a given date (UTC or local) directly into a string representation in Kyiv timezone.
 * @param date The date to format
 * @param formatStr The date-fns format string (e.g. "HH:mm")
 * @param options Additional date-fns options (like locale)
 * @returns The formatted string
 */
export function formatKyivTime(date: Date | string | number, formatStr: string, options?: {locale?: Locale}): string {
  return formatInTimeZone(date, KYIV_TIMEZONE, formatStr, options);
}
