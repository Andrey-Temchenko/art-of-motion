'use client';

import type {ReactNode} from 'react';
import React, {createContext, useContext} from 'react';

import type {Locale} from '@/lib/i18n/config';
import type {Dictionary} from '@/lib/i18n/types';

interface DictionaryContextValue {
  dict: Dictionary;
  locale: Locale;
}

interface DictionaryProviderProps extends DictionaryContextValue {
  children: ReactNode;
}

const DictionaryContext = createContext<DictionaryContextValue | null>(null);

/** Gives client components the texts of the page's language, and the language itself. */
export function DictionaryProvider({children, dict, locale}: DictionaryProviderProps) {
  return <DictionaryContext.Provider value={{dict, locale}}>{children}</DictionaryContext.Provider>;
}

export function useDictionary(): Dictionary {
  const context = useContext(DictionaryContext);
  if (!context) {
    throw new Error('useDictionary must be used within a DictionaryProvider');
  }
  return context.dict;
}

export function useLocale(): Locale {
  const context = useContext(DictionaryContext);
  if (!context) {
    throw new Error('useLocale must be used within a DictionaryProvider');
  }
  return context.locale;
}
