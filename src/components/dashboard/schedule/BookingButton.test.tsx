import React from 'react';

import {fireEvent, render, screen, waitFor} from '@testing-library/react';
import {toast} from 'sonner';
import {beforeEach, describe, it, expect, vi} from 'vitest';

import {BOOKING_OUTCOME} from '@/constants/bookingOutcome';

import {bookSlotAction} from '@/actions/clientBookings';

import ru from '@/locales/generated/ru.json';

import {BookingButton} from './BookingButton';

// The component reads the locale from the route, as on /ru/dashboard/schedule.
vi.mock('next/navigation', () => ({useParams: () => ({locale: 'ru'})}));
vi.mock('@/actions/clientBookings', () => ({bookSlotAction: vi.fn()}));
vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn()
  }
}));

const texts = ru.dashboardArea.booking;
const SLOT_ID = '11111111-1111-4111-8111-111111111111';

function book() {
  render(<BookingButton slotId={SLOT_ID} bookability={{kind: 'bookable', pastCancellationDeadline: false}} />);
  fireEvent.click(screen.getByRole('button', {name: texts.buttonBookNow}));
}

describe('BookingButton', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('books the slot by its id and confirms the booking', async () => {
    vi.mocked(bookSlotAction).mockResolvedValue({success: true, data: undefined});

    book();

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Тренировка успешно забронирована!'));
    expect(bookSlotAction).toHaveBeenCalledWith({slotId: SLOT_ID});
  });

  it.each([
    {code: BOOKING_OUTCOME.SLOT_FULL, text: 'Извините, эта тренировка только что заполнилась!'},
    {code: BOOKING_OUTCOME.SLOT_NOT_BOOKABLE, text: 'Эта тренировка уже недоступна для бронирования'},
    {code: BOOKING_OUTCOME.ALREADY_BOOKED, text: 'Вы уже забронировали эту тренировку'},
    {code: 'VALIDATION' as const, text: 'Данные не приняты. Проверьте их и попробуйте ещё раз'},
    {code: 'UNEXPECTED' as const, text: 'Что-то пошло не так. Попробуйте позже'}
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

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Что-то пошло не так. Попробуйте позже'));
    expect(screen.getByRole('button', {name: texts.buttonBookNow})).toBeEnabled();
  });

  it('offers to book a bookable slot, without a warning before its cancellation deadline', () => {
    render(<BookingButton slotId="1" bookability={{kind: 'bookable', pastCancellationDeadline: false}} />);

    expect(screen.getByRole('button', {name: texts.buttonBookNow})).toBeEnabled();
    expect(screen.queryByText(texts.warningPastCancellationDeadline)).not.toBeInTheDocument();
  });

  it('warns that a booking made inside the cancellation deadline cannot be cancelled, and still offers to book', () => {
    render(<BookingButton slotId="1" bookability={{kind: 'bookable', pastCancellationDeadline: true}} />);

    expect(screen.getByText(texts.warningPastCancellationDeadline)).toBeInTheDocument();
    expect(screen.getByRole('button', {name: texts.buttonBookNow})).toBeEnabled();
  });

  it.each([
    {kind: 'full' as const, label: texts.buttonFull},
    {kind: 'booked_by_you' as const, label: texts.buttonBooked}
  ])('shows a $kind slot as such, and does not offer to book it', ({kind, label}) => {
    render(<BookingButton slotId="1" bookability={{kind}} />);

    expect(screen.getByRole('button', {name: label})).toBeDisabled();
    expect(screen.queryByText(texts.warningPastCancellationDeadline)).not.toBeInTheDocument();
  });

  it('does not offer to book a slot that cannot be booked', () => {
    render(<BookingButton slotId="1" bookability={{kind: 'not_bookable'}} />);

    expect(screen.getByRole('button', {name: texts.buttonNotBookable})).toBeDisabled();
  });
});
