import React from 'react';

import {fireEvent, render, screen} from '@testing-library/react';
import {describe, expect, it, vi} from 'vitest';

import {BOOKING_STATUS} from '@/constants/bookingStatus';
import {CLUB_LOCATION} from '@/constants/locations';
import {SLOT_STATUS} from '@/constants/slotStatus';

import {DictionaryProvider} from '@/providers/dictionaryProvider';

import type {ProcessedAdminBooking, ProcessedAdminSlotDetails} from '@/services/types';

import uk from '@/locales/generated/uk.json';

import {EditSlotDialog} from './EditSlotDialog';

vi.mock('@/actions/adminSlots', () => ({createSlotAction: vi.fn(), editSlotAction: vi.fn()}));

const BOOKING: ProcessedAdminBooking = {
  id: '11111111-1111-4111-8111-111111111111',
  status: BOOKING_STATUS.CONFIRMED,
  createdAt: '2026-07-20T10:00:00.000Z',
  clientName: 'Test User',
  clientEmail: 'user@test.com',
  isCancellable: true
};

const DEADLINE_WARNING = /новий дедлайн скасування одразу діятиме для наявних записів/;

async function openDialog(bookings: ProcessedAdminBooking[]) {
  const slot: ProcessedAdminSlotDetails = {
    id: '22222222-2222-4222-8222-222222222222',
    location: CLUB_LOCATION.ALPHA,
    start_time: '2026-07-27T15:00:00.000Z',
    end_time: '2026-07-27T16:00:00.000Z',
    kyiv_start: '2026-07-27T18:00',
    duration_minutes: 60,
    max_capacity: 10,
    price: 500,
    cancellation_deadline_hours: 12,
    status: SLOT_STATUS.SCHEDULED,
    workout_type_id: '33333333-3333-4333-8333-333333333333',
    workout_title_key: 'mfr',
    bookings
  };
  render(
    <DictionaryProvider dict={uk}>
      <EditSlotDialog slot={slot} workoutTypes={[]} locationOptions={[]} />
    </DictionaryProvider>
  );
  fireEvent.click(screen.getByTestId('edit-slot-btn'));
  await screen.findByTestId('edit-dialog-title');
}

describe('EditSlotDialog', () => {
  it("shows the slot's cancellation deadline", async () => {
    await openDialog([]);

    expect(screen.getByLabelText('Дедлайн скасування (годин)')).toHaveValue(12);
  });

  it('warns that a new deadline applies to the bookings the slot has', async () => {
    await openDialog([BOOKING]);

    expect(screen.getByText(DEADLINE_WARNING)).toBeInTheDocument();
  });

  it('does not warn about the deadline when the slot has no bookings', async () => {
    await openDialog([]);

    expect(screen.queryByText(DEADLINE_WARNING)).not.toBeInTheDocument();
  });
});
