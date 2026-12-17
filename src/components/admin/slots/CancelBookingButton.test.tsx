import React from 'react';

import {fireEvent, render, screen, waitFor} from '@testing-library/react';
import {toast} from 'sonner';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {BOOKING_OUTCOME} from '@/constants/bookingOutcome';

import {DictionaryProvider} from '@/providers/dictionaryProvider';

import {cancelBookingAction} from '@/actions/adminSlots';

import en from '@/locales/generated/en.json';

import {CancelBookingButton} from './CancelBookingButton';

vi.mock('@/actions/adminSlots', () => ({cancelBookingAction: vi.fn()}));
vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn()
  }
}));

const BOOKING_ID = '22222222-2222-4222-8222-222222222222';

async function cancel() {
  render(
    <DictionaryProvider dict={en}>
      <CancelBookingButton bookingId={BOOKING_ID} />
    </DictionaryProvider>
  );
  fireEvent.click(screen.getByRole('button', {name: 'Cancel'}));
  fireEvent.click(await screen.findByRole('button', {name: 'Yes, cancel'}));
}

describe('CancelBookingButton', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    {outcome: BOOKING_OUTCOME.CANCELLED, text: "The client's booking is cancelled"},
    {outcome: BOOKING_OUTCOME.ALREADY_CANCELLED, text: 'This booking is already cancelled'}
  ])('tells the admin the booking was $outcome, and closes the dialog', async ({outcome, text}) => {
    vi.mocked(cancelBookingAction).mockResolvedValue({success: true, data: outcome});

    await cancel();

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(text));
    expect(cancelBookingAction).toHaveBeenCalledWith({bookingId: BOOKING_ID});
    await waitFor(() => expect(screen.queryByRole('button', {name: 'Yes, cancel'})).not.toBeInTheDocument());
  });

  it.each([
    {code: BOOKING_OUTCOME.STARTED, text: 'The workout has already started, so the booking cannot be cancelled'},
    {code: BOOKING_OUTCOME.NOT_FOUND, text: 'Booking not found'},
    {code: 'VALIDATION' as const, text: 'The data was not accepted. Check it and try again'},
    {code: 'UNEXPECTED' as const, text: 'Something went wrong. Please try again later'}
  ])('tells the admin why the cancellation failed with $code, and keeps the dialog open', async ({code, text}) => {
    vi.mocked(cancelBookingAction).mockResolvedValue({success: false, error: code});

    await cancel();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(text));
    expect(toast.success).not.toHaveBeenCalled();
    expect(await screen.findByRole('button', {name: 'Yes, cancel'})).toBeInTheDocument();
  });

  it('shows the general message when the action cannot be reached', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(cancelBookingAction).mockRejectedValue(new Error('network down'));

    await cancel();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Something went wrong. Please try again later'));
  });
});
