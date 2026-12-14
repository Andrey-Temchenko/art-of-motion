import React from 'react';

import {render, screen} from '@testing-library/react';
import {describe, it, expect, vi} from 'vitest';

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

  it('shows a cancelled booking as cancelled, and no button', () => {
    render(<MyBookingAction bookingId="1" cancelability={{kind: 'cancelled'}} />);

    expect(screen.getByText(texts.badges.cancelled)).toBeInTheDocument();
    expect(screen.queryByText(texts.cancelButton)).not.toBeInTheDocument();
  });
});
