import {describe, expect, it} from 'vitest';

import {CLUB_LOCATION} from '@/constants/locations';

import {formatBookingCancelledMessage, formatBookingCreatedMessage} from './messages';

describe('formatBookingCreatedMessage', () => {
  it('says in Russian who booked which workout, when and at which club, with the phone of the client', () => {
    const message = formatBookingCreatedMessage({
      clientName: 'Alice',
      clientPhone: '+380501234567',
      workout: 'stretching',
      club: CLUB_LOCATION.ALPHA,
      startTime: '2026-07-29T15:00:00Z'
    });

    expect(message.split('\n')).toEqual([
      '🟢 <b>Новая запись</b>',
      '',
      '<b>Растяжка</b>',
      '',
      '📅 29.07.2026 18:00',
      '📍 ALFA Elit Fitness',
      '',
      '👤 Alice (+380501234567)'
    ]);
  });

  it('gives only the name of a client without a phone', () => {
    const message = formatBookingCreatedMessage({
      clientName: 'Bob',
      clientPhone: null,
      workout: 'balance_board',
      club: CLUB_LOCATION.TOP_GUN,
      startTime: '2026-07-29T15:00:00Z'
    });

    expect(message.split('\n').at(-1)).toBe('👤 Bob');
  });

  it('escapes the name and the phone, so that Telegram shows them as they were typed', () => {
    const message = formatBookingCreatedMessage({
      clientName: 'Anna <3 & Co',
      clientPhone: '<b>050</b> & 067',
      workout: 'stretching',
      club: CLUB_LOCATION.ALPHA,
      startTime: '2026-07-29T15:00:00Z'
    });

    expect(message.split('\n').at(-1)).toBe('👤 Anna &lt;3 &amp; Co (&lt;b&gt;050&lt;/b&gt; &amp; 067)');
  });
});

describe('formatBookingCancelledMessage', () => {
  it('says in Russian who cancelled which workout, when and at which club', () => {
    const message = formatBookingCancelledMessage({
      clientName: 'Alice',
      workout: 'gym',
      club: CLUB_LOCATION.TOP_GUN,
      startTime: '2026-07-29T15:00:00Z'
    });

    expect(message.split('\n')).toEqual([
      '🔴 <b>Отмена записи</b>',
      '',
      '<b>Тренажерный зал</b>',
      '',
      '📅 29.07.2026 18:00',
      '📍 TOP GUN Fitness Club',
      '',
      '👤 Alice'
    ]);
  });

  it('escapes the name, so that Telegram shows it as it was typed', () => {
    const message = formatBookingCancelledMessage({
      clientName: 'Anna <3 & Co',
      workout: 'gym',
      club: CLUB_LOCATION.TOP_GUN,
      startTime: '2026-07-29T15:00:00Z'
    });

    expect(message.split('\n').at(-1)).toBe('👤 Anna &lt;3 &amp; Co');
  });
});
