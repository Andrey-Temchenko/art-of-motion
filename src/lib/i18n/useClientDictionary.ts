'use client';

import {useParams} from 'next/navigation';

import {APP_LOCALES, type Locale} from '@/lib/i18n/config';
import {toLocale} from '@/lib/i18n/toLocale';
import type {Dictionary} from '@/lib/i18n/types';

import en from '@/locales/generated/en.json';
import ru from '@/locales/generated/ru.json';
import uk from '@/locales/generated/uk.json';

const dicts: Record<Locale, Dictionary> = {
  [APP_LOCALES.UK]: uk as Dictionary,
  [APP_LOCALES.RU]: ru as Dictionary,
  [APP_LOCALES.EN]: en as Dictionary
};

export function useClientDictionary() {
  const params = useParams<{locale: string}>();

  const locale = toLocale(params?.locale);

  return {
    dict: dicts[locale],
    locale
  };
}
