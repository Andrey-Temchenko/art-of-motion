import type {NextRequest} from 'next/server';

import {defaultLocale, LOCALE_COOKIE, locales, type Locale} from './config';

/** The language for a request whose address has none: the cookie, then the browser's language, then the default. */
export function detectLocale(request: NextRequest): Locale {
  const cookieLocale = request.cookies.get(LOCALE_COOKIE)?.value as Locale | undefined;
  if (cookieLocale && locales.includes(cookieLocale)) {
    return cookieLocale;
  }

  const acceptLanguage = request.headers.get('accept-language') ?? '';
  const preferred = acceptLanguage.split(',')[0]?.split('-')[0] as Locale | undefined;
  if (preferred && locales.includes(preferred)) {
    return preferred;
  }

  return defaultLocale;
}
