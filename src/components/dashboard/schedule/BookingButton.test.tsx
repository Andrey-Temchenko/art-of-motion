import React from 'react';

import {render, screen} from '@testing-library/react';
import {describe, it, expect, vi} from 'vitest';

import ru from '@/locales/generated/ru.json';

import {BookingButton} from './BookingButton';

// The component reads the locale from the route, as on /ru/dashboard/schedule.
vi.mock('next/navigation', () => ({useParams: () => ({locale: 'ru'})}));
vi.mock('@/actions/clientBookings', () => ({
  bookSlotAction: vi.fn().mockResolvedValue({success: true})
}));
vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn()
  }
}));

const texts = ru.dashboardArea.booking;

describe('BookingButton', () => {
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
