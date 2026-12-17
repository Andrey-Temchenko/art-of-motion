import React from 'react';

import {fireEvent, render, screen, waitFor} from '@testing-library/react';
import {toast} from 'sonner';
import {beforeEach, describe, it, expect, vi} from 'vitest';

import {BOOKING_CANCELLED_BY} from '@/constants/bookingCancelledBy';
import {BOOKING_OUTCOME} from '@/constants/bookingOutcome';

import {cancelBookingAction} from '@/actions/clientBookings';

import ru from '@/locales/generated/ru.json';

import {MyBookingAction} from './MyBookingAction';

// The component reads the locale from the route, as on /ru/dashboard/my_bookings.
vi.mock('next/navigation', () => ({useParams: () => ({locale: 'ru'})}));
vi.mock('@/actions/clientBookings', () => ({cancelBookingAction: vi.fn()}));
vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn()
  }
}));

const texts = ru.dashboardArea.myBookingsPage;
const BOOKING_ID = '22222222-2222-4222-8222-222222222222';

async function cancel() {
  render(
    <MyBookingAction bookingId={BOOKING_ID} cancelability={{kind: 'cancellable', until: '2026-12-20T08:00:00.000Z'}} />
  );
  fireEvent.click(screen.getByText(texts.cancelButton));
  fireEvent.click(await screen.findByTestId('cancel-dialog-confirm-btn'));
}

describe('MyBookingAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([BOOKING_OUTCOME.CANCELLED, BOOKING_OUTCOME.ALREADY_CANCELLED])(
    'confirms the cancellation the same way when the booking was %s, and closes the dialog',
    async outcome => {
      vi.mocked(cancelBookingAction).mockResolvedValue({success: true, data: outcome});

      await cancel();

      await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Бронь успешно отменена!'));
      expect(cancelBookingAction).toHaveBeenCalledWith({bookingId: BOOKING_ID});
      await waitFor(() => expect(screen.queryByTestId('cancel-dialog-confirm-btn')).not.toBeInTheDocument());
    }
  );

  it.each([
    {code: BOOKING_OUTCOME.PAST_DEADLINE, text: 'Время для отмены этой брони уже прошло'},
    // A started booking is past its deadline as well, and the client is told so.
    {code: BOOKING_OUTCOME.STARTED, text: 'Время для отмены этой брони уже прошло'},
    {code: BOOKING_OUTCOME.NOT_FOUND, text: 'Не найдено. Обновите страницу'},
    {code: 'VALIDATION' as const, text: 'Данные не приняты. Проверьте их и попробуйте ещё раз'},
    {code: 'UNEXPECTED' as const, text: 'Что-то пошло не так. Попробуйте позже'}
  ])('tells the client why the cancellation failed with $code, and keeps the dialog open', async ({code, text}) => {
    vi.mocked(cancelBookingAction).mockResolvedValue({success: false, error: code});

    await cancel();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(text));
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByTestId('cancel-dialog-confirm-btn')).toBeInTheDocument();
  });

  it('shows a cancellable booking with its deadline in Kyiv time, and the cancel button', () => {
    render(<MyBookingAction bookingId="1" cancelability={{kind: 'cancellable', until: '2026-12-20T08:00:00.000Z'}} />);

    expect(screen.getByText('Можно отменить до 20 декабря, 10:00')).toBeInTheDocument();
    expect(screen.getByText(texts.cancelButton)).toBeInTheDocument();
  });

  it('shows a booking past its deadline as no longer cancellable, with the deadline in hours, and no button', () => {
    render(<MyBookingAction bookingId="1" cancelability={{kind: 'past_deadline', deadlineHours: 12}} />);

    expect(screen.getByText('Отмена недоступна: отменить можно не позже чем за 12 ч. до начала')).toBeInTheDocument();
    expect(screen.queryByText(texts.cancelButton)).not.toBeInTheDocument();
  });

  it('shows a booking whose slot has begun as started, and no button', () => {
    render(<MyBookingAction bookingId="1" cancelability={{kind: 'started'}} />);

    expect(screen.getByText(texts.badges.started)).toBeInTheDocument();
    expect(screen.queryByText(texts.cancelButton)).not.toBeInTheDocument();
  });

  it.each([
    {by: BOOKING_CANCELLED_BY.CLIENT, text: 'Вы отменили бронь'},
    {by: BOOKING_CANCELLED_BY.ADMIN, text: 'Студия отменила вашу бронь'},
    {by: BOOKING_CANCELLED_BY.SLOT, text: 'Студия отменила тренировку'}
  ])('tells the client who cancelled a booking cancelled by the $by, and shows no button', ({by, text}) => {
    render(<MyBookingAction bookingId="1" cancelability={{kind: 'cancelled', by}} />);

    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.queryByText(texts.cancelButton)).not.toBeInTheDocument();
  });
});
