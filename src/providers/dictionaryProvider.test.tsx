import React from 'react';

import {render, screen} from '@testing-library/react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {useDictionary, useLocale} from './dictionaryProvider';

import {renderWithDictionary} from '@/testing/renderWithDictionary';

function Title() {
  return <p>{useDictionary().ui.notFoundTitle}</p>;
}

function Language() {
  return <p>{useLocale()}</p>;
}

describe('dictionaryProvider', () => {
  beforeEach(() => {
    // React reports the errors that these tests expect.
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('gives a component its texts and their language', () => {
    renderWithDictionary(
      <>
        <Title />
        <Language />
      </>,
      {locale: 'ru'}
    );

    expect(screen.getByText('Страница не найдена')).toBeInTheDocument();
    expect(screen.getByText('ru')).toBeInTheDocument();
  });

  it.each([
    ['useDictionary', <Title key="title" />],
    ['useLocale', <Language key="language" />]
  ])('%s names the missing provider', (hook, component) => {
    expect(() => render(component)).toThrow(`${hook} must be used within a DictionaryProvider`);
  });
});
