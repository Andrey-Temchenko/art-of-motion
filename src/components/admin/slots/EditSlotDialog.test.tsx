import React from 'react';

import {fireEvent, render, screen, waitFor} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';

import {BOOKING_CANCELLED_BY} from '@/constants/bookingCancelledBy';
import {CLUB_LOCATION} from '@/constants/locations';

import {DictionaryProvider} from '@/providers/dictionaryProvider';

import type {ProcessedAdminSlotDetails} from '@/services/types';

import {editSlotAction} from '@/actions/adminSlots';

import en from '@/locales/generated/en.json';

import {EditSlotDialog} from './EditSlotDialog';

vi.mock('@/actions/adminSlots', () => ({createSlotAction: vi.fn(), editSlotAction: vi.fn()}));

const SLOT: ProcessedAdminSlotDetails = {
  id: '22222222-2222-4222-8222-222222222222',
  location: CLUB_LOCATION.ALPHA,
  start_time: '2026-07-27T15:00:00.000Z',
  end_time: '2026-07-27T16:00:00.000Z',
  kyiv_start: '2026-07-27T18:00',
  duration_minutes: 60,
  max_capacity: 10,
  price: 500,
  cancellation_deadline_hours: 12,
  state: {kind: 'bookable'},
  workout_type_id: '33333333-3333-4333-8333-333333333333',
  workout_title_key: 'mfr',
  bookings_count: 0,
  bookings: [],
  lost_places: []
};

const CANCELLED_BOOKING: ProcessedAdminSlotDetails['bookings'][number] = {
  id: '11111111-1111-4111-8111-111111111111',
  state: {kind: 'cancelled', by: BOOKING_CANCELLED_BY.CLIENT},
  createdAt: '2026-07-20T10:00:00.000Z',
  clientName: 'Test User',
  clientEmail: 'user@test.com',
  isCancellable: false
};

const WARNINGS = [
  /If you change the time, the club or the workout, you must notify the clients manually/,
  /changing the price for a slot with existing bookings/,
  /a new cancellation deadline applies to the existing bookings at once/
];

const START_LABEL = 'Date & Time';

function dialogFor(slot: ProcessedAdminSlotDetails) {
  return (
    <DictionaryProvider dict={en}>
      <EditSlotDialog slot={slot} workoutTypes={[]} locationOptions={[]} />
    </DictionaryProvider>
  );
}

async function openDialog(change: Partial<ProcessedAdminSlotDetails>) {
  const {rerender} = render(dialogFor({...SLOT, ...change}));
  fireEvent.click(screen.getByTestId('edit-slot-btn'));
  await screen.findByTestId('edit-dialog-title');
  return {refreshWith: (fresh: Partial<ProcessedAdminSlotDetails>) => rerender(dialogFor({...SLOT, ...fresh}))};
}

function save() {
  fireEvent.click(screen.getByTestId('slot-form-submit-btn'));
}

describe('EditSlotDialog', () => {
  beforeEach(() => {
    vi.mocked(editSlotAction).mockReset().mockResolvedValue({success: true, data: undefined});
  });

  it("shows the slot's cancellation deadline", async () => {
    await openDialog({});

    expect(screen.getByLabelText('Cancellation Deadline (hours)')).toHaveValue(12);
  });

  it('warns about the time, club and workout, the price and the deadline when somebody holds a place', async () => {
    await openDialog({bookings_count: 1});

    for (const warning of WARNINGS) expect(screen.getByText(warning)).toBeInTheDocument();
  });

  it.each([
    {what: 'the slot has no bookings', bookings: []},
    {what: 'every booking on it is cancelled', bookings: [CANCELLED_BOOKING]}
  ])('warns about nothing when $what', async ({bookings}) => {
    await openDialog({bookings_count: 0, bookings});

    for (const warning of WARNINGS) expect(screen.queryByText(warning)).not.toBeInTheDocument();
  });

  it.each(['bookable', 'full'] as const)('lets the admin change the start of a %s slot', async kind => {
    await openDialog({state: {kind}});

    expect(screen.getByTestId('slot-form-date')).toBeInTheDocument();
    expect(screen.getByTestId('slot-form-hour')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', {name: START_LABEL})).not.toBeInTheDocument();
  });

  it('shows the start of a slot that has started as read-only, says why, and saves the rest', async () => {
    await openDialog({state: {kind: 'started'}});

    const start = screen.getByRole('textbox', {name: START_LABEL});
    expect(start).toHaveValue('27.07.2026 18:00');
    expect(start).toHaveAttribute('readonly');
    expect(start).toHaveAccessibleDescription('The workout has already started, so its start cannot be changed');
    expect(screen.queryByTestId('slot-form-date')).not.toBeInTheDocument();
    expect(screen.queryByTestId('slot-form-hour')).not.toBeInTheDocument();
    expect(screen.queryByTestId('slot-form-minute')).not.toBeInTheDocument();

    fireEvent.change(screen.getByTestId('slot-form-capacity'), {target: {value: '7'}});
    save();

    await waitFor(() =>
      expect(editSlotAction).toHaveBeenCalledWith({
        slotId: SLOT.id,
        slot: expect.objectContaining({kyiv_start: SLOT.kyiv_start, max_capacity: 7})
      })
    );
  });

  it('drops a start picked before the slot started, and keeps the other changes', async () => {
    const {refreshWith} = await openDialog({});
    fireEvent.click(screen.getByTestId('slot-form-date'));
    fireEvent.click(await screen.findByRole('button', {name: /July 31st, 2026/}));
    fireEvent.change(screen.getByTestId('slot-form-capacity'), {target: {value: '7'}});

    // The refusal refreshes the page under the open dialog.
    refreshWith({state: {kind: 'started'}});
    expect(screen.getByRole('textbox', {name: START_LABEL})).toHaveValue('27.07.2026 18:00');
    save();

    await waitFor(() =>
      expect(editSlotAction).toHaveBeenCalledWith({
        slotId: SLOT.id,
        slot: expect.objectContaining({kyiv_start: SLOT.kyiv_start, max_capacity: 7})
      })
    );
  });
});
