import type {Locale} from './config';
import {defaultLocale, locales} from './config';

/** The value as a supported locale (a URL param, an action argument), or else the default locale. */
export function toLocale(value: unknown): Locale {
  return locales.includes(value as Locale) ? (value as Locale) : defaultLocale;
}
