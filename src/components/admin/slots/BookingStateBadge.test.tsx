import React from 'react';

import {render, screen} from '@testing-library/react';
import {describe, expect, it} from 'vitest';

import {BOOKING_CANCELLED_BY} from '@/constants/bookingCancelledBy';

import type {BookingState} from '@/services/types';

import en from '@/locales/generated/en.json';

import {BookingStateBadge} from './BookingStateBadge';

describe('BookingStateBadge', () => {
  it.each<{state: BookingState; text: string}>([
    {state: {kind: 'confirmed'}, text: 'Confirmed'},
    {state: {kind: 'cancelled', by: BOOKING_CANCELLED_BY.CLIENT}, text: 'Cancelled by the client'},
    {state: {kind: 'cancelled', by: BOOKING_CANCELLED_BY.ADMIN}, text: 'Cancelled by an admin'},
    {state: {kind: 'cancelled', by: BOOKING_CANCELLED_BY.SLOT}, text: 'Cancelled with the slot'}
  ])('says "$text"', ({state, text}) => {
    render(<BookingStateBadge state={state} dict={en} />);

    expect(screen.getByText(text)).toBeInTheDocument();
  });
});
