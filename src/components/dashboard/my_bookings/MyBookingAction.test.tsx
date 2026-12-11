import React from 'react';

import {render, screen} from '@testing-library/react';
import {describe, it, expect, vi} from 'vitest';

import {BOOKING_STATUS} from '@/constants/bookingStatus';

import ru from '@/locales/generated/ru.json';

import {MyBookingAction} from './MyBookingAction';

// The component reads the locale from the route, as on /ru/dashboard/my_bookings.
vi.mock('next/navigation', () => ({useParams: () => ({locale: 'ru'})}));
vi.mock('@/actions/clientBookings', () => ({
  cancelBookingAction: vi.fn().mockResolvedValue({success: true})
}));
vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn()
  }
}));

const texts = ru.dashboardArea.myBookingsPage;

describe('MyBookingAction', () => {
  it('renders cancelled badge if status is cancelled', () => {
    render(
      <MyBookingAction
        bookingId="1"
        status={BOOKING_STATUS.CANCELLED}
        cancellationDeadlineHours={24}
        startTime={new Date(Date.now() + 86400000).toISOString()} // Future
      />
    );
    expect(screen.getByText(texts.badges.cancelled)).toBeInTheDocument();
  });

  it('renders the started badge if the slot has already started', () => {
    render(
      <MyBookingAction
        bookingId="1"
        status={BOOKING_STATUS.CONFIRMED}
        cancellationDeadlineHours={24}
        startTime={new Date(Date.now() - 3600000).toISOString()} // Past
      />
    );
    expect(screen.getByText(texts.badges.completed)).toBeInTheDocument();
  });

  it('renders cancel button if booking is upcoming', () => {
    render(
      <MyBookingAction
        bookingId="1"
        status={BOOKING_STATUS.CONFIRMED}
        cancellationDeadlineHours={24}
        startTime={new Date(Date.now() + 86400000 * 2).toISOString()} // Future (48h)
      />
    );
    expect(screen.getByText(texts.cancelButton)).toBeInTheDocument();
  });
});
