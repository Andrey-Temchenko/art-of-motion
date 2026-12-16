import React from 'react';

import {render, screen} from '@testing-library/react';
import {describe, expect, it, vi} from 'vitest';

import type {AdminClientData} from '@/services/types';

import {ClientsTable} from './ClientsTable';

// The component reads the locale from the route, as on /uk/admin/clients.
vi.mock('next/navigation', () => ({useParams: () => ({locale: 'uk'})}));

const CLIENT: AdminClientData = {
  id: '22222222-2222-4222-8222-222222222222',
  fullName: 'Олена Коваль',
  email: 'olena@example.com',
  phone: '+380501234567',
  totalBookings: 3,
  sessionsAttended: 1,
  upcomingBookings: 1,
  cancelledBookings: 1,
  lastBookingAt: null
};

describe('ClientsTable', () => {
  // These tests run in America/New_York, where each of these moments is another hour and another day.
  it.each([
    {when: 'in summer', at: '2026-07-29T22:15:42.123456+00:00', shown: '30.07.2026 01:15'},
    {when: 'in winter, already the next year in Kyiv', at: '2026-12-31T22:30:00+00:00', shown: '01.01.2027 00:30'}
  ])('shows the last booking in Kyiv time $when', ({at, shown}) => {
    render(<ClientsTable data={[{...CLIENT, lastBookingAt: at}]} />);

    expect(screen.getByRole('cell', {name: shown})).toBeInTheDocument();
  });

  it('shows a hyphen for a client who has never booked', () => {
    render(<ClientsTable data={[CLIENT]} />);

    expect(screen.getAllByRole('cell').at(-1)).toHaveTextContent(/^-$/);
  });
});
