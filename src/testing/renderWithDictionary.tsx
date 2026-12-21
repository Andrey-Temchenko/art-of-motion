import React from 'react';

import {render} from '@testing-library/react';

import {APP_LOCALES, type Locale} from '@/lib/i18n/config';
import type {Dictionary} from '@/lib/i18n/types';

import {DictionaryProvider} from '@/providers/dictionaryProvider';

import en from '@/locales/generated/en.json';
import ru from '@/locales/generated/ru.json';
import uk from '@/locales/generated/uk.json';

const DICTIONARIES: Record<Locale, Dictionary> = {
  [APP_LOCALES.UK]: uk,
  [APP_LOCALES.RU]: ru,
  [APP_LOCALES.EN]: en
};

interface RenderWithDictionaryOptions {
  locale?: Locale;
}

/** For component tests: renders a component with its texts, in English unless a language is named. */
export function renderWithDictionary(ui: React.ReactNode, {locale = APP_LOCALES.EN}: RenderWithDictionaryOptions = {}) {
  return render(ui, {
    // As a wrapper, the provider also stays around what `rerender` is given.
    wrapper: ({children}) => (
      <DictionaryProvider dict={DICTIONARIES[locale]} locale={locale}>
        {children}
      </DictionaryProvider>
    )
  });
}
