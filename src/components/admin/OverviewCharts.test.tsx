import React from 'react';

import {screen} from '@testing-library/react';
import {beforeAll, describe, expect, it, vi} from 'vitest';

import {APP_LOCALES} from '@/lib/i18n/config';

import {OverviewCharts} from './OverviewCharts';

import {renderWithDictionary} from '@/testing/renderWithDictionary';

const POPULARITY = [
  {workout: 'stretching', value: 3},
  {workout: 'aerial_yoga', value: 2}
];

describe('OverviewCharts', () => {
  beforeAll(() => {
    // jsdom has no layout: without a size, and an observer to follow it, the chart draws nothing.
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    );
    const size = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 220, 220));
    return () => {
      size.mockRestore();
      vi.unstubAllGlobals();
    };
  });

  it('names the workouts in the legend, and shows the key of one without a name', () => {
    renderWithDictionary(<OverviewCharts bookingsByDay={[]} workoutTypePopularity={POPULARITY} />);

    expect(screen.getByText('Stretching')).toBeInTheDocument();
    expect(screen.getByText('aerial_yoga')).toBeInTheDocument();
  });

  it.each([
    {locale: APP_LOCALES.UK, total: 'Усього'},
    {locale: APP_LOCALES.RU, total: 'Всего'},
    {locale: APP_LOCALES.EN, total: 'Total'}
  ])('writes the total of the bookings in the language of the page: $locale', async ({locale, total}) => {
    renderWithDictionary(<OverviewCharts bookingsByDay={[]} workoutTypePopularity={POPULARITY} />, {locale});

    expect(await screen.findByText(total)).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();
  });

  it.each([
    {locale: APP_LOCALES.UK, texts: ['Бронювань ще немає', 'Немає бронювань за вибраний період']},
    {locale: APP_LOCALES.RU, texts: ['Бронирований пока нет', 'Нет бронирований за выбранный период']},
    {locale: APP_LOCALES.EN, texts: ['No booking data yet', 'No booking data for the selected period']}
  ])('says that there are no bookings in the language of the page: $locale', ({locale, texts}) => {
    renderWithDictionary(<OverviewCharts bookingsByDay={[]} workoutTypePopularity={[]} />, {locale});

    for (const text of texts) expect(screen.getByText(text)).toBeInTheDocument();
  });
});
