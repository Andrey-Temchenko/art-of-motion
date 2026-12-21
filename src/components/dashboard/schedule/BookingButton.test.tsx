import React from 'react';

import {fireEvent, screen, waitFor} from '@testing-library/react';
import {toast} from 'sonner';
import {beforeEach, describe, it, expect, vi} from 'vitest';

import {BOOKING_OUTCOME} from '@/constants/bookingOutcome';

import {bookSlotAction} from '@/actions/clientBookings';

import en from '@/locales/generated/en.json';

import {BookingButton} from './BookingButton';

import {renderWithDictionary} from '@/testing/renderWithDictionary';

vi.mock('@/actions/clientBookings', () => ({bookSlotAction: vi.fn()}));
vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn()
  }
}));

const texts = en.dashboardArea.booking;
const SLOT_ID = '11111111-1111-4111-8111-111111111111';

function book() {
  renderWithDictionary(
    <BookingButton slotId={SLOT_ID} bookability={{kind: 'bookable', pastCancellationDeadline: false}} />
  );
  fireEvent.click(screen.getByRole('button', {name: texts.buttonBookNow}));
}

describe('BookingButton', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('books the slot by its id and confirms the booking', async () => {
    vi.mocked(bookSlotAction).mockResolvedValue({success: true, data: undefined});

    book();

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Slot booked successfully!'));
    expect(bookSlotAction).toHaveBeenCalledWith({slotId: SLOT_ID});
  });

  it.each([
    {code: BOOKING_OUTCOME.SLOT_FULL, text: 'Sorry, this slot just filled up!'},
    {code: BOOKING_OUTCOME.SLOT_NOT_BOOKABLE, text: 'This slot is no longer available for booking'},
    {code: BOOKING_OUTCOME.ALREADY_BOOKED, text: 'You have already booked this slot'},
    {code: 'VALIDATION' as const, text: 'The data was not accepted. Check it and try again'},
    {code: 'UNEXPECTED' as const, text: 'Something went wrong. Please try again later'}
  ])('tells the person why the booking failed with $code', async ({code, text}) => {
    vi.mocked(bookSlotAction).mockResolvedValue({success: false, error: code});

    book();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(text));
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('tells the person something went wrong when the action cannot be reached', async () => {
    vi.mocked(bookSlotAction).mockRejectedValue(new TypeError('Failed to fetch'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    book();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Something went wrong. Please try again later'));
    expect(screen.getByRole('button', {name: texts.buttonBookNow})).toBeEnabled();
  });

  it('offers to book a bookable slot, without a warning before its cancellation deadline', () => {
    renderWithDictionary(
      <BookingButton slotId="1" bookability={{kind: 'bookable', pastCancellationDeadline: false}} />
    );

    expect(screen.getByRole('button', {name: texts.buttonBookNow})).toBeEnabled();
    expect(screen.queryByText(texts.warningPastCancellationDeadline)).not.toBeInTheDocument();
  });

  it('warns that a booking made inside the cancellation deadline cannot be cancelled, and still offers to book', () => {
    renderWithDictionary(<BookingButton slotId="1" bookability={{kind: 'bookable', pastCancellationDeadline: true}} />);

    expect(screen.getByText(texts.warningPastCancellationDeadline)).toBeInTheDocument();
    expect(screen.getByRole('button', {name: texts.buttonBookNow})).toBeEnabled();
  });

  it.each([
    {kind: 'full' as const, label: texts.buttonFull},
    {kind: 'booked_by_you' as const, label: texts.buttonBooked}
  ])('shows a $kind slot as such, and does not offer to book it', ({kind, label}) => {
    renderWithDictionary(<BookingButton slotId="1" bookability={{kind}} />);

    expect(screen.getByRole('button', {name: label})).toBeDisabled();
    expect(screen.queryByText(texts.warningPastCancellationDeadline)).not.toBeInTheDocument();
  });

  it('says that the workout is cancelled, not that booking is closed, and does not offer to book it', () => {
    renderWithDictionary(<BookingButton slotId="1" bookability={{kind: 'cancelled'}} />);

    expect(screen.getByRole('button', {name: 'Workout cancelled'})).toBeDisabled();
    expect(screen.queryByText('Booking closed')).not.toBeInTheDocument();
  });

  it('does not offer to book a slot that cannot be booked', () => {
    renderWithDictionary(<BookingButton slotId="1" bookability={{kind: 'not_bookable'}} />);

    expect(screen.getByRole('button', {name: texts.buttonNotBookable})).toBeDisabled();
  });
});
